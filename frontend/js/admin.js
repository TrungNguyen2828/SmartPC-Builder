let allProductsList = [];
let editingProductId = null;
let currentDashboardUser = null;

// Product Inventory filter & search state
let activeInventoryTab = 'all';
let inventoryCategoryFilter = 'all';
let inventorySearchQuery = '';

// Orders & KPI workspace state
let allOrdersCache = [];
let lowStockItemsCache = [];
let activeOrderTab = 'active';
let orderSearchQuery = '';

const LOW_STOCK_THRESHOLD = 5;

document.addEventListener('DOMContentLoaded', async () => {
    const authorized = await verifyDashboardAccess();
    if (!authorized) return;

    applyRolePermissions();
    bindSidebarNavigation();
    bindKpiCardEvents();
    bindAvailabilityHelper();
    bindProductFormEvents();
    bindInventoryToolbarEvents();
    bindInventoryTableEvents();
    bindOrderToolbarEvents();
    bindAdminOrderDetailModalEvents();
    refreshDashboardKpis();
});

function escapeAdminHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// ==========================================
// 0. ROLE-BASED ROUTE PROTECTION
// ==========================================
async function verifyDashboardAccess() {
    const layout = document.getElementById('dashboardLayout');
    const currentUserStr = localStorage.getItem('currentUser');

    if (!currentUserStr) {
        if (layout) layout.classList.add('sp-page-hidden');
        await SmartNotify.modal({
            type: 'warning',
            title: 'Authentication Required',
            message: 'Please log in with an Administrator or Staff account to access the dashboard.',
            buttonText: 'Go to Login'
        });
        window.location.replace('login.html');
        return false;
    }

    currentDashboardUser = JSON.parse(currentUserStr);
    const userRole = (currentDashboardUser.role || '').toLowerCase().trim();

    if (userRole !== 'admin' && userRole !== 'staff') {
        if (layout) layout.classList.add('sp-page-hidden');
        await SmartNotify.modal({
            type: 'error',
            title: 'Access Denied',
            message: 'Your account does not have permission to access the Admin & Staff Dashboard.',
            buttonText: 'Back to Store'
        });
        window.location.replace('home.html');
        return false;
    }

    return true;
}

function isCurrentUserAdmin() {
    return Boolean(currentDashboardUser && (currentDashboardUser.role || '').toLowerCase().trim() === 'admin');
}

// ==========================================
// 1. ROLE PERMISSIONS, KPI SUMMARY & SIDEBAR
// ==========================================
function applyRolePermissions() {
    const roleBadge = document.getElementById('currentRoleBadge');
    const deleteHint = document.getElementById('adminDeletePolicyHint');
    const kpiGrid = document.getElementById('kpiSummaryGrid');
    const isAdmin = isCurrentUserAdmin();

    if (roleBadge) {
        roleBadge.textContent = isAdmin ? 'ADMINISTRATOR' : 'STAFF';
    }

    if (deleteHint && !isAdmin) {
        deleteHint.classList.add('is-hidden-role');
    }

    if (kpiGrid) {
        kpiGrid.classList.toggle('is-staff-grid', !isAdmin);
    }

    document.querySelectorAll('[data-role="admin"]').forEach(el => {
        if (!isAdmin) {
            el.classList.add('is-hidden-role');
        }
    });

    if (isAdmin) {
        fetchAndRenderProducts();
    } else {
        switchToSection('orders-section');
    }
}

async function refreshDashboardKpis() {
    const [productsRes, ordersRes, supportRes] = await Promise.allSettled([
        fetch('http://localhost:5001/api/products').then(r => r.ok ? r.json() : []),
        fetch('http://localhost:5001/api/orders').then(r => r.ok ? r.json() : []),
        fetch('http://localhost:5001/api/support').then(r => r.ok ? r.json() : [])
    ]);

    if (productsRes.status === 'fulfilled' && Array.isArray(productsRes.value)) {
        updateKpiFromProducts(productsRes.value);
    }
    if (ordersRes.status === 'fulfilled' && Array.isArray(ordersRes.value)) {
        updateKpiFromOrders(ordersRes.value);
    }
    if (supportRes.status === 'fulfilled' && Array.isArray(supportRes.value)) {
        updateKpiFromTickets(supportRes.value);
    }
}

function updateKpiFromOrders(orders) {
    if (!Array.isArray(orders)) return;

    let collectedRevenue = 0;
    let pendingReceivables = 0;
    let deliveredOrdersCount = 0;

    let activeCount = 0;
    let pendingCount = 0;
    let processingOrShippedCount = 0;

    orders.forEach(order => {
        const status = String(order.status || 'Pending').toLowerCase();
        const total = Number(order.totalPrice || 0);
        const paid = Number(order.actualDepositPaid || 0);
        const isArchived = Boolean(order.isArchived);

        if (status !== 'cancelled') {
            if (status === 'delivered') {
                collectedRevenue += total;
                deliveredOrdersCount += 1;
            } else {
                collectedRevenue += paid;
                pendingReceivables += Math.max(0, total - paid);
            }
        }

        if (!isArchived && (status === 'pending' || status === 'processing' || status === 'shipped')) {
            activeCount += 1;
            if (status === 'pending') {
                pendingCount += 1;
            } else {
                processingOrShippedCount += 1;
            }
        }
    });

    if (isCurrentUserAdmin()) {
        const revValueEl = document.getElementById('kpiRevenueValue');
        const revSubEl = document.getElementById('kpiRevenueSub');
        const formattedCollected = Number(collectedRevenue.toFixed(2)).toLocaleString();

        if (revValueEl) revValueEl.textContent = `$${formattedCollected}`;
        if (revSubEl) {
            revSubEl.textContent = pendingReceivables > 0
                ? `+$${Number(pendingReceivables.toFixed(2)).toLocaleString()} pending on delivery`
                : `${deliveredOrdersCount} delivered order(s) settled`;
        }
    }

    const activeValEl = document.getElementById('kpiActiveOrdersValue');
    const activeSubEl = document.getElementById('kpiActiveOrdersSub');

    if (activeValEl) activeValEl.textContent = String(activeCount);
    if (activeSubEl) {
        activeSubEl.textContent = activeCount > 0
            ? `${pendingCount} Pending • ${processingOrShippedCount} In Progress`
            : 'All active orders fulfilled';
    }
}

function updateKpiFromProducts(products) {
    if (!Array.isArray(products)) return;

    let outOfStockCount = 0;
    let lowStockCount = 0;
    const flaggedItems = [];

    products.forEach(product => {
        if (product.availability === 'Pre-order') return;
        const qty = product.stock !== undefined ? Number(product.stock) : 10;

        if (qty <= 0) {
            outOfStockCount += 1;
            flaggedItems.push({ name: product.name, stock: 0 });
        } else if (qty <= LOW_STOCK_THRESHOLD) {
            lowStockCount += 1;
            flaggedItems.push({ name: product.name, stock: qty });
        }
    });

    lowStockItemsCache = flaggedItems;
    const totalAlerts = outOfStockCount + lowStockCount;

    const stockCardEl = document.getElementById('kpiCardStock');
    const stockValEl = document.getElementById('kpiLowStockValue');
    const stockSubEl = document.getElementById('kpiLowStockSub');

    if (stockCardEl) {
        stockCardEl.classList.toggle('kpi-alert-active', totalAlerts > 0);
    }
    if (stockValEl) {
        stockValEl.textContent = String(totalAlerts);
    }
    if (stockSubEl) {
        stockSubEl.textContent = totalAlerts > 0
            ? `${outOfStockCount} Out of Stock • ${lowStockCount} Low (≤ ${LOW_STOCK_THRESHOLD} left)`
            : 'All components well-stocked';
    }
}

function updateKpiFromTickets(tickets) {
    if (!Array.isArray(tickets)) return;

    let openTotal = 0;
    let awaitingReply = 0;
    let inProgress = 0;

    tickets.forEach(ticket => {
        const status = String(ticket.status || 'Open');
        if (status !== 'Resolved') {
            openTotal += 1;
            if (!ticket.adminReply || status === 'Open') {
                awaitingReply += 1;
            } else {
                inProgress += 1;
            }
        }
    });

    const supValEl = document.getElementById('kpiOpenTicketsValue');
    const supSubEl = document.getElementById('kpiOpenTicketsSub');

    if (supValEl) supValEl.textContent = String(openTotal);
    if (supSubEl) {
        supSubEl.textContent = openTotal > 0
            ? `${awaitingReply} awaiting reply • ${inProgress} replied`
            : 'All customer inquiries resolved';
    }
}

