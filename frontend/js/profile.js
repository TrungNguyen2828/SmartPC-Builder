let currentProfileUser = null;
let customerOrdersCache = [];
let activeProfileOrderTab = 'all';

document.addEventListener('DOMContentLoaded', async () => {
    const isAuthenticated = await checkProfileAuth();
    if (!isAuthenticated) return;

    setupNavbarAuthUI();
    updateFloatingCartBadge();
    bindProfileFormEvents();
    bindOrderFilterTabs();
    bindProfileModalEvents();

    await Promise.all([
        loadUserProfileFromServer(),
        loadCustomerOrders(),
        loadCustomerInquiries()
    ]);
});

function escapeProfHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// ==========================================
// 1. AUTHENTICATION & NAVBAR INITIALIZATION
// ==========================================
async function checkProfileAuth() {
    const workspace = document.getElementById('profileWorkspace');
    const rawUser = localStorage.getItem('currentUser');

    if (!rawUser) {
        if (workspace) workspace.classList.add('is-hidden');
        await SmartNotify.modal({
            type: 'warning',
            title: 'Login Required',
            message: 'Please log in to view your account details and track your orders.',
            buttonText: 'Go to Login'
        });
        window.location.replace('login.html');
        return false;
    }

    currentProfileUser = JSON.parse(rawUser);
    return true;
}

function setupNavbarAuthUI() {
    const guestMenu = document.getElementById('guest-menu');
    const userMenu = document.getElementById('user-menu');
    const userNameDisplay = document.getElementById('userNameDisplay');
    const userAvatar = document.getElementById('userAvatar');
    const adminMenuLink = document.getElementById('adminMenuLink');
    const logoutBtn = document.getElementById('logoutBtn');

    if (guestMenu) guestMenu.classList.add('is-hidden');
    if (userMenu) userMenu.style.display = 'flex';

    const displayName = currentProfileUser.fullname || currentProfileUser.username || 'Customer';
    const role = String(currentProfileUser.role || 'customer').toLowerCase().trim();
    const avatarUrl = `https://ui-avatars.com/api/?name=${encodeURIComponent(displayName)}&background=2563eb&color=fff`;

    if (userNameDisplay) userNameDisplay.textContent = displayName;
    if (userAvatar) userAvatar.src = avatarUrl;

    if (adminMenuLink && role !== 'admin' && role !== 'staff') {
        adminMenuLink.classList.add('is-hidden');
    }

    if (logoutBtn) {
        logoutBtn.addEventListener('click', async (event) => {
            event.preventDefault();
            const confirmed = await SmartNotify.confirm({
                title: 'Log Out?',
                message: 'Are you sure you want to log out of your SmartPC Builder account?',
                confirmText: 'Log Out',
                cancelText: 'Stay Logged In'
            });
            if (!confirmed) return;

            localStorage.removeItem('currentUser');
            window.location.href = 'home.html';
        });
    }

    renderProfileSidebarHeader(displayName, role, avatarUrl);
}

function renderProfileSidebarHeader(displayName, role, avatarUrl) {
    const bigAvatar = document.getElementById('profileBigAvatar');
    const titleEl = document.getElementById('profileDisplayName');
    const roleBadge = document.getElementById('profileRoleBadge');

    if (bigAvatar) bigAvatar.src = avatarUrl;
    if (titleEl) titleEl.textContent = displayName;
    if (roleBadge) {
        const normalizedRole = role === 'user' ? 'CUSTOMER' : role.toUpperCase();
        roleBadge.textContent = normalizedRole;
    }

    document.getElementById('prof-fullname').value = displayName;
    document.getElementById('prof-email').value = currentProfileUser.email || '';
    document.getElementById('prof-phone').value = currentProfileUser.phone || '';
    document.getElementById('prof-address').value = currentProfileUser.address || '';
}

