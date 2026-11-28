let pendingQrOrderPayload = null;

document.addEventListener('DOMContentLoaded', () => {
    checkAuthState();
    bindCartEvents();
    renderCartItems();
});

function checkAuthState() {
    const guestMenu = document.getElementById('guest-menu');
    const userMenu = document.getElementById('user-menu');
    const userAvatar = document.getElementById('userAvatar');
    const userNameDisplay = document.getElementById('userNameDisplay');
    const logoutBtn = document.getElementById('logoutBtn');
    const adminMenuLink = document.getElementById('adminMenuLink');

    const currentUserStr = localStorage.getItem('currentUser');

    if (currentUserStr) {
        const currentUser = JSON.parse(currentUserStr);
        const displayName = currentUser.fullname || currentUser.username || 'User';
        const userRole = (currentUser.role || '').toLowerCase().trim();

        if (guestMenu) guestMenu.style.display = 'none';
        if (userMenu) userMenu.style.display = 'flex';

        if (userAvatar) {
            const firstLetter = displayName.charAt(0).toUpperCase();
            userAvatar.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(firstLetter)}&background=2563eb&color=fff`;
        }

        if (userNameDisplay) {
            userNameDisplay.textContent = displayName;
        }

        if (adminMenuLink) {
            const canAccessDashboard = userRole === 'admin' || userRole === 'staff';
            adminMenuLink.style.display = canAccessDashboard ? 'block' : 'none';
            adminMenuLink.innerHTML = userRole === 'staff'
                ? '<i class="fa-solid fa-gear"></i> Staff Panel'
                : '<i class="fa-solid fa-gear"></i> Admin Panel';
        }
    } else {
        if (guestMenu) guestMenu.style.display = 'flex';
        if (userMenu) userMenu.style.display = 'none';
    }

    if (logoutBtn) {
        logoutBtn.addEventListener('click', async (event) => {
            event.preventDefault();
            localStorage.removeItem('currentUser');
            await SmartNotify.modal({
                type: 'info',
                title: 'Signed Out',
                message: 'You have been logged out successfully.',
                buttonText: 'Back to Home'
            });
            window.location.href = 'home.html';
        });
    }
}

function bindCartEvents() {
    const checkoutBtn = document.getElementById('checkoutBtn');
    const closeQrBtn = document.getElementById('closeQrModalBtn');
    const cancelQrBtn = document.getElementById('cancelQrBtn');
    const confirmQrBtn = document.getElementById('confirmQrPaymentBtn');
    const qrModal = document.getElementById('qr-payment-modal');

    if (checkoutBtn) checkoutBtn.addEventListener('click', proceedToCheckout);
    if (closeQrBtn) closeQrBtn.addEventListener('click', closeQrModal);
    if (cancelQrBtn) cancelQrBtn.addEventListener('click', closeQrModal);

    if (qrModal) {
        qrModal.addEventListener('click', (event) => {
            if (event.target === qrModal) closeQrModal();
        });
    }

    if (confirmQrBtn) confirmQrBtn.addEventListener('click', confirmQrPaymentAndSubmit);
}

function renderCartItems() {
    const cartContainer = document.getElementById('cart-items-container');
    const checkoutBtn = document.getElementById('checkoutBtn');
    if (!cartContainer) return;

    const cart = JSON.parse(localStorage.getItem('smartpc_cart')) || [];

    if (cart.length === 0) {
        cartContainer.innerHTML = `
            <div class="empty-cart-msg">
                <i class="fa-solid fa-cart-shopping"></i>
                <h3>Your cart is currently empty</h3>
                <p class="empty-cart-subtext">Looks like you have not added any components yet.</p>
                <a href="home.html" class="btn-primary empty-cart-cta">Start Shopping</a>
            </div>
        `;
        if (checkoutBtn) checkoutBtn.disabled = true;
        updateOrderSummary(0);
        return;
    }

    if (checkoutBtn) checkoutBtn.disabled = false;
    cartContainer.innerHTML = '';
    let subtotal = 0;

    cart.forEach((item, index) => {
        const unitPrice = parseFloat(item.price) || 0;
        const qty = parseInt(item.quantity, 10) || 1;
        subtotal += unitPrice * qty;

        const imgUrl = item.image ? item.image : 'https://placehold.co/100x100/e9ecef/495057?text=Component';

        const row = document.createElement('div');
        row.className = 'cart-item';
        row.innerHTML = `
            <div class="cart-item-info">
                <img src="${imgUrl}" alt="${item.name}" class="cart-item-img">
                <div class="cart-item-title">${item.name}</div>
            </div>
            <div class="cart-item-price">$${unitPrice.toLocaleString()}</div>
            <div class="cart-item-quantity">
                <input type="number" class="qty-input" value="${qty}" min="1">
            </div>
            <button type="button" class="btn-remove" title="Remove item">
                <i class="fa-solid fa-trash"></i>
            </button>
        `;

        const qtyInput = row.querySelector('.qty-input');
        qtyInput.addEventListener('change', () => {
            updateQuantity(index, qtyInput.value);
        });

        const removeBtn = row.querySelector('.btn-remove');
        removeBtn.addEventListener('click', () => {
            removeItem(index);
        });

        cartContainer.appendChild(row);
    });

    updateOrderSummary(subtotal);
}

function updateQuantity(index, newQuantity) {
    const cart = JSON.parse(localStorage.getItem('smartpc_cart')) || [];
    const parsedQty = parseInt(newQuantity, 10);
    cart[index].quantity = parsedQty >= 1 ? parsedQty : 1;
    localStorage.setItem('smartpc_cart', JSON.stringify(cart));
    renderCartItems();
}

async function removeItem(index) {
    const cart = JSON.parse(localStorage.getItem('smartpc_cart')) || [];
    const itemName = cart[index]?.name || 'this item';

    const confirmed = await SmartNotify.confirm({
        title: 'Remove Item?',
        message: `Are you sure you want to remove "${itemName}" from your cart?`,
        confirmText: 'Remove',
        cancelText: 'Keep Item',
        danger: true
    });

    if (confirmed) {
        cart.splice(index, 1);
        localStorage.setItem('smartpc_cart', JSON.stringify(cart));
        renderCartItems();
        SmartNotify.toast(`Removed "${itemName}" from your cart.`, 'info', 'Cart Updated');
    }
}

function updateOrderSummary(subtotal) {
    const taxRate = 0.10;
    const tax = Number((subtotal * taxRate).toFixed(2));
    const total = Number((subtotal + tax).toFixed(2));

    const subtotalEl = document.getElementById('cart-subtotal');
    const taxEl = document.getElementById('cart-tax');
    const totalEl = document.getElementById('cart-total');

    if (subtotalEl) subtotalEl.textContent = subtotal.toLocaleString();
    if (taxEl) taxEl.textContent = tax.toLocaleString();
    if (totalEl) totalEl.textContent = total.toLocaleString();

    renderPaymentOptions(total);
}

function renderPaymentOptions(finalTotal) {
    const paymentSection = document.getElementById('dynamic-payment-section');
    if (!paymentSection) return;

    if (finalTotal === 0) {
        paymentSection.innerHTML = '';
        return;
    }

    if (finalTotal >= 1000) {
        const depositAmount = Number((finalTotal * 0.3).toFixed(2));
        paymentSection.innerHTML = `
            <div class="payment-alert payment-alert-warning">
                <p class="payment-alert-title"><i class="fa-solid fa-triangle-exclamation"></i> High Value Order (&ge; $1,000)</p>
                <p>A mandatory 30% deposit of <strong>$${depositAmount.toLocaleString()}</strong> is required. COD is disabled.</p>
            </div>

            <label class="payment-option-label payment-option-disabled">
                <input type="radio" name="paymentOption" value="COD" disabled>
                <div>
                    <span>Cash on Delivery (Disabled)</span>
                    <span class="payment-option-sub">Not available for orders $1,000 and above</span>
                </div>
            </label>

            <label class="payment-option-label">
                <input type="radio" name="paymentOption" value="QR_DEPOSIT" checked>
                <div>
                    <span class="payment-option-strong">QR Bank Transfer — 30% Deposit ($${depositAmount.toLocaleString()})</span>
                    <span class="payment-option-sub">Pay remaining balance upon delivery</span>
                </div>
            </label>

            <label class="payment-option-label">
                <input type="radio" name="paymentOption" value="QR_FULL">
                <div>
                    <span class="payment-option-strong">QR Bank Transfer — Full Payment ($${finalTotal.toLocaleString()})</span>
                    <span class="payment-option-sub">Pay 100% upfront via QR code</span>
                </div>
            </label>
        `;
    } else {
        paymentSection.innerHTML = `
            <div class="payment-alert payment-alert-ok">
                <p class="payment-alert-title"><i class="fa-solid fa-circle-check"></i> Standard Order (&lt; $1,000)</p>
                <p>No deposit required. Choose Cash on Delivery or instant QR Payment.</p>
            </div>

            <label class="payment-option-label">
                <input type="radio" name="paymentOption" value="COD" checked>
                <div>
                    <span class="payment-option-strong">Cash on Delivery (COD)</span>
                    <span class="payment-option-sub">Pay when your order arrives</span>
                </div>
            </label>

            <label class="payment-option-label">
                <input type="radio" name="paymentOption" value="QR_FULL">
                <div>
                    <span class="payment-option-strong">QR Bank Transfer — Full Payment ($${finalTotal.toLocaleString()})</span>
                    <span class="payment-option-sub">Fast verification and saved payment receipt</span>
                </div>
            </label>
        `;
    }
}

async function proceedToCheckout() {
    const cart = JSON.parse(localStorage.getItem('smartpc_cart')) || [];
    const currentUser = JSON.parse(localStorage.getItem('currentUser') || 'null');

    if (cart.length === 0) {
        SmartNotify.toast('Your shopping cart is empty!', 'warning', 'Empty Cart');
        return;
    }

    if (!currentUser) {
        await SmartNotify.modal({
            type: 'warning',
            title: 'Login Required',
            message: 'Please log in to your account before proceeding to checkout.',
            buttonText: 'Go to Login'
        });
        window.location.href = 'login.html';
        return;
    }

    const userId = currentUser._id || currentUser.id || currentUser.userId || currentUser.email || currentUser.username || currentUser.fullname;
    const customerName = currentUser.fullname || currentUser.username || 'Customer';
    const customerEmail = currentUser.email || '';

    const selectedRadio = document.querySelector('input[name="paymentOption"]:checked');
    if (!selectedRadio) {
        SmartNotify.toast('Please choose a payment method.', 'warning', 'Payment Required');
        return;
    }

    let subtotal = 0;
    cart.forEach(item => {
        subtotal += (parseFloat(item.price) || 0) * (parseInt(item.quantity, 10) || 1);
    });
    const totalPrice = Number((subtotal * 1.1).toFixed(2));

    const formattedOrderItems = cart.map(item => ({
        product: item._id || item.id || item.product || '',
        qty: parseInt(item.quantity, 10) || 1,
        name: item.name,
        price: parseFloat(item.price) || 0,
        image: item.image || ''
    }));

    const paymentChoice = selectedRadio.value;

    if (paymentChoice === 'COD') {
        const codPayload = {
            userId,
            customerName,
            customerEmail,
            orderItems: formattedOrderItems,
            totalPrice,
            paymentMethod: 'COD',
            actualDepositPaid: 0,
            transactionRef: ''
        };
        await submitOrderToBackend(codPayload);
        return;
    }

    const isDepositOnly = paymentChoice === 'QR_DEPOSIT';
    const amountDue = isDepositOnly ? Number((totalPrice * 0.3).toFixed(2)) : totalPrice;
    const transferRef = `SPC-${Date.now().toString().slice(-6)}${Math.floor(10 + Math.random() * 89)}`;

    pendingQrOrderPayload = {
        userId,
        customerName,
        customerEmail,
        orderItems: formattedOrderItems,
        totalPrice,
        paymentMethod: 'QR Bank Transfer',
        actualDepositPaid: amountDue,
        transactionRef: transferRef
    };

    openQrModal(amountDue, transferRef, isDepositOnly ? '30% Mandatory Deposit' : '100% Full Payment');
}

function openQrModal(amountDue, transferRef, paymentLabel) {
    const modal = document.getElementById('qr-payment-modal');
    const qrImg = document.getElementById('qr-code-img');
    const paymentTypeEl = document.getElementById('qr-payment-type');
    const amountDueEl = document.getElementById('qr-amount-due');
    const transferRefEl = document.getElementById('qr-transfer-ref');

    const qrData = `SmartPC Builder | Bank: Vietcombank | Acc: 102938475600 | Amount: $${amountDue} | Ref: ${transferRef}`;
    const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(qrData)}`;

    if (qrImg) qrImg.src = qrUrl;
    if (paymentTypeEl) paymentTypeEl.textContent = paymentLabel;
    if (amountDueEl) amountDueEl.textContent = `$${amountDue.toLocaleString()}`;
    if (transferRefEl) transferRefEl.textContent = transferRef;

    if (modal) modal.classList.add('is-open');
}

function closeQrModal() {
    const modal = document.getElementById('qr-payment-modal');
    if (modal) modal.classList.remove('is-open');
    pendingQrOrderPayload = null;
}

async function confirmQrPaymentAndSubmit() {
    if (!pendingQrOrderPayload) return;

    const payloadSnapshot = { ...pendingQrOrderPayload };
    const confirmBtn = document.getElementById('confirmQrPaymentBtn');
    if (confirmBtn) {
        confirmBtn.disabled = true;
        confirmBtn.textContent = 'Processing...';
    }

    await submitOrderToBackend(payloadSnapshot);

    if (confirmBtn) {
        confirmBtn.disabled = false;
        confirmBtn.innerHTML = '<i class="fa-solid fa-circle-check"></i> I Have Completed Payment';
    }
}

async function submitOrderToBackend(orderData) {
    const checkoutBtn = document.getElementById('checkoutBtn');
    if (checkoutBtn) checkoutBtn.disabled = true;

    try {
        const response = await fetch('http://localhost:5001/api/orders', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Accept': 'application/json'
            },
            body: JSON.stringify(orderData)
        });

        const data = await response.json();

        if (response.ok) {
            closeQrModal();
            localStorage.removeItem('smartpc_cart');

            const shortOrderId = String(data.order._id || '').substring(0, 8).toUpperCase();
            const refNotice = orderData.transactionRef
                ? `\nPayment Reference: ${orderData.transactionRef}`
                : '';

            await SmartNotify.modal({
                type: 'success',
                title: 'Order Placed Successfully!',
                message: `Order ID: #${shortOrderId}${refNotice}\nThank you for shopping with SmartPC Builder!`,
                buttonText: 'View My Orders'
            });

            window.location.href = 'profile.html';
        } else {
            SmartNotify.modal({
                type: 'error',
                title: 'Checkout Failed',
                message: data.message || 'Unable to process your order.',
                buttonText: 'Close'
            });
        }
    } catch (error) {
        console.error('Error during checkout process:', error);
        SmartNotify.modal({
            type: 'error',
            title: 'Connection Error',
            message: 'Server communication error! Please make sure "node server.js" is running on port 5001.',
            buttonText: 'Close'
        });
    } finally {
        if (checkoutBtn) checkoutBtn.disabled = false;
    }
}