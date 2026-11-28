const selectedBuild = {
    CPU: null,
    Mainboard: null,
    RAM: null,
    VGA: null,
    PSU: null
};

const SLOT_PLACEHOLDERS = {
    CPU: 'Select a processor...',
    Mainboard: 'Select a motherboard...',
    RAM: 'Select memory...',
    VGA: 'Select a graphics card...',
    PSU: 'Select a power supply...'
};

let allCatalogProducts = [];
let currentModalCategory = null;

document.addEventListener('DOMContentLoaded', () => {
    checkAuthState();
    updateCartBadge();
    bindBuilderEvents();
    preloadCatalogProducts();
    updateSummaryAndCompatibility();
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
                buttonText: 'Continue'
            });
            window.location.reload();
        });
    }
}

function updateCartBadge() {
    const badge = document.getElementById('floating-cart-badge');
    if (!badge) return;

    const cart = JSON.parse(localStorage.getItem('smartpc_cart')) || [];
    let totalItems = 0;

    cart.forEach(item => {
        totalItems += parseInt(item.quantity, 10) || 1;
    });

    badge.textContent = totalItems;
    badge.style.display = totalItems > 0 ? 'flex' : 'none';
}

function bindBuilderEvents() {
    document.querySelectorAll('.btn-choose').forEach(btn => {
        btn.addEventListener('click', () => {
            const category = btn.getAttribute('data-category');
            openComponentModal(category);
        });
    });

    document.querySelectorAll('.btn-remove-slot').forEach(btn => {
        btn.addEventListener('click', () => {
            const category = btn.getAttribute('data-category');
            removeComponent(category);
        });
    });

    const closeModalBtn = document.getElementById('closeModalBtn');
    const modal = document.getElementById('component-modal');
    const compatToggle = document.getElementById('compatibleOnlyToggle');
    const searchInput = document.getElementById('modal-search-input');

    if (closeModalBtn) closeModalBtn.addEventListener('click', closeModal);

    if (modal) {
        modal.addEventListener('click', (event) => {
            if (event.target === modal) closeModal();
        });
    }

    if (compatToggle) {
        compatToggle.addEventListener('change', () => {
            if (currentModalCategory) renderModalProductList(currentModalCategory);
        });
    }

    if (searchInput) {
        searchInput.addEventListener('input', () => {
            if (currentModalCategory) renderModalProductList(currentModalCategory);
        });
    }

    const addBuildBtn = document.getElementById('addBuildToCartBtn');
    const clearBuildBtn = document.getElementById('clearBuildBtn');

    if (addBuildBtn) addBuildBtn.addEventListener('click', addBuildToCart);
    if (clearBuildBtn) clearBuildBtn.addEventListener('click', resetBuild);
}

async function preloadCatalogProducts() {
    try {
        const response = await fetch('http://localhost:5001/api/products');
        if (!response.ok) throw new Error(`HTTP error! Status: ${response.status}`);
        allCatalogProducts = await response.json();
    } catch (error) {
        console.error('Failed to preload catalog products:', error);
    }
}

function matchesBuilderCategory(productCategory, slotCategory) {
    if (!productCategory) return false;
    const cat = productCategory.toLowerCase().trim();

    switch (slotCategory) {
        case 'CPU':
            return cat.includes('cpu') || cat.includes('processor');
        case 'Mainboard':
            return cat.includes('mainboard') || cat.includes('motherboard');
        case 'RAM':
            return cat === 'ram' || cat.includes('memory');
        case 'VGA':
            return cat.includes('vga') || cat.includes('gpu') || cat.includes('graphics');
        case 'PSU':
            return cat.includes('power supply') || cat.includes('psu');
        default:
            return cat.includes(slotCategory.toLowerCase());
    }
}