function bindKpiCardEvents() {
    const revCard = document.getElementById('kpiCardRevenue');
    const ordCard = document.getElementById('kpiCardOrders');
    const stockCard = document.getElementById('kpiCardStock');
    const supCard = document.getElementById('kpiCardSupport');

    if (revCard) {
        revCard.addEventListener('click', () => {
            if (!isCurrentUserAdmin()) return;
            activateOrderTabProgrammatically('all');
            switchToSection('orders-section');
        });
    }

    if (ordCard) {
        ordCard.addEventListener('click', () => {
            activateOrderTabProgrammatically('active');
            switchToSection('orders-section');
        });
    }

    if (stockCard) {
        stockCard.addEventListener('click', () => {
            if (isCurrentUserAdmin()) {
                activateInventoryTabProgrammatically('low-stock');
                switchToSection('inventory-section');
                return;
            }

            if (lowStockItemsCache.length === 0) {
                SmartNotify.toast('All catalog components currently have more than 5 units in stock.', 'success', 'Inventory Healthy');
                return;
            }

            const summaryLines = lowStockItemsCache
                .slice(0, 8)
                .map(item => item.stock <= 0 ? `• ${item.name} (OUT OF STOCK)` : `• ${item.name} (${item.stock} left)`)
                .join('\n');

            SmartNotify.modal({
                type: 'warning',
                title: 'Low Stock Components',
                message: `Components running low (≤ ${LOW_STOCK_THRESHOLD} units):\n${summaryLines}`,
                buttonText: 'Got It'
            });
        });
    }

    if (supCard) {
        supCard.addEventListener('click', () => {
            switchToSection('support-section');
        });
    }
}

function activateInventoryTabProgrammatically(tabKey) {
    activeInventoryTab = tabKey;
    document.querySelectorAll('.inv-tab-btn').forEach(btn => {
        btn.classList.toggle('active-order-tab', btn.getAttribute('data-inv-tab') === tabKey);
    });
}

function activateOrderTabProgrammatically(tabKey) {
    activeOrderTab = tabKey;
    document.querySelectorAll('.ord-tab-btn').forEach(btn => {
        btn.classList.toggle('active-order-tab', btn.getAttribute('data-order-tab') === tabKey);
    });
}

function bindSidebarNavigation() {
    const menuItems = document.querySelectorAll('.menu-item');

    menuItems.forEach(item => {
        item.addEventListener('click', () => {
            const targetId = item.getAttribute('data-target');
            switchToSection(targetId);
        });
    });
}

function switchToSection(targetId) {
    const menuItems = document.querySelectorAll('.menu-item');
    const sections = document.querySelectorAll('.content-section');

    menuItems.forEach(i => i.classList.remove('active'));
    sections.forEach(s => s.classList.remove('active-section'));

    const activeMenu = document.querySelector(`.menu-item[data-target="${targetId}"]`);
    const activeSection = document.getElementById(targetId);

    if (activeMenu) activeMenu.classList.add('active');
    if (activeSection) activeSection.classList.add('active-section');

    if (targetId === 'inventory-section') fetchAndRenderProducts();
    if (targetId === 'orders-section') fetchAndRenderOrders();
    if (targetId === 'support-section') fetchAndRenderSupportTickets();
    if (targetId === 'users-section') fetchAndRenderUsers();
}

function bindAvailabilityHelper() {
    const availabilitySelect = document.getElementById('add-availability');
    const leadTimeInput = document.getElementById('add-lead-time');

    if (!availabilitySelect || !leadTimeInput) return;

    availabilitySelect.addEventListener('change', () => {
        if (availabilitySelect.value === 'Pre-order') {
            if (!leadTimeInput.value || leadTimeInput.value === '1-2 business days') {
                leadTimeInput.value = '5-7 business days';
            }
        } else if (!leadTimeInput.value || leadTimeInput.value === '5-7 business days') {
            leadTimeInput.value = '1-2 business days';
        }
    });
}

// ==========================================
// 2. PRODUCTS MANAGEMENT & INVENTORY FILTERING (ADMIN ONLY)
// ==========================================
function bindInventoryToolbarEvents() {
    const invTabs = document.querySelectorAll('.inv-tab-btn');
    const categorySelect = document.getElementById('inventoryCategoryFilter');
    const searchInput = document.getElementById('inventorySearchInput');
    const clearSearchBtn = document.getElementById('clearInventorySearchBtn');

    invTabs.forEach(btn => {
        btn.addEventListener('click', () => {
            activeInventoryTab = btn.getAttribute('data-inv-tab') || 'all';
            invTabs.forEach(b => b.classList.remove('active-order-tab'));
            btn.classList.add('active-order-tab');
            renderFilteredProducts();
        });
    });

    if (categorySelect) {
        categorySelect.addEventListener('change', () => {
            inventoryCategoryFilter = categorySelect.value || 'all';
            renderFilteredProducts();
        });
    }

    if (searchInput) {
        searchInput.addEventListener('input', () => {
            inventorySearchQuery = searchInput.value.trim();
            if (clearSearchBtn) {
                clearSearchBtn.classList.toggle('is-hidden-role', inventorySearchQuery.length === 0);
            }
            renderFilteredProducts();
        });
    }

    if (clearSearchBtn && searchInput) {
        clearSearchBtn.addEventListener('click', () => {
            searchInput.value = '';
            inventorySearchQuery = '';
            clearSearchBtn.classList.add('is-hidden-role');
            renderFilteredProducts();
        });
    }
}

function bindProductFormEvents() {
    const addProductForm = document.getElementById('addProductForm');
    const submitButton = document.querySelector('.btn-submit');
    if (!addProductForm) return;

    addProductForm.addEventListener('submit', async (event) => {
        event.preventDefault();

        const name = document.getElementById('add-name').value.trim();
        const brand = document.getElementById('add-brand').value.trim();
        const category = document.getElementById('add-category').value.trim();
        const price = Number(document.getElementById('add-price').value);
        const stock = parseInt(document.getElementById('add-stock').value, 10) || 0;
        const availability = document.getElementById('add-availability').value;
        const leadTime = document.getElementById('add-lead-time').value.trim();
        const socket = document.getElementById('add-socket').value.trim().toUpperCase();
        const ramType = document.getElementById('add-ram-type').value;
        const wattage = parseInt(document.getElementById('add-wattage').value, 10) || 0;
        const description = document.getElementById('add-description').value.trim();
        const isHot = document.getElementById('add-is-hot').checked;

        const imageUrlInput = document.getElementById('add-image-url').value.trim();
        const imageFileInput = document.getElementById('add-image-file').files[0];

        let finalImage = '';

        if (imageFileInput) {
            try {
                finalImage = await convertBase64(imageFileInput);
            } catch (error) {
                SmartNotify.toast('Unable to read the selected image file.', 'error', 'Image Error');
                return;
            }
        } else if (imageUrlInput) {
            finalImage = imageUrlInput;
        } else {
            SmartNotify.modal({
                type: 'warning',
                title: 'Product Image Required',
                message: 'Please paste an image URL or upload an image file from your computer.',
                buttonText: 'Got It'
            });
            return;
        }

        const productData = {
            name,
            brand,
            category,
            price,
            stock,
            availability,
            leadTime,
            socket,
            ramType,
            wattage,
            image: finalImage,
            description,
            isHot
        };

        const isEditing = Boolean(editingProductId);
        const apiUrl = isEditing
            ? `http://localhost:5001/api/products/${editingProductId}`
            : 'http://localhost:5001/api/products';
        const apiMethod = isEditing ? 'PUT' : 'POST';

        try {
            const response = await fetch(apiUrl, {
                method: apiMethod,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(productData)
            });

            if (response.ok) {
                await SmartNotify.modal({
                    type: 'success',
                    title: isEditing ? 'Product Updated!' : 'Product Added!',
                    message: isEditing
                        ? `"${name}" has been updated in your catalog.`
                        : `"${name}" has been added to your inventory.`,
                    buttonText: 'View Inventory'
                });

                addProductForm.reset();
                document.getElementById('add-stock').value = 10;
                document.getElementById('add-lead-time').value = '1-2 business days';
                document.getElementById('add-wattage').value = 0;

                editingProductId = null;
                submitButton.textContent = 'Save Product';
                submitButton.classList.remove('btn-submit-edit');

                switchToSection('inventory-section');
            } else {
                const errorData = await response.json();
                SmartNotify.modal({
                    type: 'error',
                    title: 'Save Failed',
                    message: errorData.message || 'Failed to save product.',
                    buttonText: 'Close'
                });
            }
        } catch (error) {
            console.error('Failed to save product:', error);
            SmartNotify.modal({
                type: 'error',
                title: 'Connection Error',
                message: 'Cannot connect to the backend server on port 5001.',
                buttonText: 'Close'
            });
        }
    });
}

