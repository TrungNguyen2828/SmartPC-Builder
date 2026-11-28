let userOrdersCache = [];
let pendingCancelOrderId = null;
let pendingInquiryOrder = null;

document.addEventListener('DOMContentLoaded', async () => {
    const currentUserStr = localStorage.getItem('currentUser');

    if (!currentUserStr) {
        const mainEl = document.getElementById('profileMainContent');
        if (mainEl) mainEl.classList.add('sp-page-hidden');

        await SmartNotify.modal({
            type: 'warning',
            title: 'Login Required',
            message: 'Please log in to view your account details and order history.',
            buttonText: 'Go to Login'
        });
        window.location.href = 'login.html';
        return;
    }

    const currentUser = JSON.parse(currentUserStr);
    const userEmail = currentUser.email || localStorage.getItem('userEmail') || '';
    const userId = currentUser._id || currentUser.id || userEmail;

    bindProfileModalEvents(userId, userEmail, currentUser);
    loadUserProfile(userEmail, currentUser);

    if (userId) {
        loadUserOrders(userId);
    }

    if (userEmail) {
        loadUserSupportTickets(userEmail);
    }

    const profileForm = document.getElementById('profileForm');
    if (profileForm) {
        profileForm.addEventListener('submit', async (event) => {
            event.preventDefault();
            await updateUserProfile(userEmail, currentUser);
        });
    }
});

// ==========================================
// 1. PROFILE DATA LOADING & UPDATING
// ==========================================
async function loadUserProfile(userEmail, currentUser) {
    try {
        const response = await fetch(`http://localhost:5001/api/users/profile/${encodeURIComponent(userEmail)}`);
        const data = await response.json();

        if (response.ok) {
            document.getElementById('email').value = data.email || userEmail || '';
            document.getElementById('username').value = data.fullname || data.username || currentUser.fullname || '';
            document.getElementById('phone').value = data.phone || '';
            document.getElementById('address').value = data.address || '';
        } else {
            document.getElementById('email').value = userEmail || '';
        }
    } catch (error) {
        console.error('Error loading profile:', error);
        document.getElementById('email').value = userEmail || '';
    }
}