function calculateEstimatedWattage() {
    let draw = 0;
    let hasNonPsuPart = false;

    ['CPU', 'Mainboard', 'RAM', 'VGA'].forEach(slot => {
        const part = selectedBuild[slot];
        if (part) {
            hasNonPsuPart = true;
            draw += Number(part.wattage) || 0;
        }
    });

    if (hasNonPsuPart && draw > 0) {
        draw += 50;
    }

    const recommendedPsu = draw > 0 ? Math.ceil((draw * 1.25) / 50) * 50 : 0;
    return { estimatedDraw: draw, recommendedPsu };
}

function evaluateCandidateCompatibility(slotCategory, product) {
    const reasons = [];
    let status = 'ok';

    const prodSocket = (product.socket || '').trim().toUpperCase();
    const prodRamType = (product.ramType || '').trim().toUpperCase();
    const prodWattage = Number(product.wattage) || 0;

    if (slotCategory === 'CPU' && selectedBuild.Mainboard) {
        const mbSocket = (selectedBuild.Mainboard.socket || '').trim().toUpperCase();
        if (mbSocket && prodSocket) {
            if (mbSocket !== prodSocket) {
                status = 'bad';
                reasons.push(`Socket mismatch: Mainboard requires ${mbSocket}, CPU is ${prodSocket}`);
            } else {
                reasons.push(`Matches Mainboard socket (${prodSocket})`);
            }
        }
    }

    if (slotCategory === 'Mainboard') {
        if (selectedBuild.CPU) {
            const cpuSocket = (selectedBuild.CPU.socket || '').trim().toUpperCase();
            if (cpuSocket && prodSocket) {
                if (cpuSocket !== prodSocket) {
                    status = 'bad';
                    reasons.push(`Socket mismatch: CPU requires ${cpuSocket}, Mainboard is ${prodSocket}`);
                } else {
                    reasons.push(`Matches CPU socket (${prodSocket})`);
                }
            }
        }

        if (selectedBuild.RAM) {
            const ramType = (selectedBuild.RAM.ramType || '').trim().toUpperCase();
            if (ramType && prodRamType) {
                if (ramType !== prodRamType) {
                    status = 'bad';
                    reasons.push(`RAM mismatch: Selected RAM is ${ramType}, Mainboard supports ${prodRamType}`);
                } else {
                    reasons.push(`Supports selected ${prodRamType} RAM`);
                }
            }
        }
    }

    if (slotCategory === 'RAM' && selectedBuild.Mainboard) {
        const mbRamType = (selectedBuild.Mainboard.ramType || '').trim().toUpperCase();
        if (mbRamType && prodRamType) {
            if (mbRamType !== prodRamType) {
                status = 'bad';
                reasons.push(`Memory mismatch: Mainboard supports ${mbRamType}, RAM is ${prodRamType}`);
            } else {
                reasons.push(`Matches Mainboard (${prodRamType})`);
            }
        }
    }

    if (slotCategory === 'PSU') {
        const { estimatedDraw, recommendedPsu } = calculateEstimatedWattage();
        if (estimatedDraw > 0 && prodWattage > 0) {
            if (prodWattage < estimatedDraw) {
                status = 'bad';
                reasons.push(`Insufficient power: ${prodWattage}W PSU is below ${estimatedDraw}W system draw`);
            } else if (prodWattage < recommendedPsu) {
                status = 'warn';
                reasons.push(`Tight power margin: ${recommendedPsu}W+ recommended`);
            } else {
                reasons.push(`Sufficient power (${prodWattage}W >= ${recommendedPsu}W recommended)`);
            }
        }
    }

    return { status, reasons };
}