function bindInventoryTableEvents() {
    const productTableBody = document.getElementById('productListBody');
    const addProductForm = document.getElementById('addProductForm');
    const submitButton = document.querySelector('.btn-submit');
    if (!productTableBody) return;

    productTableBody.addEventListener('click', async (event) => {
        const targetBtn = event.target.closest('button[data-id]');
        if (!targetBtn) return;

        const productId = targetBtn.getAttribute('data-id');

        if (targetBtn.classList.contains('btn-hot-toggle')) {
            await toggleHotStatus(productId);
            return;
        }

        if (targetBtn.classList.contains('btn-delete')) {
            const targetProduct = allProductsList.find(p => p._id === productId);
            const prodLabel = targetProduct ? `"${targetProduct.name}"` : 'this product';

            const confirmed = await SmartNotify.confirm({
                title: 'Delete Product?',
                message: `Are you sure you want to permanently remove ${prodLabel} from inventory?`,
                confirmText: 'Delete Product',
                cancelText: 'Cancel',
                danger: true
            });

            if (!confirmed) return;

            try {
                const response = await fetch(`http://localhost:5001/api/products/${productId}`, {
                    method: 'DELETE'
                });
                const data = await response.json();

                if (response.ok) {
                    SmartNotify.toast(data.message || 'Product deleted successfully.', 'success', 'Product Removed');
                    if (editingProductId === productId) {
                        addProductForm.reset();
                        editingProductId = null;
                        submitButton.textContent = 'Save Product';
                        submitButton.classList.remove('btn-submit-edit');
                    }
                    fetchAndRenderProducts();
                } else {
                    SmartNotify.toast(data.message || 'Could not delete product.', 'error', 'Delete Failed');
                }
            } catch (error) {
                SmartNotify.toast('Cannot connect to the server.', 'error', 'Connection Error');
            }
            return;
        }

        if (targetBtn.classList.contains('btn-edit')) {
            const selectedProduct = allProductsList.find(p => p._id === productId);
            if (!selectedProduct) return;

            document.getElementById('add-name').value = selectedProduct.name || '';
            document.getElementById('add-brand').value = selectedProduct.brand || 'Other';
            document.getElementById('add-category').value = selectedProduct.category || '';
            document.getElementById('add-price').value = selectedProduct.price || 0;
            document.getElementById('add-stock').value = selectedProduct.stock !== undefined ? selectedProduct.stock : 10;
            document.getElementById('add-availability').value = selectedProduct.availability || 'In Stock';
            document.getElementById('add-lead-time').value = selectedProduct.leadTime || '1-2 business days';
            document.getElementById('add-socket').value = selectedProduct.socket || '';
            document.getElementById('add-ram-type').value = selectedProduct.ramType || '';
            document.getElementById('add-wattage').value = selectedProduct.wattage || 0;
            document.getElementById('add-description').value = selectedProduct.description || '';
            document.getElementById('add-image-url').value = selectedProduct.image || '';
            document.getElementById('add-is-hot').checked = Boolean(selectedProduct.isHot);

            editingProductId = productId;
            submitButton.textContent = 'Update Product';
            submitButton.classList.add('btn-submit-edit');

            SmartNotify.toast(`Editing "${selectedProduct.name}"`, 'info', 'Edit Mode');
            switchToSection('add-product-section');
        }
    });
}

async function toggleHotStatus(productId) {
    try {
        const response = await fetch(`http://localhost:5001/api/products/${productId}/hot`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' }
        });

        const data = await response.json();

        if (response.ok) {
            SmartNotify.toast(data.message || 'Hot status updated.', 'success', 'Catalog Updated');
            fetchAndRenderProducts();
        } else {
            SmartNotify.toast(data.message || 'Failed to update hot status.', 'error', 'Update Error');
        }
    } catch (error) {
        console.error('Error toggling hot status:', error);
        SmartNotify.toast('Cannot connect to the backend server.', 'error', 'Connection Error');
    }
}

async function fetchAndRenderProducts() {
    const tableBody = document.getElementById('productListBody');
    if (!tableBody) return;

    try {
        const response = await fetch('http://localhost:5001/api/products');
        allProductsList = await response.json();

        updateKpiFromProducts(allProductsList);
        updateInventoryTabBadges();
        renderFilteredProducts();
    } catch (error) {
        console.error('Error loading products:', error);
        tableBody.innerHTML = '<tr><td colspan="8" class="empty-message error-message">Error connecting to the server.</td></tr>';
    }
}

function updateInventoryTabBadges() {
    let allCount = allProductsList.length;
    let lowOrOutCount = 0;
    let outOnlyCount = 0;
    let hotCount = 0;
    let preorderCount = 0;

    allProductsList.forEach(product => {
        const isPreorder = product.availability === 'Pre-order';
        const stockQty = product.stock !== undefined ? Number(product.stock) : 10;

        if (isPreorder) {
            preorderCount += 1;
        } else {
            if (stockQty <= LOW_STOCK_THRESHOLD) {
                lowOrOutCount += 1;
            }
            if (stockQty <= 0) {
                outOnlyCount += 1;
            }
        }

        if (product.isHot) {
            hotCount += 1;
        }
    });

    const setBadge = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.textContent = String(val);
    };

    setBadge('count-inv-all', allCount);
    setBadge('count-inv-low', lowOrOutCount);
    setBadge('count-inv-out', outOnlyCount);
    setBadge('count-inv-hot', hotCount);
    setBadge('count-inv-preorder', preorderCount);

    const lowTabBtn = document.getElementById('invLowStockTabBtn');
    if (lowTabBtn) {
        lowTabBtn.classList.toggle('inv-tab-has-alert', lowOrOutCount > 0);
    }
}

function matchesInventoryCategory(productCategory, selectedCat) {
    if (!selectedCat || selectedCat === 'all') return true;
    const prodCat = String(productCategory || '').toLowerCase().trim();
    const target = selectedCat.toLowerCase().trim();

    if (target === 'vga') {
        return prodCat.includes('vga') || prodCat.includes('gpu');
    }
    if (target === 'power supply') {
        return prodCat.includes('power supply') || prodCat.includes('psu');
    }
    return prodCat.includes(target);
}

