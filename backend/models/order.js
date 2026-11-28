const mongoose = require('mongoose');

const paymentHistorySchema = new mongoose.Schema({
    transactionRef: { type: String, required: true },
    amount: { type: Number, required: true },
    method: { type: String, required: true },
    note: { type: String, default: '' },
    paidAt: { type: Date, default: Date.now }
}, { _id: false });

const orderSchema = new mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.Mixed,
        required: true
    },
    customerName: {
        type: String,
        default: 'Customer',
        trim: true
    },
    customerEmail: {
        type: String,
        default: '',
        trim: true
    },
    orderItems: [
        {
            name: { type: String, required: true },
            qty: { type: Number, required: true, default: 1 },
            image: { type: String, default: '' },
            price: { type: Number, required: true, default: 0 },
            product: {
                type: mongoose.Schema.Types.Mixed,
                required: true
            }
        }
    ],
    totalPrice: {
        type: Number,
        required: true,
        default: 0.0
    },
    isDepositRequired: {
        type: Boolean,
        default: function () {
            return this.totalPrice >= 1000;
        }
    },
    minimumDepositAmount: {
        type: Number,
        default: function () {
            return this.totalPrice >= 1000 ? Number((this.totalPrice * 0.3).toFixed(2)) : 0;
        }
    },
    actualDepositPaid: {
        type: Number,
        default: 0
    },
    paymentMethod: {
        type: String,
        enum: ['COD', 'QR Bank Transfer', 'Bank Transfer', 'Full Payment'],
        default: 'COD'
    },
    paymentStatus: {
        type: String,
        enum: ['Unpaid', 'Partially Paid', 'Fully Paid', 'Refund Pending'],
        default: 'Unpaid'
    },
    transactionRef: {
        type: String,
        default: ''
    },
    paymentHistory: {
        type: [paymentHistorySchema],
        default: []
    },
    status: {
        type: String,
        enum: ['Pending', 'Processing', 'Shipped', 'Delivered', 'Cancelled'],
        required: true,
        default: 'Pending'
    },
    cancelReason: {
        type: String,
        default: ''
    },
    cancelledAt: {
        type: Date,
        default: null
    },
    isArchived: {
        type: Boolean,
        default: false
    },
    archivedAt: {
        type: Date,
        default: null
    }
}, {
    timestamps: true
});

module.exports = mongoose.models.Order || mongoose.model('Order', orderSchema);