function evaluateFullBuildCompatibility() {
    const errors = [];
    const warnings = [];
    const checks = [];

    const cpu = selectedBuild.CPU;
    const mb = selectedBuild.Mainboard;
    const ram = selectedBuild.RAM;
    const psu = selectedBuild.PSU;

    if (cpu && mb) {
        const cpuSocket = (cpu.socket || '').trim().toUpperCase();
        const mbSocket = (mb.socket || '').trim().toUpperCase();

        if (cpuSocket && mbSocket) {
            if (cpuSocket === mbSocket) {
                checks.push(`CPU & Mainboard sockets match (${cpuSocket}).`);
            } else {
                errors.push(`Socket mismatch: CPU (${cpuSocket}) is incompatible with Mainboard (${mbSocket}).`);
            }
        } else {
            warnings.push('Socket info missing on CPU or Mainboard — verify manually.');
        }
    }

    if (mb && ram) {
        const mbRam = (mb.ramType || '').trim().toUpperCase();
        const ramType = (ram.ramType || '').trim().toUpperCase();

        if (mbRam && ramType) {
            if (mbRam === ramType) {
                checks.push(`Mainboard & RAM memory standard match (${ramType}).`);
            } else {
                errors.push(`RAM mismatch: Mainboard supports ${mbRam}, but selected RAM is ${ramType}.`);
            }
        } else {
            warnings.push('RAM generation info missing on Mainboard or RAM — verify manually.');
        }
    }

    const { estimatedDraw, recommendedPsu } = calculateEstimatedWattage();
    if (psu && estimatedDraw > 0) {
        const psuWatts = Number(psu.wattage) || 0;
        if (psuWatts > 0) {
            if (psuWatts < estimatedDraw) {
                errors.push(`Power Supply (${psuWatts}W) is too weak for estimated draw (${estimatedDraw}W).`);
            } else if (psuWatts < recommendedPsu) {
                warnings.push(`Power Supply (${psuWatts}W) is close to load limit. Recommended: ${recommendedPsu}W+.`);
            } else {
                checks.push(`Power Supply (${psuWatts}W) provides safe headroom for ${estimatedDraw}W load.`);
            }
        }
    }

    return { errors, warnings, checks, estimatedDraw, recommendedPsu };
}

async function openComponentModal(category) {
    currentModalCategory = category;

    const modal = document.getElementById('component-modal');
    const modalTitle = document.getElementById('modal-title');
    const modalHint = document.getElementById('modal-compat-hint');
    const searchInput = document.getElementById('modal-search-input');
    const productListContainer = document.getElementById('modal-product-list');

    const displayCategory = category === 'PSU' ? 'Power Supply' : (category === 'VGA' ? 'VGA (GPU)' : category);
    modalTitle.textContent = `Select ${displayCategory}`;
    modalHint.textContent = getModalCompatibilityHint(category);
    if (searchInput) searchInput.value = '';

    modal.classList.add('is-open');

    if (allCatalogProducts.length === 0) {
        productListContainer.innerHTML = '<p class="modal-empty-msg">Loading products from database...</p>';
        await preloadCatalogProducts();
    }

    renderModalProductList(category);
}

function getModalCompatibilityHint(category) {
    const hints = [];

    if (category === 'CPU' && selectedBuild.Mainboard && selectedBuild.Mainboard.socket) {
        hints.push(`Matching Mainboard Socket: ${selectedBuild.Mainboard.socket.toUpperCase()}`);
    }
    if (category === 'Mainboard') {
        if (selectedBuild.CPU && selectedBuild.CPU.socket) {
            hints.push(`CPU Socket: ${selectedBuild.CPU.socket.toUpperCase()}`);
        }
        if (selectedBuild.RAM && selectedBuild.RAM.ramType) {
            hints.push(`RAM Type: ${selectedBuild.RAM.ramType.toUpperCase()}`);
        }
    }
    if (category === 'RAM' && selectedBuild.Mainboard && selectedBuild.Mainboard.ramType) {
        hints.push(`Matching Mainboard RAM Type: ${selectedBuild.Mainboard.ramType.toUpperCase()}`);
    }
    if (category === 'PSU') {
        const { recommendedPsu } = calculateEstimatedWattage();
        if (recommendedPsu > 0) {
            hints.push(`Recommended PSU Capacity: ${recommendedPsu}W or higher`);
        }
    }

    return hints.length > 0 ? `Compatibility Reference — ${hints.join(' | ')}` : 'Browse available hardware for this slot';
}