function updateFloatingCartBadge() {
    const badge = document.getElementById('floating-cart-badge');
    if (!badge) return;

    const userIdentifier = currentProfileUser && (currentProfileUser.email || currentProfileUser._id || currentProfileUser.id);
    const scopedKey = userIdentifier ? `cart_${userIdentifier}` : null;
    const rawCart =
        (scopedKey && localStorage.getItem(scopedKey)) ||
        localStorage.getItem('cart') ||
        localStorage.getItem('smartpc_cart') ||
        '[]';

    try {
        const items = JSON.parse(rawCart);
        const totalQty = Array.isArray(items)
            ? items.reduce((sum, item) => sum + (Number(item.qty ?? item.quantity ?? 1)), 0)
            : 0;
        badge.textContent = String(totalQty);
    } catch (err) {
        badge.textContent = '0';
    }
}

// ==========================================
// 2. LOAD & SAVE ACCOUNT PROFILE
// ==========================================
async function loadUserProfileFromServer() {
    if (!currentProfileUser || !currentProfileUser.email) return;

    try {
        const response = await fetch(`http://localhost:5001/api/users/profile/${encodeURIComponent(currentProfileUser.email)}`);
        if (!response.ok) return;

        const profileData = await response.json();
        currentProfileUser = {
            ...currentProfileUser,
            ...profileData
        };
        localStorage.setItem('currentUser', JSON.stringify(currentProfileUser));

        const displayName = currentProfileUser.fullname || currentProfileUser.username || 'Customer';
        const role = String(currentProfileUser.role || 'customer').toLowerCase().trim();
        const avatarUrl = `https://ui-avatars.com/api/?name=${encodeURIComponent(displayName)}&background=2563eb&color=fff`;

        renderProfileSidebarHeader(displayName, role, avatarUrl);
    } catch (error) {
        console.error('Could not sync profile from server:', error);
    }
}

