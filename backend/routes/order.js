const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();

// Reuse already-compiled Mongoose models to prevent OverwriteModelError on Windows
const Order = mongoose.models.Order || mongoose.models.order || require('../models/order');
const Product = mongoose.models.Product || mongoose.models.product || require('../models/product');
const User = mongoose.models.user || mongoose.models.User || require('../models/user');

// Helper: Ensure every order returned to Admin / Profile has safe, complete fields
function normalizeOrderRecord(order, populatedUser) {
    const total = Number(order.totalPrice ?? order.total ?? 0);
    const depositPaid = Number(order.actualDepositPaid ?? 0);
    const minDeposit = Number(
        order.minimumDepositAmount ?? (total >= 1000 ? Number((total * 0.3).toFixed(2)) : 0)
    );
    const rawItems = Array.isArray(order.orderItems)
        ? order.orderItems
        : (Array.isArray(order.items) ? order.items : []);

    const safeUser = populatedUser || {
        _id: order.user || null,
        fullname: order.customerName || 'Customer',
        email: order.customerEmail || ''
    };

    return {
        ...order,
        user: safeUser,
        customerName: order.customerName || safeUser.fullname || 'Customer',
        customerEmail: order.customerEmail || safeUser.email || '',
        orderItems: rawItems.map(item => ({
            name: item.name || 'Component',
            qty: Number(item.qty ?? item.quantity ?? 1),
            image: item.image || '',
            price: Number(item.price ?? 0),
            product: item.product || item._id || item.id || ''
        })),
        totalPrice: Number(total.toFixed(2)),
        isDepositRequired: Boolean(order.isDepositRequired ?? (total >= 1000)),
        minimumDepositAmount: minDeposit,
        actualDepositPaid: Number(depositPaid.toFixed(2)),
        paymentMethod: order.paymentMethod || 'COD',
        paymentStatus: order.paymentStatus || (depositPaid >= total && total > 0 ? 'Fully Paid' : (depositPaid > 0 ? 'Partially Paid' : 'Unpaid')),
        transactionRef: order.transactionRef || '',
        paymentHistory: Array.isArray(order.paymentHistory) ? order.paymentHistory : [],
        status: order.status || 'Pending',
        cancelReason: order.cancelReason || '',
        isArchived: Boolean(order.isArchived),
        archivedAt: order.archivedAt || null
    };
}

// Helper: Safely resolve User document without throwing CastError or MissingSchemaError
async function resolveUserInfo(userIdentifier, emailHint, nameHint) {
    let foundUser = null;

    if (userIdentifier && typeof userIdentifier === 'object' && (userIdentifier.fullname || userIdentifier.email)) {
        return {
            _id: userIdentifier._id || null,
            fullname: userIdentifier.fullname || nameHint || 'Customer',
            email: userIdentifier.email || emailHint || ''
        };
    }

    const idStr = userIdentifier ? String(userIdentifier).trim() : '';

    if (idStr && mongoose.Types.ObjectId.isValid(idStr)) {
        try {
            foundUser = await User.findById(idStr).lean();
        } catch (err) {
            foundUser = null;
        }
    }

    if (!foundUser && emailHint) {
        try {
            foundUser = await User.findOne({ email: emailHint.toLowerCase().trim() }).lean();
        } catch (err) {
            foundUser = null;
        }
    }

    if (!foundUser && idStr) {
        try {
            foundUser = await User.findOne({
                $or: [
                    { email: idStr.toLowerCase() },
                    { username: idStr },
                    { fullname: idStr }
                ]
            }).lean();
        } catch (err) {
            foundUser = null;
        }
    }

    if (foundUser) {
        return {
            _id: foundUser._id,
            fullname: foundUser.fullname || foundUser.username || nameHint || 'Customer',
            email: foundUser.email || emailHint || ''
        };
    }

    return {
        _id: idStr || null,
        fullname: nameHint || idStr || 'Customer',
        email: emailHint || ''
    };
}