function renderModalProductList(category) {
    const productListContainer = document.getElementById('modal-product-list');
    const compatOnly = document.getElementById('compatibleOnlyToggle')?.checked;
    const searchQuery = (document.getElementById('modal-search-input')?.value || '').toLowerCase().trim();

    let matchingProducts = allCatalogProducts.filter(product =>
        matchesBuilderCategory(product.category, category)
    );

    if (searchQuery) {
        matchingProducts = matchingProducts.filter(product => {
            const nameMatch = (product.name || '').toLowerCase().includes(searchQuery);
            const brandMatch = (product.brand || '').toLowerCase().includes(searchQuery);
            return nameMatch || brandMatch;
        });
    }

    const evaluatedList = matchingProducts.map(product => ({
        product,
        compat: evaluateCandidateCompatibility(category, product)
    }));

    const finalList = compatOnly
        ? evaluatedList.filter(entry => entry.compat.status !== 'bad')
        : evaluatedList;

    productListContainer.innerHTML = '';

    if (finalList.length === 0) {
        const emptyText = compatOnly && evaluatedList.length > 0
            ? 'No compatible products match your current build. Uncheck "Show compatible parts only" to view all items.'
            : 'No products found in this category.';
        productListContainer.innerHTML = `<p class="modal-empty-msg">${emptyText}</p>`;
        return;
    }

    finalList.forEach(({ product, compat }) => {
        const imageUrl = product.image ? product.image : 'https://placehold.co/120x120/e9ecef/495057?text=No+Img';
        const priceNum = Number(product.price) || 0;
        const brandName = product.brand || 'Other';
        const stockQty = product.stock !== undefined ? Number(product.stock) : 10;
        const availability = product.availability || 'In Stock';
        const leadTime = product.leadTime || '1-2 business days';
        const isOutOfStock = availability !== 'Pre-order' && stockQty <= 0;

        const specParts = [];
        if (product.socket) specParts.push(product.socket.toUpperCase());
        if (product.ramType) specParts.push(product.ramType.toUpperCase());
        if (Number(product.wattage) > 0) specParts.push(`${product.wattage}W`);

        let stockClass = 'modal-stock-in';
        let stockLabel = `In Stock (${stockQty}) • ${leadTime}`;
        if (availability === 'Pre-order') {
            stockClass = 'modal-stock-preorder';
            stockLabel = `Pre-order • ${leadTime}`;
        } else if (isOutOfStock) {
            stockClass = 'modal-stock-out';
            stockLabel = 'Out of Stock';
        }

        let compatBadgeHTML = '';
        if (compat.reasons.length > 0) {
            const pillClass = compat.status === 'bad'
                ? 'compat-pill compat-pill-bad'
                : (compat.status === 'warn' ? 'compat-pill compat-pill-warn' : 'compat-pill compat-pill-ok');
            const prefix = compat.status === 'bad' ? 'Incompatible: ' : (compat.status === 'warn' ? 'Note: ' : 'Compatible: ');
            compatBadgeHTML = `<span class="${pillClass}">${prefix}${compat.reasons.join(' | ')}</span>`;
        }

        const item = document.createElement('div');
        item.className = `modal-product-item${compat.status === 'bad' ? ' item-incompatible' : ''}`;

        item.innerHTML = `
            <img src="${imageUrl}" alt="${product.name}" class="modal-product-thumb">
            <div class="modal-product-info">
                <div class="modal-product-title-row">
                    <span class="modal-product-brand">${brandName}</span>
                    <span class="modal-product-name">${product.name}</span>
                </div>
                <div class="modal-product-meta">
                    ${specParts.length > 0 ? `<span class="modal-spec-pill">${specParts.join(' • ')}</span>` : ''}
                    <span class="${stockClass}">${stockLabel}</span>
                </div>
                ${compatBadgeHTML}
                <div class="modal-product-price">$${priceNum.toLocaleString()}</div>
            </div>
            <div class="modal-product-action">
                <button type="button" class="btn-select-part" ${isOutOfStock ? 'disabled' : ''}>
                    ${isOutOfStock ? 'Sold Out' : 'Select'}
                </button>
            </div>
        `;

        const selectBtn = item.querySelector('.btn-select-part');
        if (!isOutOfStock) {
            selectBtn.addEventListener('click', () => {
                selectComponent(category, product);
            });
        }

        productListContainer.appendChild(item);
    });
}