function bindProfileFormEvents() {
    const form = document.getElementById('profileUpdateForm');
    const saveBtn = document.getElementById('saveProfileBtn');
    const refreshOrdersBtn = document.getElementById('refreshOrdersBtn');
    const refreshInquiriesBtn = document.getElementById('refreshInquiriesBtn');

    if (refreshOrdersBtn) {
        refreshOrdersBtn.addEventListener('click', () => loadCustomerOrders(true));
    }

    if (refreshInquiriesBtn) {
        refreshInquiriesBtn.addEventListener('click', () => loadCustomerInquiries());
    }

    if (!form) return;

    form.addEventListener('submit', async (event) => {
        event.preventDefault();

        const payload = {
            userId: currentProfileUser._id || currentProfileUser.id,
            email: currentProfileUser.email,
            fullname: document.getElementById('prof-fullname').value.trim(),
            phone: document.getElementById('prof-phone').value.trim(),
            address: document.getElementById('prof-address').value.trim()
        };

        if (saveBtn) {
            saveBtn.disabled = true;
            saveBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Saving...';
        }

        try {
            let response = await fetch(`http://localhost:5001/api/users/profile/${encodeURIComponent(currentProfileUser.email)}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });

            if (response.status === 404) {
                response = await fetch('http://localhost:5001/api/users/profile', {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });
            }

            if (response.ok) {
                const resData = await response.json();
                const updatedUser = resData.user || payload;
                currentProfileUser = { ...currentProfileUser, ...updatedUser };
                localStorage.setItem('currentUser', JSON.stringify(currentProfileUser));
                setupNavbarAuthUI();
                SmartNotify.toast('Your profile and delivery details have been saved.', 'success', 'Profile Updated');
            } else {
                const errData = await response.json().catch(() => ({}));
                SmartNotify.toast(errData.message || 'Could not update profile.', 'error', 'Update Failed');
            }
        } catch (error) {
            SmartNotify.toast('Cannot connect to server. Please check the backend.', 'error', 'Connection Error');
        } finally {
            if (saveBtn) {
                saveBtn.disabled = false;
                saveBtn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Save Profile Changes';
            }
        }
    });
}

// ==========================================
// 3. ORDER HISTORY & STRICT PENDING-ONLY CANCELLATION POLICY
// ==========================================
function bindOrderFilterTabs() {
    const tabButtons = document.querySelectorAll('.prof-tab-btn');
    tabButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            activeProfileOrderTab = btn.getAttribute('data-prof-tab') || 'all';
            tabButtons.forEach(b => b.classList.remove('active-prof-tab'));
            btn.classList.add('active-prof-tab');
            renderCustomerOrders();
        });
    });
}

async function loadCustomerOrders(showToastOnRefresh = false) {
    const listContainer = document.getElementById('customerOrdersList');
    if (!listContainer) return;

    const identifier = currentProfileUser._id || currentProfileUser.id || currentProfileUser.email;
    if (!identifier) return;

    try {
        const response = await fetch(`http://localhost:5001/api/orders/user/${encodeURIComponent(identifier)}`);
        const orders = await response.json();

        if (!response.ok || !Array.isArray(orders)) {
            throw new Error('Failed to load orders');
        }

        customerOrdersCache = orders;
        updateProfileOrderTabCounts();
        renderCustomerOrders();

        if (showToastOnRefresh) {
            SmartNotify.toast('Order statuses synced with store database.', 'info', 'Orders Refreshed');
        }
    } catch (error) {
        console.error('Error loading user orders:', error);
        listContainer.innerHTML = '<p class="profile-muted-text">Unable to load order history. Please verify the backend server is running.</p>';
    }
}

function updateProfileOrderTabCounts() {
    let pending = 0;
    let progress = 0;
    let delivered = 0;
    let cancelled = 0;

    customerOrdersCache.forEach(order => {
        const st = String(order.status || 'Pending').toLowerCase();
        if (st === 'pending') pending += 1;
        else if (st === 'processing' || st === 'shipped') progress += 1;
        else if (st === 'delivered') delivered += 1;
        else if (st === 'cancelled') cancelled += 1;
    });

    const setCount = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.textContent = String(val);
    };

    setCount('prof-count-all', customerOrdersCache.length);
    setCount('prof-count-pending', pending);
    setCount('prof-count-progress', progress);
    setCount('prof-count-delivered', delivered);
    setCount('prof-count-cancelled', cancelled);
}

function getOrderStatusPillClass(status) {
    switch (String(status || 'Pending').toLowerCase()) {
        case 'processing': return 'status-pill-processing';
        case 'shipped': return 'status-pill-shipped';
        case 'delivered': return 'status-pill-delivered';
        case 'cancelled': return 'status-pill-cancelled';
        default: return 'status-pill-pending';
    }
}

function buildStepperHtml(status) {
    const steps = ['Pending', 'Processing', 'Shipped', 'Delivered'];
    const currentIdx = steps.findIndex(s => s.toLowerCase() === String(status || 'Pending').toLowerCase());

    return `
        <div class="order-stepper">
            ${steps.map((label, index) => {
                let stateClass = '';
                let iconHtml = String(index + 1);

                if (status === 'Delivered' || index < currentIdx) {
                    stateClass = 'is-completed';
                    iconHtml = '<i class="fa-solid fa-check"></i>';
                } else if (index === currentIdx) {
                    stateClass = 'is-current';
                }

                return `
                    <div class="stepper-item ${stateClass}">
                        <span class="stepper-dot">${iconHtml}</span>
                        <span>${label}</span>
                    </div>
                `;
            }).join('')}
        </div>
    `;
}

function renderCustomerOrders() {
    const listContainer = document.getElementById('customerOrdersList');
    if (!listContainer) return;

    if (customerOrdersCache.length === 0) {
        listContainer.innerHTML = `
            <div class="empty-orders-box">
                <i class="fa-solid fa-box-open"></i>
                <h3>No Orders Placed Yet</h3>
                <p>Explore our verified PC components or build a custom rig to place your first order.</p>
                <a href="pc-builder.html" class="btn-shop-now"><i class="fa-solid fa-screwdriver-wrench"></i> Launch PC Builder</a>
            </div>
        `;
        return;
    }

    const filtered = customerOrdersCache.filter(order => {
        const st = String(order.status || 'Pending').toLowerCase();
        if (activeProfileOrderTab === 'pending') return st === 'pending';
        if (activeProfileOrderTab === 'progress') return st === 'processing' || st === 'shipped';
        if (activeProfileOrderTab === 'delivered') return st === 'delivered';
        if (activeProfileOrderTab === 'cancelled') return st === 'cancelled';
        return true;
    });

    if (filtered.length === 0) {
        listContainer.innerHTML = '<p class="profile-muted-text">No orders found in this status tab.</p>';
        return;
    }

    listContainer.innerHTML = '';

    filtered.forEach(order => {
        const card = document.createElement('article');
        card.className = 'customer-order-card';

        const shortId = String(order._id || '').substring(0, 8).toUpperCase();
        const status = order.status || 'Pending';
        const createdDate = order.createdAt ? new Date(order.createdAt).toLocaleString() : 'N/A';
        const totalPrice = Number(order.totalPrice || 0);
        const paidAmount = Number(order.actualDepositPaid || 0);
        const paymentStatus = order.paymentStatus || 'Unpaid';

        // Warranty badge for Delivered orders (+36 months)
        let warrantyBadgeHtml = '';
        if (status === 'Delivered' && order.createdAt) {
            const expDate = new Date(order.createdAt);
            expDate.setMonth(expDate.getMonth() + 36);
            warrantyBadgeHtml = `
                <span class="warranty-active-pill" title="36-Month Official Hardware Warranty">
                    <i class="fa-solid fa-shield-check"></i> 36M Warranty (Until ${expDate.toLocaleDateString()})
                </span>
            `;
        }

        // Progress tracker vs Cancelled banner
        const progressOrCancelledHtml = status === 'Cancelled'
            ? `
                <div class="order-cancelled-strip">
                    <span><i class="fa-solid fa-circle-xmark"></i> <strong>Cancelled Reason:</strong> ${escapeProfHtml(order.cancelReason || 'Cancelled while Pending')}</span>
                    <span>${paymentStatus === 'Refund Pending' ? '<strong>Refund Status:</strong> Queued (3–5 business days)' : 'No charge applied'}</span>
                </div>
            `
            : buildStepperHtml(status);

        // Component preview rows
        const items = Array.isArray(order.orderItems) ? order.orderItems : [];
        const itemsHtml = items.map(item => {
            const thumb = item.image || 'https://placehold.co/50x50?text=Part';
            const qty = Number(item.qty) || 1;
            const unitPrice = Number(item.price) || 0;
            const lineTotal = Number((qty * unitPrice).toFixed(2));

            return `
                <div class="order-item-line">
                    <div class="order-item-line-left">
                        <img src="${escapeProfHtml(thumb)}" alt="${escapeProfHtml(item.name)}" class="order-item-thumb">
                        <div>
                            <div class="order-item-title">${escapeProfHtml(item.name)}</div>
                            <div class="order-item-meta">Qty: ${qty} &times; $${unitPrice.toLocaleString()}</div>
                        </div>
                    </div>
                    <div class="order-item-price">$${lineTotal.toLocaleString()}</div>
                </div>
            `;
        }).join('');

        // STRICT CANCELLATION POLICY UI CONTROL:
        // - Pending -> Active red "Cancel Order" button
        // - Processing / Shipped / Delivered -> Locked disabled button explaining why
        // - Cancelled -> No cancel button
        let cancellationActionHtml = '';
        if (status === 'Pending') {
            cancellationActionHtml = `
                <button type="button" class="btn-prof-cancel" title="Free cancellation available while order is Pending">
                    <i class="fa-solid fa-ban"></i> Cancel Order
                </button>
            `;
        } else if (status === 'Processing' || status === 'Shipped' || status === 'Delivered') {
            cancellationActionHtml = `
                <button type="button" class="btn-prof-cancel-locked" disabled title="Cancellation is locked because this order is already ${escapeProfHtml(status)}. Use Ask About Order for assistance.">
                    <i class="fa-solid fa-lock"></i> Cancellation Locked
                </button>
            `;
        }

        card.innerHTML = `
            <div class="order-card-header">
                <div class="order-card-id-group">
                    <span class="order-card-id">Order #${escapeProfHtml(shortId)}</span>
                    <span class="order-card-date">Placed on ${escapeProfHtml(createdDate)}</span>
                </div>
                <div class="order-card-badges">
                    ${warrantyBadgeHtml}
                    <span class="order-status-pill ${getOrderStatusPillClass(status)}">${escapeProfHtml(status)}</span>
                </div>
            </div>

            ${progressOrCancelledHtml}

            <div class="order-card-items">
                ${itemsHtml}
            </div>

            <div class="order-card-footer">
                <div class="order-payment-summary">
                    <div>
                        Total: <span class="order-total-highlight">$${totalPrice.toLocaleString()}</span>
                        • <strong>${escapeProfHtml(order.paymentMethod || 'COD')}</strong> (${escapeProfHtml(paymentStatus)})
                    </div>
                    <div>
                        Paid: <strong>$${paidAmount.toLocaleString()}</strong>
                        ${order.transactionRef ? ` • <span class="order-qr-tag">Ref: ${escapeProfHtml(order.transactionRef)}</span>` : ''}
                    </div>
                </div>

                <div class="order-card-actions">
                    <button type="button" class="btn-prof-details">
                        <i class="fa-solid fa-receipt"></i> Order Details
                    </button>
                    <button type="button" class="btn-prof-ask">
                        <i class="fa-solid fa-headset"></i> Ask About Order
                    </button>
                    ${cancellationActionHtml}
                </div>
            </div>
        `;

        card.querySelector('.btn-prof-details').addEventListener('click', () => {
            openProfileOrderDetailModal(order);
        });

        card.querySelector('.btn-prof-ask').addEventListener('click', () => {
            openOrderInquiryModal(order);
        });

        const cancelBtn = card.querySelector('.btn-prof-cancel');
        if (cancelBtn && status === 'Pending') {
            cancelBtn.addEventListener('click', () => {
                openCancelOrderModal(order);
            });
        }

        listContainer.appendChild(card);
    });
}

// ==========================================
// 4. ORDER DETAILS, CANCEL & INQUIRY MODALS
// ==========================================
function bindProfileModalEvents() {
    const detailModal = document.getElementById('profileOrderDetailModal');
    const cancelModal = document.getElementById('cancelOrderModal');
    const inquiryModal = document.getElementById('orderInquiryModal');

    document.getElementById('closeProfDetailModalBtn')?.addEventListener('click', () => detailModal.classList.remove('is-open'));
    document.getElementById('dismissProfDetailModalBtn')?.addEventListener('click', () => detailModal.classList.remove('is-open'));

    document.getElementById('closeCancelModalBtn')?.addEventListener('click', () => cancelModal.classList.remove('is-open'));
    document.getElementById('abortCancelModalBtn')?.addEventListener('click', () => cancelModal.classList.remove('is-open'));

    document.getElementById('closeInquiryModalBtn')?.addEventListener('click', () => inquiryModal.classList.remove('is-open'));
    document.getElementById('cancelInquiryModalBtn')?.addEventListener('click', () => inquiryModal.classList.remove('is-open'));

    [detailModal, cancelModal, inquiryModal].forEach(modal => {
        if (!modal) return;
        modal.addEventListener('click', (event) => {
            if (event.target === modal) modal.classList.remove('is-open');
        });
    });

    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
            detailModal?.classList.remove('is-open');
            cancelModal?.classList.remove('is-open');
            inquiryModal?.classList.remove('is-open');
        }
    });

    const cancelForm = document.getElementById('cancelOrderForm');
    if (cancelForm) {
        cancelForm.addEventListener('submit', async (event) => {
            event.preventDefault();
            await submitPendingOrderCancellation();
        });
    }

    const inquiryForm = document.getElementById('orderInquiryForm');
    if (inquiryForm) {
        inquiryForm.addEventListener('submit', async (event) => {
            event.preventDefault();
            await submitCustomerOrderInquiry();
        });
    }
}