function renderFilteredProducts() {
    const tableBody = document.getElementById('productListBody');
    if (!tableBody) return;

    if (allProductsList.length === 0) {
        tableBody.innerHTML = '<tr><td colspan="8" class="empty-message">No products found in the database.</td></tr>';
        return;
    }

    const queryLower = inventorySearchQuery.toLowerCase();

    const filteredProducts = allProductsList.filter(product => {
        const isPreorder = product.availability === 'Pre-order';
        const stockQty = product.stock !== undefined ? Number(product.stock) : 10;

        if (activeInventoryTab === 'low-stock' && (isPreorder || stockQty > LOW_STOCK_THRESHOLD)) {
            return false;
        }
        if (activeInventoryTab === 'out-of-stock' && (isPreorder || stockQty > 0)) {
            return false;
        }
        if (activeInventoryTab === 'hot' && !product.isHot) {
            return false;
        }
        if (activeInventoryTab === 'preorder' && !isPreorder) {
            return false;
        }

        if (!matchesInventoryCategory(product.category, inventoryCategoryFilter)) {
            return false;
        }

        if (queryLower) {
            const haystack = [
                product.name,
                product.brand,
                product.category,
                product.socket,
                product.ramType
            ].join(' ').toLowerCase();

            if (!haystack.includes(queryLower)) {
                return false;
            }
        }

        return true;
    });

    tableBody.innerHTML = '';

    if (filteredProducts.length === 0) {
        const emptyHint = inventorySearchQuery
            ? `No products match "${escapeAdminHtml(inventorySearchQuery)}" with the current filters.`
            : (activeInventoryTab === 'low-stock'
                ? 'Great news! All non-preorder components currently have more than 5 units in stock.'
                : 'No products match the selected filter.');
        tableBody.innerHTML = `<tr><td colspan="8" class="empty-message">${emptyHint}</td></tr>`;
        return;
    }

    filteredProducts.forEach(product => {
        const row = document.createElement('tr');
        const imageUrl = product.image ? product.image : 'https://placehold.co/50x50?text=No+Img';
        const brandName = product.brand || 'Other';
        const stockQty = product.stock !== undefined ? Number(product.stock) : 10;
        const availability = product.availability || 'In Stock';
        const leadTime = product.leadTime || '1-2 business days';

        let stockBadgeClass = 'badge-instock';
        let stockBadgeText = 'In Stock';
        let isUrgentStock = false;

        if (availability === 'Pre-order') {
            stockBadgeClass = 'badge-preorder';
            stockBadgeText = 'Pre-order';
        } else if (stockQty <= 0) {
            stockBadgeClass = 'badge-outofstock';
            stockBadgeText = 'Out of Stock';
            isUrgentStock = true;
        } else if (stockQty <= LOW_STOCK_THRESHOLD) {
            stockBadgeClass = 'badge-lowstock';
            stockBadgeText = 'Low Stock';
            isUrgentStock = true;
        }

        const specParts = [];
        if (product.socket) specParts.push(product.socket);
        if (product.ramType) specParts.push(product.ramType);
        if (Number(product.wattage) > 0) specParts.push(`${product.wattage}W`);
        const specSubtitle = specParts.length > 0
            ? `<br><span class="inventory-spec-sub">${escapeAdminHtml(specParts.join(' • '))}</span>`
            : '';

        const hotButtonClass = product.isHot ? 'btn-hot-toggle btn-hot-active' : 'btn-hot-toggle btn-hot-inactive';
        const hotButtonText = product.isHot ? '🔥 Hot' : 'Standard';

        row.innerHTML = `
            <td><img src="${escapeAdminHtml(imageUrl)}" alt="${escapeAdminHtml(product.name)}"></td>
            <td class="product-name-cell">
                ${escapeAdminHtml(product.name)}
                ${specSubtitle}
            </td>
            <td><span class="brand-tag">${escapeAdminHtml(brandName)}</span></td>
            <td>${escapeAdminHtml(product.category)}</td>
            <td class="price-cell">$${Number(product.price).toLocaleString()}</td>
            <td>
                <div class="stock-info">
                    <span class="stock-badge ${stockBadgeClass}">${stockBadgeText}</span>
                    <span class="stock-qty-text ${isUrgentStock ? 'stock-qty-urgent' : ''}">Qty: ${stockQty} | ${escapeAdminHtml(leadTime)}</span>
                </div>
            </td>
            <td>
                <button type="button" class="${hotButtonClass}" data-id="${product._id}">${hotButtonText}</button>
            </td>
            <td class="actions-cell">
                <button type="button" class="btn-edit" data-id="${product._id}">Edit</button>
                <button type="button" class="btn-delete" data-id="${product._id}">Delete</button>
            </td>
        `;
        tableBody.appendChild(row);
    });
}

// ==========================================
// 3. ORDERS MANAGEMENT (DETAILS, TABS, SEARCH, ARCHIVE & ADMIN-ONLY DELETE)
// ==========================================
function bindOrderToolbarEvents() {
    const tabButtons = document.querySelectorAll('.ord-tab-btn');
    const searchInput = document.getElementById('orderSearchInput');
    const clearSearchBtn = document.getElementById('clearOrderSearchBtn');

    tabButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            activeOrderTab = btn.getAttribute('data-order-tab') || 'active';
            tabButtons.forEach(b => b.classList.remove('active-order-tab'));
            btn.classList.add('active-order-tab');
            renderFilteredOrders();
        });
    });

    if (searchInput) {
        searchInput.addEventListener('input', () => {
            orderSearchQuery = searchInput.value.trim();
            if (clearSearchBtn) {
                clearSearchBtn.classList.toggle('is-hidden-role', orderSearchQuery.length === 0);
            }
            renderFilteredOrders();
        });
    }

    if (clearSearchBtn && searchInput) {
        clearSearchBtn.addEventListener('click', () => {
            searchInput.value = '';
            orderSearchQuery = '';
            clearSearchBtn.classList.add('is-hidden-role');
            renderFilteredOrders();
        });
    }
}

function bindAdminOrderDetailModalEvents() {
    const modal = document.getElementById('adminOrderDetailModal');
    const closeBtn = document.getElementById('closeAdminOrderModalBtn');
    const dismissBtn = document.getElementById('dismissAdminOrderModalBtn');
    const printBtn = document.getElementById('printOrderSlipBtn');

    if (closeBtn) closeBtn.addEventListener('click', closeAdminOrderDetailModal);
    if (dismissBtn) dismissBtn.addEventListener('click', closeAdminOrderDetailModal);

    if (modal) {
        modal.addEventListener('click', (event) => {
            if (event.target === modal) closeAdminOrderDetailModal();
        });
    }

    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && modal && modal.classList.contains('is-open')) {
            closeAdminOrderDetailModal();
        }
    });

    if (printBtn) {
        printBtn.addEventListener('click', () => {
            window.print();
        });
    }
}

async function fetchAndRenderOrders() {
    const tableBody = document.getElementById('orderListBody');
    if (!tableBody) return;

    tableBody.innerHTML = '<tr><td colspan="6" class="empty-message">Loading orders from database...</td></tr>';

    try {
        const response = await fetch('http://localhost:5001/api/orders');
        const orders = await response.json();

        if (!response.ok || !Array.isArray(orders)) {
            throw new Error('Failed to load orders');
        }

        allOrdersCache = orders;
        updateKpiFromOrders(orders);
        updateOrderTabBadges();
        renderFilteredOrders();
    } catch (error) {
        console.error('Error loading orders:', error);
        tableBody.innerHTML = '<tr><td colspan="6" class="empty-message error-message">Error connecting to the server to fetch orders.</td></tr>';
    }
}

function isOrderActiveStatus(status) {
    const s = String(status || 'Pending').toLowerCase();
    return s === 'pending' || s === 'processing' || s === 'shipped';
}

function updateOrderTabBadges() {
    let activeCount = 0;
    let deliveredCount = 0;
    let cancelledCount = 0;
    let allNonArchivedCount = 0;
    let archivedCount = 0;

    allOrdersCache.forEach(order => {
        if (order.isArchived) {
            archivedCount += 1;
            return;
        }

        allNonArchivedCount += 1;
        const status = (order.status || 'Pending').toLowerCase();

        if (status === 'delivered') {
            deliveredCount += 1;
        } else if (status === 'cancelled') {
            cancelledCount += 1;
        } else {
            activeCount += 1;
        }
    });

    const setBadge = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.textContent = String(val);
    };

    setBadge('count-tab-active', activeCount);
    setBadge('count-tab-delivered', deliveredCount);
    setBadge('count-tab-cancelled', cancelledCount);
    setBadge('count-tab-all', allNonArchivedCount);
    setBadge('count-tab-archived', archivedCount);
}