function selectComponent(category, product) {
    selectedBuild[category] = product;
    renderSelectedSlot(category);
    updateSummaryAndCompatibility();
    closeModal();
    SmartNotify.toast(`Selected "${product.name}" for ${category}.`, 'success', 'Part Selected');
}

function removeComponent(category) {
    selectedBuild[category] = null;
    renderSelectedSlot(category);
    updateSummaryAndCompatibility();
}

function renderSelectedSlot(category) {
    const slotContainer = document.getElementById(`selected-${category.toLowerCase()}`);
    const row = document.querySelector(`.builder-row[data-slot="${category}"]`);
    const chooseBtn = row?.querySelector('.btn-choose');
    const removeBtn = row?.querySelector('.btn-remove-slot');
    const product = selectedBuild[category];

    if (!slotContainer) return;

    if (!product) {
        slotContainer.innerHTML = `<span class="placeholder-text">${SLOT_PLACEHOLDERS[category]}</span>`;
        if (chooseBtn) {
            chooseBtn.textContent = 'Select';
            chooseBtn.classList.remove('btn-change');
        }
        if (removeBtn) removeBtn.classList.add('is-hidden');
        return;
    }

    const imageUrl = product.image ? product.image : 'https://placehold.co/80x80/e9ecef/495057?text=No+Img';
    const priceNum = Number(product.price) || 0;
    const specParts = [];
    if (product.brand) specParts.push(product.brand);
    if (product.socket) specParts.push(product.socket.toUpperCase());
    if (product.ramType) specParts.push(product.ramType.toUpperCase());
    if (Number(product.wattage) > 0) specParts.push(`${product.wattage}W`);

    slotContainer.innerHTML = `
        <div class="selected-part-card">
            <img src="${imageUrl}" alt="${product.name}" class="selected-part-thumb">
            <div class="selected-part-details">
                <div class="selected-part-name" title="${product.name}">${product.name}</div>
                <div class="selected-part-meta">
                    <span class="selected-part-price">$${priceNum.toLocaleString()}</span>
                    ${specParts.length > 0 ? `<span class="selected-part-spec">${specParts.join(' • ')}</span>` : ''}
                </div>
            </div>
        </div>
    `;

    if (chooseBtn) {
        chooseBtn.textContent = 'Change';
        chooseBtn.classList.add('btn-change');
    }
    if (removeBtn) removeBtn.classList.remove('is-hidden');
}