function openProfileOrderDetailModal(order) {
    const modal = document.getElementById('profileOrderDetailModal');
    const titleEl = document.getElementById('profDetailModalTitle');
    const statusPill = document.getElementById('profDetailStatusPill');
    const bodyEl = document.getElementById('profDetailModalBody');
    if (!modal || !bodyEl) return;

    const shortId = String(order._id || '').substring(0, 8).toUpperCase();
    const status = order.status || 'Pending';
    const totalPrice = Number(order.totalPrice || 0);
    const paidAmount = Number(order.actualDepositPaid || 0);
    const remaining = status === 'Cancelled' ? 0 : Math.max(0, Number((totalPrice - paidAmount).toFixed(2)));

    if (titleEl) titleEl.textContent = `Order Receipt — #${shortId}`;
    if (statusPill) {
        statusPill.textContent = status;
        statusPill.className = `order-status-pill ${getOrderStatusPillClass(status)}`;
    }

    const items = Array.isArray(order.orderItems) ? order.orderItems : [];
    const itemsHtml = items.map(item => `
        <div class="order-item-line">
            <div class="order-item-line-left">
                <img src="${escapeProfHtml(item.image || 'https://placehold.co/50x50?text=Part')}" alt="${escapeProfHtml(item.name)}" class="order-item-thumb">
                <div>
                    <div class="order-item-title">${escapeProfHtml(item.name)}</div>
                    <div class="order-item-meta">Qty: ${Number(item.qty) || 1} &times; $${Number(item.price || 0).toLocaleString()}</div>
                </div>
            </div>
            <div class="order-item-price">$${Number(((Number(item.qty) || 1) * Number(item.price || 0)).toFixed(2)).toLocaleString()}</div>
        </div>
    `).join('');

    const txHistory = Array.isArray(order.paymentHistory) ? order.paymentHistory : [];
    const txHtml = txHistory.length > 0
        ? txHistory.map(tx => {
            const amt = Number(tx.amount) || 0;
            const formattedAmt = amt < 0 ? `-$${Math.abs(amt).toLocaleString()} (Refund)` : `$${amt.toLocaleString()}`;
            return `
                <div class="prof-tx-box">
                    <div class="prof-tx-row">
                        <span>Ref: ${escapeProfHtml(tx.transactionRef || 'N/A')}</span>
                        <span>${formattedAmt}</span>
                    </div>
                    <div class="prof-tx-sub">
                        ${escapeProfHtml(tx.method || order.paymentMethod)} • ${escapeProfHtml(tx.note || 'Recorded')} • ${escapeProfHtml(tx.paidAt ? new Date(tx.paidAt).toLocaleString() : 'N/A')}
                    </div>
                </div>
            `;
        }).join('')
        : '<p class="profile-muted-text">No upfront QR transaction recorded (Cash on Delivery).</p>';

    bodyEl.innerHTML = `
        <div class="prof-detail-section">
            <h4>Purchased Hardware Components</h4>
            <div class="order-card-items">${itemsHtml}</div>
        </div>

        <div class="prof-detail-section">
            <h4>Payment &amp; Balance Breakdown</h4>
            <div class="prof-tx-box">
                <div class="prof-tx-row"><span>Order Total (incl. 10% Tax):</span><span>$${totalPrice.toLocaleString()}</span></div>
                <div class="prof-tx-row"><span>Amount Paid / Deposit:</span><span>$${paidAmount.toLocaleString()}</span></div>
                <div class="prof-tx-row"><span>Remaining Balance on Delivery:</span><span>$${remaining.toLocaleString()}</span></div>
            </div>
        </div>

        <div class="prof-detail-section">
            <h4>Transaction &amp; Refund Log</h4>
            ${txHtml}
        </div>
    `;

    modal.classList.add('is-open');
}