function renderFilteredOrders() {
    const tableBody = document.getElementById('orderListBody');
    if (!tableBody) return;

    const isAdmin = isCurrentUserAdmin();
    const cleanedQuery = orderSearchQuery.toLowerCase().replace(/^#/, '');

    const filteredOrders = allOrdersCache.filter(order => {
        const archived = Boolean(order.isArchived);
        const status = (order.status || 'Pending').toLowerCase();

        if (activeOrderTab === 'archived') {
            if (!archived) return false;
        } else {
            if (archived) return false;
            if (activeOrderTab === 'active' && !isOrderActiveStatus(status)) return false;
            if (activeOrderTab === 'delivered' && status !== 'delivered') return false;
            if (activeOrderTab === 'cancelled' && status !== 'cancelled') return false;
        }

        if (cleanedQuery) {
            const idStr = String(order._id || '').toLowerCase();
            const shortId = idStr.substring(0, 8);
            const customerName = String((order.user && order.user.fullname) || order.customerName || '').toLowerCase();
            const customerEmail = String((order.user && order.user.email) || order.customerEmail || '').toLowerCase();
            const qrRef = String(order.transactionRef || '').toLowerCase();

            return (
                idStr.includes(cleanedQuery) ||
                shortId.includes(cleanedQuery) ||
                customerName.includes(cleanedQuery) ||
                customerEmail.includes(cleanedQuery) ||
                qrRef.includes(cleanedQuery)
            );
        }

        return true;
    });

    tableBody.innerHTML = '';

    if (filteredOrders.length === 0) {
        const emptyHint = orderSearchQuery
            ? `No orders match "${escapeAdminHtml(orderSearchQuery)}" in this tab.`
            : (activeOrderTab === 'active'
                ? 'No active orders (Pending, Processing, or Shipped) right now. Switch tabs above to view Delivered, Cancelled, or Archived orders.'
                : 'No orders found in this category.');
        tableBody.innerHTML = `<tr><td colspan="6" class="empty-message">${emptyHint}</td></tr>`;
        return;
    }

    filteredOrders.forEach(order => {
        const row = document.createElement('tr');

        const shortId = String(order._id).substring(0, 8).toUpperCase();
        const orderDate = order.createdAt ? new Date(order.createdAt).toLocaleDateString() : 'N/A';
        const customerName = (order.user && order.user.fullname) || order.customerName || 'Guest Customer';
        const totalPrice = Number(order.totalPrice || 0);
        const paidAmount = Number(order.actualDepositPaid || 0);
        const currentStatus = order.status || 'Pending';
        const paymentStatus = order.paymentStatus || 'Unpaid';
        const isArchived = Boolean(order.isArchived);

        const itemsList = Array.isArray(order.orderItems) ? order.orderItems : [];
        const totalUnitsCount = itemsList.reduce((sum, item) => sum + (Number(item.qty) || 1), 0);

        const canArchive = !isArchived && (currentStatus === 'Delivered' || currentStatus === 'Cancelled');
        const canAdminDelete = isAdmin && currentStatus === 'Cancelled' && paymentStatus === 'Unpaid' && paidAmount === 0;

        let statusDotClass = 'status-pending';
        switch (currentStatus.toLowerCase()) {
            case 'processing': statusDotClass = 'status-processing'; break;
            case 'shipped': statusDotClass = 'status-shipped'; break;
            case 'delivered':
            case 'completed': statusDotClass = 'status-delivered'; break;
            case 'cancelled': statusDotClass = 'status-cancelled'; break;
        }

        const actionButtonsHtml = isArchived
            ? `
                <button type="button" class="btn-order-details" title="View ordered components & shipping details">
                    <i class="fa-solid fa-eye"></i> Details
                </button>
                <button type="button" class="btn-restore-order" title="Restore order to main list">
                    <i class="fa-solid fa-rotate-left"></i> Restore
                </button>
                ${canAdminDelete ? '<button type="button" class="btn-delete-order" title="Admin Only: Permanently delete unpaid cancelled order"><i class="fa-solid fa-trash-can"></i> Delete</button>' : ''}
            `
            : `
                <button type="button" class="btn-order-details" title="View ordered components & shipping details">
                    <i class="fa-solid fa-eye"></i> Details
                </button>
                <button type="button" class="btn-action btn-update-status update-status-btn">Update</button>
                ${canArchive ? '<button type="button" class="btn-archive-order" title="Move resolved order to Archive"><i class="fa-solid fa-box-archive"></i> Archive</button>' : ''}
                ${canAdminDelete ? '<button type="button" class="btn-delete-order" title="Admin Only: Permanently delete unpaid cancelled order"><i class="fa-solid fa-trash-can"></i> Delete</button>' : ''}
            `;

        row.innerHTML = `
            <td class="order-id-cell">
                #${escapeAdminHtml(shortId)}
                <br><span class="order-items-mini-count">${totalUnitsCount} unit(s)</span>
                ${isArchived ? '<br><span class="archived-tag-pill">Archived</span>' : ''}
            </td>
            <td>
                <strong>${escapeAdminHtml(customerName)}</strong><br>
                <small class="order-date">${escapeAdminHtml(orderDate)}</small>
            </td>
            <td>
                <strong>${escapeAdminHtml(order.paymentMethod || 'COD')}</strong><br>
                <small class="order-date">${escapeAdminHtml(paymentStatus)} (Paid: $${paidAmount.toLocaleString()})</small>
                ${order.transactionRef ? `<br><span class="order-qr-ref">Ref: ${escapeAdminHtml(order.transactionRef)}</span>` : ''}
            </td>
            <td class="price-cell">$${totalPrice.toLocaleString()}</td>
            <td>
                <select class="status-dropdown" ${isArchived ? 'disabled' : ''}>
                    <option value="Pending" ${currentStatus === 'Pending' ? 'selected' : ''}>Pending</option>
                    <option value="Processing" ${currentStatus === 'Processing' ? 'selected' : ''}>Processing</option>
                    <option value="Shipped" ${currentStatus === 'Shipped' ? 'selected' : ''}>Shipped</option>
                    <option value="Delivered" ${currentStatus === 'Delivered' ? 'selected' : ''}>Delivered</option>
                    <option value="Cancelled" ${currentStatus === 'Cancelled' ? 'selected' : ''}>Cancelled</option>
                </select>
                <span class="status-dot ${statusDotClass}" title="${escapeAdminHtml(currentStatus)}"></span>
            </td>
            <td>
                <div class="order-actions-group">
                    ${actionButtonsHtml}
                </div>
            </td>
        `;

        row.querySelector('.btn-order-details').addEventListener('click', () => {
            openAdminOrderDetailModal(order);
        });

        const updateBtn = row.querySelector('.update-status-btn');
        if (updateBtn) {
            updateBtn.addEventListener('click', () => {
                const selectedVal = row.querySelector('.status-dropdown').value;
                handleOrderStatusUpdate(order._id, shortId, selectedVal);
            });
        }

        const archiveBtn = row.querySelector('.btn-archive-order');
        if (archiveBtn) {
            archiveBtn.addEventListener('click', () => {
                handleOrderArchiveToggle(order._id, shortId, true);
            });
        }

        const restoreBtn = row.querySelector('.btn-restore-order');
        if (restoreBtn) {
            restoreBtn.addEventListener('click', () => {
                handleOrderArchiveToggle(order._id, shortId, false);
            });
        }

        const deleteBtn = row.querySelector('.btn-delete-order');
        if (deleteBtn && isAdmin) {
            deleteBtn.addEventListener('click', () => {
                handleAdminOrderDelete(order._id, shortId, customerName);
            });
        }

        tableBody.appendChild(row);
    });
}

function getModalStatusPillClass(status) {
    switch (String(status || 'Pending').toLowerCase()) {
        case 'processing': return 'pill-status-processing';
        case 'shipped': return 'pill-status-shipped';
        case 'delivered': return 'pill-status-delivered';
        case 'cancelled': return 'pill-status-cancelled';
        default: return 'pill-status-pending';
    }
}

async function openAdminOrderDetailModal(order) {
    const modal = document.getElementById('adminOrderDetailModal');
    const titleEl = document.getElementById('adminOrderModalTitle');
    const statusBadgeEl = document.getElementById('adminOrderModalStatusBadge');
    const bodyEl = document.getElementById('adminOrderModalBody');

    if (!modal || !bodyEl) return;

    const shortId = String(order._id || '').substring(0, 8).toUpperCase();
    const status = order.status || 'Pending';
    const createdDateStr = order.createdAt ? new Date(order.createdAt).toLocaleString() : 'N/A';

    const customerName = (order.user && order.user.fullname) || order.customerName || 'Guest Customer';
    const customerEmail = (order.user && order.user.email) || order.customerEmail || '';
    const initialPhone = (order.user && order.user.phone) || '';
    const initialAddress = (order.user && order.user.address) || '';

    const totalPrice = Number(order.totalPrice || 0);
    const paidAmount = Number(order.actualDepositPaid || 0);
    const remainingBalance = status === 'Cancelled'
        ? 0
        : Math.max(0, Number((totalPrice - paidAmount).toFixed(2)));

    if (titleEl) titleEl.textContent = `Order Details — #${shortId}`;
    if (statusBadgeEl) {
        statusBadgeEl.textContent = order.isArchived ? `${status} (Archived)` : status;
        statusBadgeEl.className = `modal-order-status-pill ${getModalStatusPillClass(status)}`;
    }

    const items = Array.isArray(order.orderItems) ? order.orderItems : [];
    const totalUnits = items.reduce((sum, item) => sum + (Number(item.qty) || 1), 0);

    const itemsHtml = items.length > 0
        ? items.map(item => {
            const imgUrl = item.image || 'https://placehold.co/60x60/e9ecef/495057?text=Part';
            const qty = Number(item.qty) || 1;
            const unitPrice = Number(item.price) || 0;
            const lineSubtotal = Number((qty * unitPrice).toFixed(2));

            return `
                <div class="packing-item-row">
                    <div class="packing-item-left">
                        <img src="${escapeAdminHtml(imgUrl)}" alt="${escapeAdminHtml(item.name)}" class="packing-item-thumb">
                        <div>
                            <div class="packing-item-name">${escapeAdminHtml(item.name)}</div>
                            <div class="packing-item-qty">
                                <span class="packing-qty-highlight">Qty: ${qty}</span> &times; $${unitPrice.toLocaleString()} unit price
                            </div>
                        </div>
                    </div>
                    <div class="packing-item-subtotal">$${lineSubtotal.toLocaleString()}</div>
                </div>
            `;
        }).join('')
        : '<p class="empty-message">No component items recorded for this order.</p>';

    const historyList = Array.isArray(order.paymentHistory) ? order.paymentHistory : [];
    const txHistoryHtml = historyList.length > 0
        ? `<div class="tx-history-list">` + historyList.map(entry => {
            const paidDate = entry.paidAt ? new Date(entry.paidAt).toLocaleString() : 'N/A';
            const amt = Number(entry.amount) || 0;
            const amountLabel = amt < 0
                ? `-$${Math.abs(amt).toLocaleString()} (Refund)`
                : `$${amt.toLocaleString()}`;

            return `
                <div class="tx-history-item">
                    <div class="tx-history-top">
                        <span>Ref: ${escapeAdminHtml(entry.transactionRef || 'N/A')}</span>
                        <span>${amountLabel}</span>
                    </div>
                    <div class="tx-history-meta">
                        ${escapeAdminHtml(entry.method || order.paymentMethod || 'Payment')} • ${escapeAdminHtml(entry.note || 'Recorded')} • ${escapeAdminHtml(paidDate)}
                    </div>
                </div>
            `;
        }).join('') + `</div>`
        : '<p class="order-date">No upfront QR transaction recorded (Cash on Delivery).</p>';

    const cancellationBlockHtml = status === 'Cancelled'
        ? `
            <div class="modal-detail-block">
                <h4><span><i class="fa-solid fa-ban"></i> Cancellation Record</span></h4>
                <div class="modal-cancel-box">
                    <strong>Reason:</strong> ${escapeAdminHtml(order.cancelReason || 'Cancelled by customer / staff')}<br>
                    <strong>Cancelled At:</strong> ${escapeAdminHtml(order.cancelledAt ? new Date(order.cancelledAt).toLocaleString() : 'N/A')}
                </div>
            </div>
        `
        : '';

    bodyEl.innerHTML = `
        <div class="modal-detail-block">
            <h4><span><i class="fa-solid fa-user-check"></i> Customer &amp; Shipping Information</span></h4>
            <div class="customer-shipping-grid">
                <div>
                    <span class="shipping-field-label">Customer Name</span>
                    <span class="shipping-field-value">${escapeAdminHtml(customerName)}</span>
                </div>
                <div>
                    <span class="shipping-field-label">Order Placed At</span>
                    <span class="shipping-field-value">${escapeAdminHtml(createdDateStr)}</span>
                </div>
                <div>
                    <span class="shipping-field-label">Email Address</span>
                    <span class="shipping-field-value">${escapeAdminHtml(customerEmail || 'Not provided')}</span>
                </div>
                <div>
                    <span class="shipping-field-label">Phone Number</span>
                    <span class="shipping-field-value" id="modalCustomerPhone">${escapeAdminHtml(initialPhone || (customerEmail ? 'Loading...' : 'Not provided'))}</span>
                </div>
                <div class="shipping-field-full">
                    <span class="shipping-field-label">Delivery Address</span>
                    <span class="shipping-field-value" id="modalCustomerAddress">${escapeAdminHtml(initialAddress || (customerEmail ? 'Loading...' : 'Not provided'))}</span>
                </div>
            </div>
        </div>

        <div class="modal-detail-block">
            <h4>
                <span><i class="fa-solid fa-boxes-packing"></i> Purchased Components (Packing List)</span>
                <span class="modal-pack-count-badge">${items.length} part(s) • ${totalUnits} total unit(s)</span>
            </h4>
            <div class="packing-items-list">
                ${itemsHtml}
            </div>
        </div>

        <div class="modal-detail-block">
            <h4><span><i class="fa-solid fa-file-invoice-dollar"></i> Payment &amp; Balance Summary</span></h4>
            <div class="payment-breakdown-box">
                <div class="payment-breakdown-row">
                    <span>Payment Method:</span>
                    <strong>${escapeAdminHtml(order.paymentMethod || 'COD')}</strong>
                </div>
                <div class="payment-breakdown-row">
                    <span>Payment Status:</span>
                    <strong>${escapeAdminHtml(order.paymentStatus || 'Unpaid')}</strong>
                </div>
                ${order.transactionRef ? `
                <div class="payment-breakdown-row">
                    <span>Primary QR Reference:</span>
                    <strong class="order-qr-ref">${escapeAdminHtml(order.transactionRef)}</strong>
                </div>` : ''}
                <div class="payment-breakdown-row">
                    <span>Order Total (incl. 10% Tax):</span>
                    <strong>$${totalPrice.toLocaleString()}</strong>
                </div>
                <div class="payment-breakdown-row">
                    <span>Amount Paid / Deposit Collected:</span>
                    <strong>$${paidAmount.toLocaleString()}</strong>
                </div>
                <div class="payment-breakdown-row payment-collect-row">
                    <span>Remaining Balance to Collect on Delivery:</span>
                    <strong class="${remainingBalance > 0 ? 'collect-due-amount' : 'collect-settled-amount'}">
                        $${remainingBalance.toLocaleString()}
                    </strong>
                </div>
            </div>
        </div>

        <div class="modal-detail-block">
            <h4><span><i class="fa-solid fa-clock-rotate-left"></i> QR &amp; Transaction History</span></h4>
            ${txHistoryHtml}
        </div>

        ${cancellationBlockHtml}
    `;

    modal.classList.add('is-open');

    if (customerEmail && (!initialPhone || !initialAddress)) {
        try {
            const profileRes = await fetch(`http://localhost:5001/api/users/profile/${encodeURIComponent(customerEmail)}`);
            if (profileRes.ok) {
                const profileData = await profileRes.json();
                const phoneEl = document.getElementById('modalCustomerPhone');
                const addrEl = document.getElementById('modalCustomerAddress');

                if (phoneEl) phoneEl.textContent = profileData.phone || 'Not provided';
                if (addrEl) addrEl.textContent = profileData.address || 'Not provided';
            } else {
                const phoneEl = document.getElementById('modalCustomerPhone');
                const addrEl = document.getElementById('modalCustomerAddress');
                if (phoneEl && phoneEl.textContent === 'Loading...') phoneEl.textContent = 'Not provided';
                if (addrEl && addrEl.textContent === 'Loading...') addrEl.textContent = 'Not provided';
            }
        } catch (err) {
            const phoneEl = document.getElementById('modalCustomerPhone');
            const addrEl = document.getElementById('modalCustomerAddress');
            if (phoneEl && phoneEl.textContent === 'Loading...') phoneEl.textContent = 'Not provided';
            if (addrEl && addrEl.textContent === 'Loading...') addrEl.textContent = 'Not provided';
        }
    }
}

function closeAdminOrderDetailModal() {
    const modal = document.getElementById('adminOrderDetailModal');
    if (modal) modal.classList.remove('is-open');
}

async function handleOrderStatusUpdate(orderId, shortId, newStatus) {
    try {
        const response = await fetch(`http://localhost:5001/api/orders/${orderId}/status`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: newStatus })
        });
        const data = await response.json();

        if (response.ok) {
            SmartNotify.toast(`Order #${shortId} updated to "${newStatus}".`, 'success', 'Order Updated');
            fetchAndRenderOrders();
            refreshDashboardKpis();
        } else {
            SmartNotify.toast(data.message || 'Could not update status.', 'error', 'Update Failed');
        }
    } catch (error) {
        SmartNotify.toast('Cannot connect to the server.', 'error', 'Connection Error');
    }
}