// ==========================================
// 1. CREATE A NEW ORDER
// ==========================================
router.post('/', async (req, res) => {
    try {
        const {
            userId,
            customerName,
            customerEmail,
            orderItems,
            totalPrice,
            paymentMethod,
            actualDepositPaid,
            transactionRef
        } = req.body;

        if (!userId && !customerEmail && !customerName) {
            return res.status(400).json({ message: 'Please log in before placing an order.' });
        }

        if (!Array.isArray(orderItems) || orderItems.length === 0) {
            return res.status(400).json({ message: 'Your cart is empty. Cannot place order.' });
        }

        const numericTotal = Number(totalPrice) || 0;
        const isDepositRequired = numericTotal >= 1000;
        const minimumDepositAmount = isDepositRequired ? Number((numericTotal * 0.3).toFixed(2)) : 0;

        if (isDepositRequired && paymentMethod === 'COD') {
            return res.status(400).json({
                message: 'Orders of $1,000 or more require at least a 30% upfront deposit via QR Bank Transfer. COD is not allowed.'
            });
        }

        const paidAmount = Number(actualDepositPaid) || 0;
        if (isDepositRequired && paidAmount + 0.01 < minimumDepositAmount) {
            return res.status(400).json({
                message: `Minimum deposit required is $${minimumDepositAmount.toLocaleString()}.`
            });
        }

        const verifiedItems = [];
        const productsToDeduct = [];

        for (const item of orderItems) {
            const qty = Math.max(1, Number(item.qty ?? item.quantity ?? 1));
            const rawProdId = item.product || item._id || item.id || '';
            let dbProduct = null;

            if (rawProdId && mongoose.Types.ObjectId.isValid(String(rawProdId))) {
                dbProduct = await Product.findById(String(rawProdId));
            }

            if (!dbProduct && item.name) {
                dbProduct = await Product.findOne({ name: item.name.trim() });
            }

            if (!dbProduct) {
                return res.status(404).json({
                    message: `Product "${item.name || 'Unknown'}" is no longer in the catalog. Please remove it from your cart and add it again.`
                });
            }

            if (dbProduct.availability !== 'Pre-order' && Number(dbProduct.stock) < qty) {
                return res.status(400).json({
                    message: `Insufficient stock for "${dbProduct.name}". Only ${dbProduct.stock} unit(s) remaining.`
                });
            }

            verifiedItems.push({
                product: dbProduct._id,
                name: dbProduct.name,
                qty,
                price: Number(item.price ?? dbProduct.price ?? 0),
                image: item.image || dbProduct.image || ''
            });

            productsToDeduct.push({ dbProduct, qty });
        }

        const resolvedUser = await resolveUserInfo(userId, customerEmail, customerName);
        const storedUserField = (resolvedUser._id && mongoose.Types.ObjectId.isValid(String(resolvedUser._id)))
            ? new mongoose.Types.ObjectId(String(resolvedUser._id))
            : String(userId || resolvedUser.email || resolvedUser.fullname || 'guest');

        let paymentStatus = 'Unpaid';
        const paymentHistory = [];

        if (paidAmount > 0) {
            paymentStatus = paidAmount >= numericTotal - 0.01 ? 'Fully Paid' : 'Partially Paid';
            paymentHistory.push({
                transactionRef: transactionRef || `SPC-${Date.now().toString().slice(-6)}`,
                amount: Number(paidAmount.toFixed(2)),
                method: paymentMethod || 'QR Bank Transfer',
                note: paymentStatus === 'Fully Paid'
                    ? 'Full upfront payment via QR Code'
                    : 'Mandatory 30% deposit via QR Code',
                paidAt: new Date()
            });
        }

        const newOrder = new Order({
            user: storedUserField,
            customerName: resolvedUser.fullname || customerName || 'Customer',
            customerEmail: resolvedUser.email || (customerEmail || '').toLowerCase().trim(),
            orderItems: verifiedItems,
            totalPrice: Number(numericTotal.toFixed(2)),
            isDepositRequired,
            minimumDepositAmount,
            actualDepositPaid: Number(paidAmount.toFixed(2)),
            paymentMethod: paymentMethod || 'COD',
            paymentStatus,
            transactionRef: transactionRef || '',
            paymentHistory,
            status: 'Pending',
            isArchived: false
        });

        const savedOrder = await newOrder.save();

        for (const { dbProduct, qty } of productsToDeduct) {
            if (dbProduct.availability !== 'Pre-order' && Number(dbProduct.stock) > 0) {
                dbProduct.stock = Math.max(0, Number(dbProduct.stock) - qty);
                await dbProduct.save();
            }
        }

        res.status(201).json({
            message: 'Order placed successfully!',
            order: normalizeOrderRecord(savedOrder.toObject(), resolvedUser)
        });
    } catch (error) {
        console.error('Error creating order:', error);
        res.status(500).json({ message: `Failed to place order: ${error.message}` });
    }
});