function openCancelOrderModal(order) {
    if (order.status !== 'Pending') {
        SmartNotify.modal({
            type: 'warning',
            title: 'Cancellation Locked',
            message: `Order #${String(order._id).substring(0, 8).toUpperCase()} is already "${order.status}" and can no longer be self-cancelled. Please use "Ask About Order" to contact Customer Support.`,
            buttonText: 'Got It'
        });
        return;
    }

    const modal = document.getElementById('cancelOrderModal');
    const summaryText = document.getElementById('cancelOrderSummaryText');
    const refundBox = document.getElementById('cancelRefundNoticeBox');
    const targetInput = document.getElementById('cancelTargetOrderId');
    const customNote = document.getElementById('cancelCustomNote');

    if (!modal || !targetInput) return;

    const shortId = String(order._id || '').substring(0, 8).toUpperCase();
    const paidAmount = Number(order.actualDepositPaid || 0);
    const totalPrice = Number(order.totalPrice || 0);

    targetInput.value = order._id;
    if (customNote) customNote.value = '';

    if (summaryText) {
        summaryText.innerHTML = `You are cancelling <strong>Order #${escapeProfHtml(shortId)}</strong> (Total: <strong>$${totalPrice.toLocaleString()}</strong>). Reserved hardware stock will be released immediately.`;
    }

    if (refundBox) {
        if (paidAmount > 0) {
            refundBox.className = 'cancel-refund-notice refund-notice-paid';
            refundBox.innerHTML = `<i class="fa-solid fa-Money-bill-transfer"></i> <strong>Deposit / Payment Refund ($${paidAmount.toLocaleString()}):</strong> Your QR payment will be automatically marked as <strong>Refund Pending</strong> and returned within 3–5 business days.`;
        } else {
            refundBox.className = 'cancel-refund-notice refund-notice-unpaid';
            refundBox.innerHTML = `<i class="fa-solid fa-circle-check"></i> <strong>Free Cancellation:</strong> No upfront payment was charged on this COD order.`;
        }
    }

    modal.classList.add('is-open');
}