async function handleOrderArchiveToggle(orderId, shortId, shouldArchive) {
    try {
        const response = await fetch(`http://localhost:5001/api/orders/${orderId}/archive`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                isArchived: shouldArchive,
                requesterRole: currentDashboardUser.role
            })
        });
        const data = await response.json();

        if (response.ok) {
            SmartNotify.toast(
                shouldArchive
                    ? `Order #${shortId} moved to Archived tab.`
                    : `Order #${shortId} restored from Archive.`,
                'info',
                shouldArchive ? 'Order Archived' : 'Order Restored'
            );
            fetchAndRenderOrders();
        } else {
            SmartNotify.toast(data.message || 'Could not update archive status.', 'error', 'Action Failed');
        }
    } catch (error) {
        SmartNotify.toast('Cannot connect to the server.', 'error', 'Connection Error');
    }
}

async function handleAdminOrderDelete(orderId, shortId, customerName) {
    if (!isCurrentUserAdmin()) {
        SmartNotify.toast('Only Administrators can delete orders.', 'error', 'Access Denied');
        return;
    }

    const confirmed = await SmartNotify.confirm({
        title: `Permanently Delete #${shortId}?`,
        message: `This unpaid cancelled order from "${customerName}" will be permanently removed from the database. This action cannot be undone.`,
        confirmText: 'Delete Permanently',
        cancelText: 'Keep Order',
        danger: true
    });

    if (!confirmed) return;

    try {
        const roleParam = encodeURIComponent(currentDashboardUser.role);
        const response = await fetch(`http://localhost:5001/api/orders/${orderId}?requesterRole=${roleParam}`, {
            method: 'DELETE',
            headers: {
                'Content-Type': 'application/json',
                'x-user-role': currentDashboardUser.role
            },
            body: JSON.stringify({ requesterRole: currentDashboardUser.role })
        });
        const data = await response.json();

        if (response.ok) {
            SmartNotify.toast(`Order #${shortId} was permanently deleted.`, 'success', 'Order Deleted');
            fetchAndRenderOrders();
        } else {
            SmartNotify.modal({
                type: 'error',
                title: 'Delete Blocked',
                message: data.message || 'Could not delete order.',
                buttonText: 'Close'
            });
        }
    } catch (error) {
        SmartNotify.toast('Cannot connect to the server.', 'error', 'Connection Error');
    }
}