// ==========================================
// 2. GET ORDERS BY USER ID / EMAIL (CUSTOMER PROFILE - PRESERVES ARCHIVED)
// ==========================================
router.get('/user/:userId', async (req, res) => {
    try {
        const param = (req.params.userId || '').trim();
        const orConditions = [{ user: param }];

        if (mongoose.Types.ObjectId.isValid(param)) {
            orConditions.push({ user: new mongoose.Types.ObjectId(param) });
            const uDoc = await User.findById(param).lean().catch(() => null);
            if (uDoc && uDoc.email) {
                orConditions.push({ customerEmail: uDoc.email.toLowerCase().trim() });
            }
        } else if (param.includes('@')) {
            const lowerEmail = param.toLowerCase();
            orConditions.push({ customerEmail: lowerEmail });
            const uDoc = await User.findOne({ email: lowerEmail }).lean().catch(() => null);
            if (uDoc && uDoc._id) {
                orConditions.push({ user: uDoc._id });
                orConditions.push({ user: String(uDoc._id) });
            }
        } else {
            orConditions.push({ customerName: param });
        }

        const rawOrders = await Order.find({ $or: orConditions }).sort({ createdAt: -1 }).lean();
        const normalized = await Promise.all(
            rawOrders.map(async (ord) => {
                const uInfo = await resolveUserInfo(ord.user, ord.customerEmail, ord.customerName);
                return normalizeOrderRecord(ord, uInfo);
            })
        );

        res.status(200).json(normalized);
    } catch (error) {
        console.error('Error fetching user orders:', error);
        res.status(500).json({ message: 'Failed to load your order history.' });
    }
});

// ==========================================
// 3. GET ALL ORDERS (FOR ADMIN & STAFF DASHBOARD)
// ==========================================
router.get('/', async (req, res) => {
    try {
        const rawOrders = await Order.find({}).sort({ createdAt: -1 }).lean();

        const enrichedOrders = await Promise.all(
            rawOrders.map(async (ord) => {
                const uInfo = await resolveUserInfo(ord.user, ord.customerEmail, ord.customerName);
                return normalizeOrderRecord(ord, uInfo);
            })
        );

        res.status(200).json(enrichedOrders);
    } catch (error) {
        console.error('Error fetching orders:', error);
        res.status(500).json({ message: 'Failed to fetch orders.' });
    }
});

// ==========================================
// 4. CANCEL ORDER (CUSTOMER CANCELLATION POLICY)
// ==========================================
router.put('/:id/cancel', async (req, res) => {
    try {
        const { reason } = req.body;
        const order = await Order.findById(req.params.id);

        if (!order) {
            return res.status(404).json({ message: 'Order not found.' });
        }

        if (order.status !== 'Pending') {
            return res.status(400).json({
                message: `Cannot cancel this order because its status is already "${order.status}". Please contact Customer Support for assistance.`
            });
        }

        order.status = 'Cancelled';
        order.cancelReason = (reason || 'Cancelled by customer').trim();
        order.cancelledAt = new Date();

        if (!Array.isArray(order.paymentHistory)) {
            order.paymentHistory = [];
        }

        if (Number(order.actualDepositPaid) > 0) {
            order.paymentStatus = 'Refund Pending';
            order.paymentHistory.push({
                transactionRef: `REF-${order.transactionRef || order._id.toString().slice(-6).toUpperCase()}`,
                amount: -Number(order.actualDepositPaid),
                method: order.paymentMethod || 'QR Bank Transfer',
                note: 'Cancellation refund initiated (3-5 business days)',
                paidAt: new Date()
            });
        }

        const updatedOrder = await order.save();

        for (const item of (order.orderItems || [])) {
            const prodId = item.product ? String(item.product) : '';
            if (prodId && mongoose.Types.ObjectId.isValid(prodId)) {
                const dbProduct = await Product.findById(prodId);
                if (dbProduct && dbProduct.availability !== 'Pre-order') {
                    dbProduct.stock = (Number(dbProduct.stock) || 0) + (Number(item.qty) || 1);
                    await dbProduct.save();
                }
            }
        }

        res.status(200).json({
            message: Number(order.actualDepositPaid) > 0
                ? 'Order cancelled successfully. Your deposit/payment refund has been queued (3-5 business days).'
                : 'Order cancelled successfully and inventory has been restored.',
            order: updatedOrder
        });
    } catch (error) {
        console.error('Error cancelling order:', error);
        res.status(500).json({ message: 'Server error while cancelling order.' });
    }
});