async function submitPendingOrderCancellation() {
    const orderId = document.getElementById('cancelTargetOrderId').value;
    const selectedReason = document.getElementById('cancelReasonSelect').value;
    const customNote = document.getElementById('cancelCustomNote').value.trim();
    const submitBtn = document.getElementById('confirmCancelOrderBtn');
    const modal = document.getElementById('cancelOrderModal');

    if (!orderId) return;

    const finalReason = selectedReason === 'Other'
        ? (customNote || 'Cancelled by customer')
        : (customNote ? `${selectedReason} — ${customNote}` : selectedReason);

    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Cancelling...';
    }

    try {
        const response = await fetch(`http://localhost:5001/api/orders/${orderId}/cancel`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ reason: finalReason })
        });
        const data = await response.json();

        if (response.ok) {
            modal?.classList.remove('is-open');
            await SmartNotify.modal({
                type: 'success',
                title: 'Order Cancelled',
                message: data.message || 'Your pending order has been cancelled successfully.',
                buttonText: 'Done'
            });
            await loadCustomerOrders();
        } else {
            SmartNotify.modal({
                type: 'error',
                title: 'Cannot Cancel Order',
                message: data.message || 'This order is no longer eligible for cancellation.',
                buttonText: 'Close'
            });
            await loadCustomerOrders();
        }
    } catch (error) {
        SmartNotify.toast('Cannot connect to server. Please check the backend.', 'error', 'Connection Error');
    } finally {
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = '<i class="fa-solid fa-circle-xmark"></i> Confirm Cancellation';
        }
    }
}