// ==========================================
// 4. CUSTOMER SUPPORT CENTER (REPLY + ADMIN-ONLY DELETE)
// ==========================================
async function fetchAndRenderSupportTickets() {
    const listContainer = document.getElementById('supportTicketList');
    if (!listContainer) return;

    listContainer.innerHTML = '<p class="empty-message">Loading support tickets...</p>';

    try {
        const response = await fetch('http://localhost:5001/api/support');
        const tickets = await response.json();
        updateKpiFromTickets(tickets);

        listContainer.innerHTML = '';

        if (!response.ok || tickets.length === 0) {
            listContainer.innerHTML = '<p class="empty-message">No customer support tickets yet.</p>';
            return;
        }

        const isAdmin = isCurrentUserAdmin();

        tickets.forEach(ticket => {
            const card = document.createElement('div');
            card.className = 'ticket-admin-card';

            const dateStr = ticket.createdAt ? new Date(ticket.createdAt).toLocaleString() : 'N/A';
            const orderInfo = ticket.orderId ? ` | Order #${escapeAdminHtml(ticket.orderId)}` : '';
            const statusBadgeClass = ticket.status === 'Resolved'
                ? 'badge-instock'
                : (ticket.status === 'Replied' ? 'badge-preorder' : 'badge-outofstock');

            const deleteTicketBtnHtml = isAdmin
                ? `<button type="button" class="btn-delete-ticket" title="Admin Only: Permanently delete support ticket"><i class="fa-solid fa-trash-can"></i> Delete</button>`
                : '';

            card.innerHTML = `
                <div class="ticket-admin-top">
                    <div>
                        <span class="ticket-source-tag">${escapeAdminHtml(ticket.source)}</span>
                        <span class="ticket-subject">${escapeAdminHtml(ticket.subject)}</span>
                    </div>
                    <span class="stock-badge ${statusBadgeClass}">${escapeAdminHtml(ticket.status)}</span>
                </div>
                <div class="ticket-meta-info">
                    From: <strong>${escapeAdminHtml(ticket.customerName)}</strong> (${escapeAdminHtml(ticket.customerEmail)})${orderInfo} • ${escapeAdminHtml(dateStr)}
                </div>
                <div class="ticket-customer-msg">${escapeAdminHtml(ticket.message)}</div>
                <div class="ticket-reply-box">
                    <textarea class="ticket-reply-input" rows="2" placeholder="Write your response to the customer...">${escapeAdminHtml(ticket.adminReply || '')}</textarea>
                    <div class="ticket-reply-controls">
                        <select class="status-dropdown ticket-status-select">
                            <option value="Replied" ${ticket.status !== 'Resolved' ? 'selected' : ''}>Mark as Replied</option>
                            <option value="Resolved" ${ticket.status === 'Resolved' ? 'selected' : ''}>Mark as Resolved</option>
                        </select>
                        <div class="ticket-reply-actions">
                            <button type="button" class="btn-action btn-update-status btn-send-reply">Send Reply</button>
                            ${deleteTicketBtnHtml}
                        </div>
                    </div>
                </div>
            `;

            const replyBtn = card.querySelector('.btn-send-reply');
            replyBtn.addEventListener('click', async () => {
                const replyText = card.querySelector('.ticket-reply-input').value.trim();
                const newStatus = card.querySelector('.ticket-status-select').value;

                if (!replyText) {
                    SmartNotify.toast('Please write a response message before sending.', 'warning', 'Empty Reply');
                    return;
                }

                replyBtn.disabled = true;
                replyBtn.textContent = 'Sending...';

                try {
                    const res = await fetch(`http://localhost:5001/api/support/${ticket._id}/reply`, {
                        method: 'PUT',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            adminReply: replyText,
                            status: newStatus,
                            repliedBy: currentDashboardUser.fullname || 'Support Team'
                        })
                    });
                    const data = await res.json();
                    if (res.ok) {
                        SmartNotify.toast(data.message || 'Reply sent successfully!', 'success', 'Support Reply Sent');
                        fetchAndRenderSupportTickets();
                    } else {
                        SmartNotify.toast(data.message || 'Could not send reply.', 'error', 'Reply Error');
                    }
                } catch (err) {
                    SmartNotify.toast('Server error while sending reply.', 'error', 'Connection Error');
                } finally {
                    replyBtn.disabled = false;
                    replyBtn.textContent = 'Send Reply';
                }
            });

            const deleteTicketBtn = card.querySelector('.btn-delete-ticket');
            if (deleteTicketBtn && isAdmin) {
                deleteTicketBtn.addEventListener('click', () => {
                    handleAdminTicketDelete(ticket._id, ticket.subject, ticket.customerName);
                });
            }

            listContainer.appendChild(card);
        });
    } catch (error) {
        listContainer.innerHTML = '<p class="empty-message error-message">Error connecting to server to load support tickets.</p>';
    }
}