// ==========================================
// 5. UPDATE ORDER STATUS (FOR ADMIN & STAFF)
// ==========================================
router.put('/:id/status', async (req, res) => {
    try {
        const { status } = req.body;
        const order = await Order.findById(req.params.id);

        if (!order) {
            return res.status(404).json({ message: 'Order not found.' });
        }

        const previousStatus = order.status;
        order.status = status;

        if (!Array.isArray(order.paymentHistory)) {
            order.paymentHistory = [];
        }

        if (status === 'Delivered' && order.paymentStatus !== 'Fully Paid') {
            const total = Number(order.totalPrice) || 0;
            const paid = Number(order.actualDepositPaid) || 0;
            const remaining = Math.max(0, Number((total - paid).toFixed(2)));

            if (remaining > 0) {
                order.paymentHistory.push({
                    transactionRef: `DELIV-${order._id.toString().slice(-6).toUpperCase()}`,
                    amount: remaining,
                    method: order.paymentMethod || 'COD',
                    note: 'Remaining balance settled upon delivery',
                    paidAt: new Date()
                });
            }
            order.actualDepositPaid = total;
            order.paymentStatus = 'Fully Paid';
        }

        if (status === 'Cancelled' && previousStatus !== 'Cancelled') {
            for (const item of (order.orderItems || [])) {
                const prodId = item.product ? String(item.product) : '';
                if (prodId && mongoose.Types.ObjectId.isValid(prodId)) {
                    const dbProduct = await Product.findById(prodId);
                    if (dbProduct && dbProduct.availability !== 'Pre-order') {
                        dbProduct.stock = (Number(dbProduct.stock) || 0) + (Number(item.qty) || 1);
                        await dbProduct.save();
                    }
                }
            }
        }

        const updatedOrder = await order.save();

        res.status(200).json({
            message: 'Order status updated successfully!',
            order: updatedOrder
        });
    } catch (error) {
        console.error('Error updating status:', error);
        res.status(500).json({ message: 'Server error updating status.' });
    }
});

// ==========================================
// 6. ARCHIVE / RESTORE RESOLVED ORDER (ADMIN & STAFF)
// ==========================================
router.put('/:id/archive', async (req, res) => {
    try {
        const { isArchived, requesterRole } = req.body;
        const normalizedRole = String(requesterRole || '').toLowerCase().trim();

        if (normalizedRole !== 'admin' && normalizedRole !== 'staff') {
            return res.status(403).json({
                message: 'Access denied. Dashboard privileges required to archive orders.'
            });
        }

        const order = await Order.findById(req.params.id);
        if (!order) {
            return res.status(404).json({ message: 'Order not found.' });
        }

        const targetArchiveState = Boolean(isArchived);

        if (targetArchiveState && order.status !== 'Delivered' && order.status !== 'Cancelled') {
            return res.status(400).json({
                message: 'Only completed (Delivered) or Cancelled orders can be archived.'
            });
        }

        order.isArchived = targetArchiveState;
        order.archivedAt = targetArchiveState ? new Date() : null;

        const updatedOrder = await order.save();

        res.status(200).json({
            message: targetArchiveState
                ? 'Order moved to Archive. Customer warranty & order history remain preserved.'
                : 'Order restored from Archive to main list.',
            order: updatedOrder
        });
    } catch (error) {
        console.error('Error archiving order:', error);
        res.status(500).json({ message: 'Server error while updating archive state.' });
    }
});

// ==========================================
// 7. PERMANENT DELETE ORDER (STRICTLY ADMIN ONLY & UNPAID CANCELLED ONLY)
// ==========================================
router.delete('/:id', async (req, res) => {
    try {
        const requesterRole = String(
            req.query.requesterRole ||
            (req.body && req.body.requesterRole) ||
            req.headers['x-user-role'] ||
            ''
        ).toLowerCase().trim();

        if (requesterRole !== 'admin') {
            return res.status(403).json({
                message: 'Access denied. Only Administrators are permitted to permanently delete orders.'
            });
        }

        const order = await Order.findById(req.params.id);
        if (!order) {
            return res.status(404).json({ message: 'Order not found.' });
        }

        const isUnpaid = (order.paymentStatus || 'Unpaid') === 'Unpaid' && Number(order.actualDepositPaid || 0) === 0;

        if (order.status !== 'Cancelled' || !isUnpaid) {
            return res.status(400).json({
                message: 'Only unpaid Cancelled orders can be permanently deleted. Use Archive for Delivered or paid orders to preserve financial and 36-month warranty records.'
            });
        }

        await Order.findByIdAndDelete(req.params.id);

        res.status(200).json({
            message: 'Unpaid cancelled order has been permanently deleted.'
        });
    } catch (error) {
        console.error('Error deleting order:', error);
        res.status(500).json({ message: 'Server error while deleting order.' });
    }
});

module.exports = router;