async function updateUserProfile(userEmail, currentUser) {
    const updatedData = {
        username: document.getElementById('username').value.trim(),
        phone: document.getElementById('phone').value.trim(),
        address: document.getElementById('address').value.trim()
    };

    try {
        const response = await fetch(`http://localhost:5001/api/users/profile/${encodeURIComponent(userEmail)}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(updatedData)
        });

        const result = await response.json();

        if (response.ok) {
            currentUser.fullname = updatedData.username;
            localStorage.setItem('currentUser', JSON.stringify(currentUser));
            SmartNotify.toast('Your profile information has been saved.', 'success', 'Profile Updated');
        } else {
            SmartNotify.toast(result.message || 'Unable to update profile.', 'error', 'Update Failed');
        }
    } catch (error) {
        console.error('Error updating profile:', error);
        SmartNotify.toast('Could not connect to the backend server.', 'error', 'Connection Error');
    }
}

// ==========================================
// 2. ORDER HISTORY & PAYMENT RECEIPTS
// ==========================================
async function loadUserOrders(userId) {
    const tableBody = document.getElementById('userOrdersBody');
    if (!tableBody) return;

    tableBody.innerHTML = '<tr><td colspan="5" class="orders-status-msg">Loading your orders...</td></tr>';

    try {
        const response = await fetch(`http://localhost:5001/api/orders/user/${encodeURIComponent(userId)}`);
        const orders = await response.json();

        if (!response.ok) {
            throw new Error(orders.message || 'Failed to load orders.');
        }

        userOrdersCache = orders;
        tableBody.innerHTML = '';

        if (orders.length === 0) {
            tableBody.innerHTML = '<tr><td colspan="5" class="orders-status-msg">You have no order history yet.</td></tr>';
            return;
        }

        orders.forEach(order => {
            const row = document.createElement('tr');
            const orderShortId = `#${String(order._id).substring(0, 8).toUpperCase()}`;
            const orderDate = order.createdAt ? new Date(order.createdAt).toLocaleDateString() : 'N/A';
            const totalPrice = Number(order.totalPrice) || 0;
            const status = order.status || 'Pending';
            const paymentMethod = order.paymentMethod || 'COD';
            const paymentStatus = order.paymentStatus || 'Unpaid';

            const statusClass = getOrderStatusClass(status);
            const paymentClass = getPaymentStatusClass(paymentStatus);
            const canCancel = status === 'Pending';

            row.innerHTML = `
                <td>
                    <span class="order-id-text">${orderShortId}</span>
                    <span class="order-date-text">${orderDate}</span>
                </td>
                <td>
                    <div class="payment-summary-cell">
                        <span class="payment-method-text">${paymentMethod}</span>
                        <span class="payment-status-pill ${paymentClass}">${paymentStatus}</span>
                        ${order.transactionRef ? `<span class="qr-ref-mini">Ref: ${order.transactionRef}</span>` : ''}
                    </div>
                </td>
                <td class="order-total-cell">$${totalPrice.toLocaleString()}</td>
                <td>
                    <span class="status-badge ${statusClass}">${status}</span>
                </td>
                <td>
                    <div class="order-actions-cell">
                        <button type="button" class="btn-order-detail">Details</button>
                        <button type="button" class="btn-order-ask">Ask</button>
                        ${canCancel
                            ? '<button type="button" class="btn-order-cancel">Cancel</button>'
                            : `<span class="cancel-locked-tag">${status === 'Cancelled' ? 'Cancelled' : 'Locked'}</span>`
                        }
                    </div>
                </td>
            `;

            row.querySelector('.btn-order-detail').addEventListener('click', () => openOrderDetailModal(order));
            row.querySelector('.btn-order-ask').addEventListener('click', () => openOrderInquiryModal(order));

            const cancelBtn = row.querySelector('.btn-order-cancel');
            if (cancelBtn) {
                cancelBtn.addEventListener('click', () => openCancelModal(order));
            }

            tableBody.appendChild(row);
        });
    } catch (error) {
        console.error('Error loading orders:', error);
        tableBody.innerHTML = '<tr><td colspan="5" class="orders-error-msg">Error connecting to server to load orders.</td></tr>';
    }
}

function getOrderStatusClass(status) {
    switch ((status || '').toLowerCase()) {
        case 'processing': return 'badge-processing';
        case 'shipped': return 'badge-shipped';
        case 'delivered':
        case 'completed': return 'badge-delivered';
        case 'cancelled': return 'badge-cancelled';
        default: return 'badge-pending';
    }
}

function getPaymentStatusClass(paymentStatus) {
    switch ((paymentStatus || '').toLowerCase()) {
        case 'fully paid': return 'pay-paid';
        case 'partially paid': return 'pay-partial';
        case 'refund pending': return 'pay-refund';
        default: return 'pay-unpaid';
    }
}

// ==========================================
// 3. SUPPORT & ORDER INQUIRY HISTORY
// ==========================================
async function loadUserSupportTickets(userEmail) {
    const container = document.getElementById('userSupportList');
    if (!container) return;

    try {
        const response = await fetch(`http://localhost:5001/api/support/user/${encodeURIComponent(userEmail)}`);
        const tickets = await response.json();

        if (!response.ok || tickets.length === 0) {
            container.innerHTML = '<p class="orders-status-msg">You have not submitted any support inquiries yet.</p>';
            return;
        }

        container.innerHTML = tickets.map(ticket => {
            const createdDate = ticket.createdAt ? new Date(ticket.createdAt).toLocaleString() : 'N/A';
            const badgeClass = ticket.status === 'Resolved'
                ? 'badge-delivered'
                : (ticket.status === 'Replied' ? 'badge-shipped' : 'badge-processing');

            const orderTag = ticket.orderId ? ` • Order #${ticket.orderId}` : '';
            const replyHTML = ticket.adminReply
                ? `<div class="support-ticket-reply"><strong>${ticket.repliedBy || 'Support Team'}:</strong> ${ticket.adminReply}</div>`
                : '<p class="order-date-text">Awaiting response from support team...</p>';

            return `
                <div class="support-ticket-card">
                    <div class="support-ticket-header">
                        <span class="support-ticket-title">${ticket.subject}</span>
                        <span class="status-badge ${badgeClass}">${ticket.status}</span>
                    </div>
                    <div class="support-ticket-meta">${ticket.source}${orderTag} • ${createdDate}</div>
                    <p class="support-ticket-message">${ticket.message}</p>
                    ${replyHTML}
                </div>
            `;
        }).join('');
    } catch (error) {
        console.error('Error loading support inquiries:', error);
        container.innerHTML = '<p class="orders-error-msg">Could not load your support inquiries.</p>';
    }
}

// ==========================================
// 4. MODALS (DETAILS, CANCEL, ORDER INQUIRY)
// ==========================================
function bindProfileModalEvents(userId, userEmail, currentUser) {
    const detailModal = document.getElementById('order-detail-modal');
    const closeDetailBtn = document.getElementById('closeDetailModalBtn');

    const cancelModal = document.getElementById('cancel-order-modal');
    const closeCancelBtn = document.getElementById('closeCancelModalBtn');
    const dismissCancelBtn = document.getElementById('dismissCancelBtn');
    const confirmCancelBtn = document.getElementById('confirmCancelOrderBtn');

    const inquiryModal = document.getElementById('order-inquiry-modal');
    const closeInquiryBtn = document.getElementById('closeInquiryModalBtn');
    const cancelInquiryBtn = document.getElementById('cancelInquiryBtn');
    const inquiryForm = document.getElementById('orderInquiryForm');

    if (closeDetailBtn) closeDetailBtn.addEventListener('click', closeDetailModal);
    if (detailModal) {
        detailModal.addEventListener('click', (event) => {
            if (event.target === detailModal) closeDetailModal();
        });
    }

    if (closeCancelBtn) closeCancelBtn.addEventListener('click', closeCancelModal);
    if (dismissCancelBtn) dismissCancelBtn.addEventListener('click', closeCancelModal);
    if (cancelModal) {
        cancelModal.addEventListener('click', (event) => {
            if (event.target === cancelModal) closeCancelModal();
        });
    }
    if (confirmCancelBtn) {
        confirmCancelBtn.addEventListener('click', () => submitOrderCancellation(userId));
    }

    if (closeInquiryBtn) closeInquiryBtn.addEventListener('click', closeOrderInquiryModal);
    if (cancelInquiryBtn) cancelInquiryBtn.addEventListener('click', closeOrderInquiryModal);
    if (inquiryModal) {
        inquiryModal.addEventListener('click', (event) => {
            if (event.target === inquiryModal) closeOrderInquiryModal();
        });
    }
    if (inquiryForm) {
        inquiryForm.addEventListener('submit', async (event) => {
            event.preventDefault();
            await submitOrderInquiry(userId, userEmail, currentUser);
        });
    }
}

function openOrderDetailModal(order) {
    const modal = document.getElementById('order-detail-modal');
    const titleEl = document.getElementById('detail-modal-title');
    const bodyEl = document.getElementById('detail-modal-body');

    const shortId = `#${String(order._id).substring(0, 8).toUpperCase()}`;
    const totalPrice = Number(order.totalPrice) || 0;
    const paidAmount = Number(order.actualDepositPaid) || 0;
    const remainingBalance = Math.max(0, Number((totalPrice - paidAmount).toFixed(2)));

    if (titleEl) titleEl.textContent = `Order Details — ${shortId}`;

    const itemsHTML = (order.orderItems || []).map(item => {
        const imgUrl = item.image || 'https://placehold.co/60x60/e9ecef/495057?text=Part';
        const lineTotal = (Number(item.price) || 0) * (Number(item.qty) || 1);
        return `
            <div class="detail-item-row">
                <div class="detail-item-left">
                    <img src="${imgUrl}" alt="${item.name}" class="detail-item-thumb">
                    <div>
                        <strong>${item.name}</strong>
                        <div class="order-date-text">Qty: ${item.qty} &times; $${Number(item.price).toLocaleString()}</div>
                    </div>
                </div>
                <strong>$${lineTotal.toLocaleString()}</strong>
            </div>
        `;
    }).join('');

    const historyList = order.paymentHistory || [];
    const historyHTML = historyList.length > 0
        ? historyList.map(entry => {
            const paidDate = entry.paidAt ? new Date(entry.paidAt).toLocaleString() : 'N/A';
            const amountLabel = entry.amount < 0
                ? `-$${Math.abs(entry.amount).toLocaleString()} (Refund)`
                : `$${Number(entry.amount).toLocaleString()}`;
            return `
                <div class="payment-log-entry">
                    <div class="payment-log-top">
                        <span>Ref: ${entry.transactionRef}</span>
                        <span>${amountLabel}</span>
                    </div>
                    <div class="payment-log-meta">
                        ${entry.method} • ${entry.note || 'Payment recorded'} • ${paidDate}
                    </div>
                </div>
            `;
        }).join('')
        : '<p class="order-date-text">No upfront QR payment recorded (Cash on Delivery).</p>';

    const cancelInfoHTML = order.status === 'Cancelled'
        ? `
            <div class="detail-section">
                <h4>Cancellation Information</h4>
                <div class="cancel-notice-box">
                    <strong>Reason:</strong> ${order.cancelReason || 'Cancelled by customer'}<br>
                    <strong>Cancelled At:</strong> ${order.cancelledAt ? new Date(order.cancelledAt).toLocaleString() : 'N/A'}
                </div>
            </div>
        `
        : '';

    bodyEl.innerHTML = `
        <div class="detail-section">
            <h4>Purchased Components</h4>
            ${itemsHTML}
        </div>

        <div class="detail-section">
            <h4>Payment Summary</h4>
            <div class="detail-payment-box">
                <div class="detail-payment-line"><span>Payment Method:</span><strong>${order.paymentMethod}</strong></div>
                <div class="detail-payment-line"><span>Payment Status:</span><strong>${order.paymentStatus}</strong></div>
                <div class="detail-payment-line"><span>Order Total:</span><strong>$${totalPrice.toLocaleString()}</strong></div>
                <div class="detail-payment-line"><span>Amount Paid Upfront:</span><strong>$${paidAmount.toLocaleString()}</strong></div>
                <div class="detail-payment-line"><span>Remaining Balance:</span><strong>$${remainingBalance.toLocaleString()}</strong></div>
            </div>
        </div>

        <div class="detail-section">
            <h4>QR &amp; Transaction History</h4>
            ${historyHTML}
        </div>

        ${cancelInfoHTML}
    `;

    if (modal) modal.classList.add('is-open');
}

function closeDetailModal() {
    const modal = document.getElementById('order-detail-modal');
    if (modal) modal.classList.remove('is-open');
}

function openCancelModal(order) {
    pendingCancelOrderId = order._id;

    const modal = document.getElementById('cancel-order-modal');
    const infoEl = document.getElementById('cancel-order-info');
    const noteEl = document.getElementById('cancel-reason-note');

    const shortId = `#${String(order._id).substring(0, 8).toUpperCase()}`;
    const refundNote = order.actualDepositPaid > 0
        ? ` Since you paid $${Number(order.actualDepositPaid).toLocaleString()} upfront via QR, a refund will be initiated automatically.`
        : '';

    if (infoEl) {
        infoEl.textContent = `Are you sure you want to cancel order ${shortId}?${refundNote}`;
    }
    if (noteEl) noteEl.value = '';
    if (modal) modal.classList.add('is-open');
}

function closeCancelModal() {
    const modal = document.getElementById('cancel-order-modal');
    if (modal) modal.classList.remove('is-open');
    pendingCancelOrderId = null;
}

async function submitOrderCancellation(userId) {
    if (!pendingCancelOrderId) return;

    const reasonSelect = document.getElementById('cancel-reason-select')?.value || 'Cancelled by customer';
    const reasonNote = (document.getElementById('cancel-reason-note')?.value || '').trim();
    const combinedReason = reasonNote ? `${reasonSelect} — ${reasonNote}` : reasonSelect;

    try {
        const response = await fetch(`http://localhost:5001/api/orders/${pendingCancelOrderId}/cancel`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userId, reason: combinedReason })
        });

        const data = await response.json();

        if (response.ok) {
            closeCancelModal();
            await SmartNotify.modal({
                type: 'success',
                title: 'Order Cancelled',
                message: data.message || 'Your order has been cancelled successfully.',
                buttonText: 'Done'
            });
            loadUserOrders(userId);
        } else {
            SmartNotify.modal({
                type: 'error',
                title: 'Cancellation Failed',
                message: data.message || 'Could not cancel this order.',
                buttonText: 'Close'
            });
        }
    } catch (error) {
        console.error('Error cancelling order:', error);
        SmartNotify.toast('Server communication error while cancelling order.', 'error', 'Connection Error');
    }
}