async function handleAdminTicketDelete(ticketId, subject, customerName) {
    if (!isCurrentUserAdmin()) {
        SmartNotify.toast('Only Administrators can delete support tickets.', 'error', 'Access Denied');
        return;
    }

    const confirmed = await SmartNotify.confirm({
        title: 'Delete Support Ticket?',
        message: `Are you sure you want to permanently delete "${subject}" from "${customerName}"? This action cannot be undone.`,
        confirmText: 'Delete Ticket',
        cancelText: 'Cancel',
        danger: true
    });

    if (!confirmed) return;

    try {
        const roleParam = encodeURIComponent(currentDashboardUser.role);
        const response = await fetch(`http://localhost:5001/api/support/${ticketId}?requesterRole=${roleParam}`, {
            method: 'DELETE',
            headers: {
                'Content-Type': 'application/json',
                'x-user-role': currentDashboardUser.role
            },
            body: JSON.stringify({ requesterRole: currentDashboardUser.role })
        });
        const data = await response.json();

        if (response.ok) {
            SmartNotify.toast(data.message || 'Support ticket deleted.', 'success', 'Ticket Removed');
            fetchAndRenderSupportTickets();
        } else {
            SmartNotify.modal({
                type: 'error',
                title: 'Delete Blocked',
                message: data.message || 'Could not delete support ticket.',
                buttonText: 'Close'
            });
        }
    } catch (error) {
        SmartNotify.toast('Cannot connect to the server.', 'error', 'Connection Error');
    }
}

// ==========================================
// 5. USER & ROLE MANAGEMENT (ROLE UPDATE + ADMIN-ONLY DELETE)
// ==========================================
async function fetchAndRenderUsers() {
    const tableBody = document.getElementById('userListBody');
    if (!tableBody) return;

    tableBody.innerHTML = '<tr><td colspan="5" class="empty-message">Loading user accounts...</td></tr>';

    try {
        const response = await fetch('http://localhost:5001/api/users');
        const users = await response.json();

        tableBody.innerHTML = '';

        if (!response.ok || users.length === 0) {
            tableBody.innerHTML = '<tr><td colspan="5" class="empty-message">No user accounts found.</td></tr>';
            return;
        }

        const currentUserId = currentDashboardUser._id || currentDashboardUser.id;
        const currentUserEmail = String(currentDashboardUser.email || '').toLowerCase().trim();
        const isAdmin = isCurrentUserAdmin();

        users.forEach(user => {
            const row = document.createElement('tr');
            const normalizedRole = user.role === 'user' ? 'customer' : (user.role || 'customer');
            const roleClass = normalizedRole === 'admin'
                ? 'role-admin'
                : (normalizedRole === 'staff' ? 'role-staff' : 'role-customer');

            const isSelf =
                (currentUserId && String(currentUserId) === String(user._id)) ||
                (currentUserEmail && currentUserEmail === String(user.email || '').toLowerCase().trim());
            const isTargetAdmin = normalizedRole === 'admin';
            const displayUserName = user.fullname || user.username || 'User';

            let deleteUserBtnHtml = '';
            if (isAdmin && !isSelf) {
                deleteUserBtnHtml = isTargetAdmin
                    ? `<button type="button" class="btn-delete-user" disabled title="Change role to Staff or Customer first before deleting"><i class="fa-solid fa-trash-can"></i> Delete</button>`
                    : `<button type="button" class="btn-delete-user" title="Admin Only: Permanently delete user account"><i class="fa-solid fa-trash-can"></i> Delete</button>`;
            }

            row.innerHTML = `
                <td class="product-name-cell">${escapeAdminHtml(displayUserName)}</td>
                <td>${escapeAdminHtml(user.email)}</td>
                <td><span class="role-pill ${roleClass}">${escapeAdminHtml(normalizedRole)}</span></td>
                <td>
                    <select class="status-dropdown role-select" ${isSelf ? 'disabled' : ''}>
                        <option value="customer" ${normalizedRole === 'customer' ? 'selected' : ''}>Customer</option>
                        <option value="staff" ${normalizedRole === 'staff' ? 'selected' : ''}>Staff</option>
                        <option value="admin" ${normalizedRole === 'admin' ? 'selected' : ''}>Admin</option>
                    </select>
                </td>
                <td>
                    <div class="user-actions-group">
                        <button type="button" class="btn-action btn-update-status btn-save-role" ${isSelf ? 'disabled' : ''}>
                            ${isSelf ? 'Current Admin' : 'Save Role'}
                        </button>
                        ${deleteUserBtnHtml}
                    </div>
                </td>
            `;

            const saveBtn = row.querySelector('.btn-save-role');
            if (!isSelf) {
                saveBtn.addEventListener('click', async () => {
                    const selectedRole = row.querySelector('.role-select').value;

                    try {
                        const res = await fetch(`http://localhost:5001/api/users/${user._id}/role`, {
                            method: 'PUT',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                                role: selectedRole,
                                requesterRole: currentDashboardUser.role
                            })
                        });
                        const data = await res.json();

                        if (res.ok) {
                            SmartNotify.toast(`Updated ${displayUserName} to "${selectedRole.toUpperCase()}".`, 'success', 'Role Saved');
                            fetchAndRenderUsers();
                        } else {
                            SmartNotify.toast(data.message || 'Could not update role.', 'error', 'Role Error');
                        }
                    } catch (err) {
                        SmartNotify.toast('Cannot connect to server.', 'error', 'Connection Error');
                    }
                });
            }

            const deleteUserBtn = row.querySelector('.btn-delete-user');
            if (deleteUserBtn && isAdmin && !isSelf && !isTargetAdmin) {
                deleteUserBtn.addEventListener('click', () => {
                    handleAdminUserDelete(user._id, displayUserName, user.email);
                });
            }

            tableBody.appendChild(row);
        });
    } catch (error) {
        tableBody.innerHTML = '<tr><td colspan="5" class="empty-message error-message">Error loading user accounts.</td></tr>';
    }
}

async function handleAdminUserDelete(userId, userName, userEmail) {
    if (!isCurrentUserAdmin()) {
        SmartNotify.toast('Only Administrators can delete user accounts.', 'error', 'Access Denied');
        return;
    }

    const confirmed = await SmartNotify.confirm({
        title: 'Delete User Account?',
        message: `Permanently delete account "${userName}" (${userEmail})? Existing order history and store revenue records will remain intact.`,
        confirmText: 'Delete Account',
        cancelText: 'Cancel',
        danger: true
    });

    if (!confirmed) return;

    try {
        const roleParam = encodeURIComponent(currentDashboardUser.role);
        const requesterId = encodeURIComponent(currentDashboardUser._id || currentDashboardUser.id || '');
        const response = await fetch(`http://localhost:5001/api/users/${userId}?requesterRole=${roleParam}&requesterId=${requesterId}`, {
            method: 'DELETE',
            headers: {
                'Content-Type': 'application/json',
                'x-user-role': currentDashboardUser.role
            },
            body: JSON.stringify({
                requesterRole: currentDashboardUser.role,
                requesterId: currentDashboardUser._id || currentDashboardUser.id || ''
            })
        });
        const data = await response.json();

        if (response.ok) {
            SmartNotify.toast(data.message || 'User account deleted.', 'success', 'Account Removed');
            fetchAndRenderUsers();
        } else {
            SmartNotify.modal({
                type: 'error',
                title: 'Delete Blocked',
                message: data.message || 'Could not delete user account.',
                buttonText: 'Close'
            });
        }
    } catch (error) {
        SmartNotify.toast('Cannot connect to server.', 'error', 'Connection Error');
    }
}

function convertBase64(file) {
    return new Promise((resolve, reject) => {
        const fileReader = new FileReader();
        fileReader.readAsDataURL(file);
        fileReader.onload = () => resolve(fileReader.result);
        fileReader.onerror = (error) => reject(error);
    });
}