function updateSummaryAndCompatibility() {
    let total = 0;
    let selectedCount = 0;

    Object.values(selectedBuild).forEach(part => {
        if (part) {
            total += Number(part.price) || 0;
            selectedCount += 1;
        }
    });

    const totalPriceEl = document.getElementById('total-price');
    if (totalPriceEl) totalPriceEl.textContent = total.toLocaleString();

    const { errors, warnings, checks, estimatedDraw, recommendedPsu } = evaluateFullBuildCompatibility();

    const estWattEl = document.getElementById('estimated-wattage');
    const recPsuEl = document.getElementById('recommended-psu');
    if (estWattEl) estWattEl.textContent = `${estimatedDraw}W`;
    if (recPsuEl) recPsuEl.textContent = `${recommendedPsu}W`;

    const compatBox = document.getElementById('compatibility-box');
    const compatTitle = document.getElementById('compatibility-title');
    const compatList = document.getElementById('compatibility-list');

    if (!compatBox || !compatTitle || !compatList) return;

    compatBox.className = 'compat-status-box';

    if (selectedCount === 0) {
        compatBox.classList.add('compat-neutral');
        compatTitle.innerHTML = '<i class="fa-solid fa-shield-halved"></i> Compatibility Check';
        compatList.innerHTML = '<li>Select components to begin compatibility verification.</li>';
        return;
    }

    if (errors.length > 0) {
        compatBox.classList.add('compat-error');
        compatTitle.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i> Compatibility Issues Found';
        compatList.innerHTML = [...errors, ...warnings].map(msg => `<li>${msg}</li>`).join('');
    } else if (warnings.length > 0) {
        compatBox.classList.add('compat-warn');
        compatTitle.innerHTML = '<i class="fa-solid fa-circle-exclamation"></i> Compatibility Notes';
        compatList.innerHTML = [...warnings, ...checks].map(msg => `<li>${msg}</li>`).join('');
    } else {
        compatBox.classList.add('compat-ok');
        compatTitle.innerHTML = '<i class="fa-solid fa-circle-check"></i> All Selected Parts Compatible';
        const items = checks.length > 0
            ? checks
            : ['No compatibility conflicts detected so far.'];
        compatList.innerHTML = items.map(msg => `<li>${msg}</li>`).join('');
    }
}

function closeModal() {
    const modal = document.getElementById('component-modal');
    if (modal) modal.classList.remove('is-open');
    currentModalCategory = null;
}

async function resetBuild() {
    const hasAny = Object.values(selectedBuild).some(part => part !== null);
    if (!hasAny) {
        SmartNotify.toast('Your build configuration is already empty.', 'info', 'Nothing to Reset');
        return;
    }

    const confirmed = await SmartNotify.confirm({
        title: 'Reset Custom Build?',
        message: 'Are you sure you want to clear all selected components from your build?',
        confirmText: 'Reset Build',
        cancelText: 'Keep Parts',
        danger: true
    });

    if (!confirmed) return;

    Object.keys(selectedBuild).forEach(slot => {
        selectedBuild[slot] = null;
        renderSelectedSlot(slot);
    });
    updateSummaryAndCompatibility();
    SmartNotify.toast('All selected components have been cleared.', 'info', 'Build Reset');
}

async function addBuildToCart() {
    const pickedParts = Object.values(selectedBuild).filter(part => part !== null);

    if (pickedParts.length === 0) {
        SmartNotify.modal({
            type: 'warning',
            title: 'Build Is Empty',
            message: 'Please select at least one hardware component before adding to your cart.',
            buttonText: 'Select Parts'
        });
        return;
    }

    const { errors } = evaluateFullBuildCompatibility();
    if (errors.length > 0) {
        const proceed = await SmartNotify.confirm({
            title: 'Compatibility Warning',
            message: `Issues detected:\n• ${errors.join('\n• ')}\n\nDo you still want to add these components to your cart?`,
            confirmText: 'Add Anyway',
            cancelText: 'Review Build',
            danger: true
        });
        if (!proceed) return;
    }

    const cart = JSON.parse(localStorage.getItem('smartpc_cart')) || [];

    pickedParts.forEach(part => {
        const existingItem = cart.find(item => item.id === part._id);
        const imageUrl = part.image || 'https://placehold.co/400x300/e9ecef/495057?text=No+Image';

        if (existingItem) {
            existingItem.quantity += 1;
        } else {
            cart.push({
                id: part._id,
                name: part.name,
                price: Number(part.price) || 0,
                image: imageUrl,
                quantity: 1
            });
        }
    });

    localStorage.setItem('smartpc_cart', JSON.stringify(cart));
    updateCartBadge();

    const goToCart = await SmartNotify.confirm({
        title: 'Build Added to Cart!',
        message: `Added ${pickedParts.length} component(s) to your shopping cart. Would you like to view your cart now?`,
        confirmText: 'View Cart',
        cancelText: 'Keep Building'
    });

    if (goToCart) {
        window.location.href = 'cart.html';
    }
}