// ==========================================
// 5. DIRECT ORDER INQUIRIES & SUPPORT HISTORY
// ==========================================
function openOrderInquiryModal(order) {
    const modal = document.getElementById('orderInquiryModal');
    const shortId = String(order._id || '').substring(0, 8).toUpperCase();

    document.getElementById('inquiryOrderShortId').value = shortId;
    document.getElementById('inquiryOrderDisplay').value = `Order #${shortId} (${order.status || 'Pending'} — $${Number(order.totalPrice || 0).toLocaleString()})`;
    document.getElementById('inquiryMessageInput').value = '';

    // Pre-select modification/refund topic if customer clicks Ask on a locked non-pending order
    const topicSelect = document.getElementById('inquiryTopicSelect');
    if (topicSelect && order.status !== 'Pending' && order.status !== 'Delivered') {
        topicSelect.value = 'Special Modification / Refund Request';
    }

    modal?.classList.add('is-open');
}

async function submitCustomerOrderInquiry() {
    const shortId = document.getElementById('inquiryOrderShortId').value;
    const topic = document.getElementById('inquiryTopicSelect').value;
    const message = document.getElementById('inquiryMessageInput').value.trim();
    const submitBtn = document.getElementById('submitOrderInquiryBtn');
    const modal = document.getElementById('orderInquiryModal');

    if (!message) return;

    const payload = {
        userId: currentProfileUser._id || currentProfileUser.id || null,
        customerName: currentProfileUser.fullname || currentProfileUser.username || 'Customer',
        customerEmail: currentProfileUser.email,
        source: 'Order Inquiry',
        orderId: shortId,
        subject: `Order #${shortId}: ${topic}`,
        message
    };

    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Sending...';
    }

    try {
        const response = await fetch('http://localhost:5001/api/support', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const data = await response.json();

        if (response.ok) {
            modal?.classList.remove('is-open');
            SmartNotify.toast('Your order inquiry has been sent to our Admin & Support team!', 'success', 'Inquiry Sent');
            await loadCustomerInquiries();
        } else {
            SmartNotify.toast(data.message || 'Could not submit inquiry.', 'error', 'Submission Failed');
        }
    } catch (error) {
        SmartNotify.toast('Cannot connect to server.', 'error', 'Connection Error');
    } finally {
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Send Order Inquiry';
        }
    }
}