function openOrderInquiryModal(order) {
    pendingInquiryOrder = order;
    const modal = document.getElementById('order-inquiry-modal');
    const labelEl = document.getElementById('inquiry-order-label');
    const msgEl = document.getElementById('inquiry-message');

    const shortId = String(order._id).substring(0, 8).toUpperCase();
    if (labelEl) {
        labelEl.textContent = `Sending an inquiry for Order #${shortId} ($${Number(order.totalPrice).toLocaleString()} — ${order.status}). An email alert will be sent directly to our Admin team.`;
    }
    if (msgEl) msgEl.value = '';
    if (modal) modal.classList.add('is-open');
}

function closeOrderInquiryModal() {
    const modal = document.getElementById('order-inquiry-modal');
    if (modal) modal.classList.remove('is-open');
    pendingInquiryOrder = null;
}

async function submitOrderInquiry(userId, userEmail, currentUser) {
    if (!pendingInquiryOrder) return;

    const shortId = String(pendingInquiryOrder._id).substring(0, 8).toUpperCase();
    const topic = document.getElementById('inquiry-topic').value;
    const message = document.getElementById('inquiry-message').value.trim();
    const submitBtn = document.getElementById('submitInquiryBtn');

    const payload = {
        userId,
        customerName: currentUser.fullname || currentUser.username || 'Customer',
        customerEmail: userEmail,
        orderId: shortId,
        source: 'Order Inquiry',
        subject: `Order #${shortId}: ${topic}`,
        message
    };

    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Sending...';
    }

    try {
        const response = await fetch('http://localhost:5001/api/support', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        const data = await response.json();

        if (response.ok) {
            closeOrderInquiryModal();
            SmartNotify.toast(data.message || 'Your order inquiry has been sent!', 'success', 'Inquiry Submitted');
            loadUserSupportTickets(userEmail);
        } else {
            SmartNotify.toast(data.message || 'Could not submit inquiry.', 'error', 'Submission Failed');
        }
    } catch (error) {
        console.error('Error submitting order inquiry:', error);
        SmartNotify.toast('Server communication error.', 'error', 'Connection Error');
    } finally {
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.textContent = 'Send to Support';
        }
    }
}