async function loadCustomerInquiries() {
    const container = document.getElementById('profileInquiriesList');
    if (!container || !currentProfileUser?.email) return;

    try {
        const response = await fetch(`http://localhost:5001/api/support/user/${encodeURIComponent(currentProfileUser.email)}`);
        const tickets = await response.json();

        if (!response.ok || !Array.isArray(tickets) || tickets.length === 0) {
            container.innerHTML = '<p class="profile-muted-text">No order inquiries or support messages yet.</p>';
            return;
        }

        container.innerHTML = tickets.map(ticket => {
            const pillClass = ticket.status === 'Resolved'
                ? 'status-pill-delivered'
                : (ticket.status === 'Replied' ? 'status-pill-shipped' : 'status-pill-pending');

            const replyHtml = ticket.adminReply
                ? `<div class="prof-inquiry-reply"><strong>${escapeProfHtml(ticket.repliedBy || 'Support Team')}:</strong> ${escapeProfHtml(ticket.adminReply)}</div>`
                : '<div class="order-item-meta">Awaiting support team response...</div>';

            return `
                <div class="prof-inquiry-item">
                    <div class="prof-inquiry-top">
                        <span class="prof-inquiry-subject">${escapeProfHtml(ticket.subject)}</span>
                        <span class="order-status-pill ${pillClass}">${escapeProfHtml(ticket.status)}</span>
                    </div>
                    <p class="prof-inquiry-msg">${escapeProfHtml(ticket.message)}</p>
                    ${replyHtml}
                </div>
            `;
        }).join('');
    } catch (error) {
        container.innerHTML = '<p class="profile-muted-text">Unable to load support messages.</p>';
    }
}