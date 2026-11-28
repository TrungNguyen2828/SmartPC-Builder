let categoryBaseProducts = [];
let activeCategory = 'All';
let activeBrand = 'All';
let activeSearch = '';

document.addEventListener('DOMContentLoaded', () => {
    checkAuthState();
    loadCategoryOrBrandProducts();
    updateCartBadge();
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

async function loadCategoryOrBrandProducts() {
    const params = new URLSearchParams(window.location.search);
    activeCategory = params.get('type') || 'All';
    activeBrand = params.get('brand') || 'All';
    activeSearch = (params.get('search') || '').trim();

    const categoryLinks = document.querySelectorAll('.category-link');
    categoryLinks.forEach(link => {
        if (!params.get('brand') && !activeSearch && link.dataset.category === activeCategory) {
            link.classList.add('active-category');
        } else {
            link.classList.remove('active-category');
        }
    });

    const productListContainer = document.getElementById('product-list');
    if (!productListContainer) return;

    productListContainer.innerHTML = '<p class="status-message">Loading products...</p>';

    try {
        const response = await fetch('http://localhost:5001/api/products');
        if (!response.ok) throw new Error(`HTTP error! Status: ${response.status}`);

        const allProducts = await response.json();

        let filtered = activeCategory === 'All'
            ? allProducts
            : allProducts.filter(product => matchesCategory(product.category, activeCategory));

        if (activeSearch) {
            const lowerKeyword = activeSearch.toLowerCase();
            filtered = filtered.filter(product => {
                const haystack = [
                    product.name,
                    product.brand,
                    product.category,
                    product.socket,
                    product.ramType,
                    product.description
                ].join(' ').toLowerCase();
                return haystack.includes(lowerKeyword);
            });
        }

        categoryBaseProducts = filtered;

        updateSearchBanner(categoryBaseProducts.length);
        updatePageHeading();
        renderBrandFilterBar(categoryBaseProducts);
        applyBrandFilter(activeBrand);
    } catch (error) {
        console.error('Error fetching products:', error);
        productListContainer.innerHTML = '<p class="status-error">Server is not responding. Please make sure the backend is running.</p>';
    }
}

function updateSearchBanner(matchCount) {
    const banner = document.getElementById('searchActiveBanner');
    const bannerText = document.getElementById('searchBannerText');
    if (!banner || !bannerText) return;

    if (activeSearch) {
        bannerText.textContent = `Showing ${matchCount} result(s) matching keyword "${activeSearch}"`;
        banner.classList.remove('is-hidden');
        banner.classList.add('is-visible');
    } else {
        banner.classList.add('is-hidden');
        banner.classList.remove('is-visible');
    }
}

function matchesCategory(productCategory, targetCategory) {
    if (!productCategory) return false;
    const prodCat = productCategory.toLowerCase().trim();
    const target = targetCategory.toLowerCase().trim();

    if (target === 'vga') {
        return prodCat.includes('vga') || prodCat.includes('gpu');
    }
    if (target === 'power supply') {
        return prodCat.includes('power supply') || prodCat.includes('psu');
    }
    return prodCat.includes(target);
}

function updatePageHeading() {
    const titleEl = document.getElementById('category-title');
    const subtitleEl = document.getElementById('category-subtitle');
    const categoryLabel = activeCategory === 'VGA' ? 'VGA (GPU)' : activeCategory;

    if (activeSearch) {
        document.title = `SmartPC Builder - Search: ${activeSearch}`;
        if (titleEl) titleEl.textContent = `Search Results for "${activeSearch}"`;
        if (subtitleEl) subtitleEl.textContent = activeBrand !== 'All'
            ? `Filtered by brand: ${activeBrand}`
            : 'Click any product card to view full specifications, consultation, and reviews';
    } else if (activeBrand !== 'All' && activeCategory === 'All') {
        document.title = `SmartPC Builder - ${activeBrand} Products`;
        if (titleEl) titleEl.textContent = `${activeBrand} Official Products`;
        if (subtitleEl) subtitleEl.textContent = `All hardware components manufactured by ${activeBrand}`;
    } else if (activeBrand !== 'All') {
        document.title = `SmartPC Builder - ${activeBrand} ${categoryLabel}`;
        if (titleEl) titleEl.textContent = `${activeBrand} - ${categoryLabel}`;
        if (subtitleEl) subtitleEl.textContent = `Showing ${categoryLabel} components from ${activeBrand}`;
    } else if (activeCategory === 'All') {
        document.title = 'SmartPC Builder - All Categories';
        if (titleEl) titleEl.textContent = 'All Components';
        if (subtitleEl) subtitleEl.textContent = 'Browse our complete catalog of PC hardware';
    } else {
        document.title = `SmartPC Builder - ${categoryLabel}`;
        if (titleEl) titleEl.textContent = `${categoryLabel} Components`;
        if (subtitleEl) subtitleEl.textContent = `High-performance ${categoryLabel} options for your custom build`;
    }
}

function renderBrandFilterBar(products) {
    const brandBar = document.getElementById('brand-filter-bar');
    if (!brandBar) return;

    brandBar.innerHTML = '';

    const uniqueBrands = ['All'];
    products.forEach(product => {
        const brandName = (product.brand || 'Other').trim();
        if (!uniqueBrands.some(b => b.toLowerCase() === brandName.toLowerCase())) {
            uniqueBrands.push(brandName);
        }
    });

    uniqueBrands.forEach(brandName => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'brand-filter-btn';
        btn.textContent = brandName === 'All' ? 'All Brands' : brandName;

        if (brandName.toLowerCase() === activeBrand.toLowerCase()) {
            btn.classList.add('active-brand');
        }

        btn.addEventListener('click', () => {
            activeBrand = brandName;
            document.querySelectorAll('.brand-filter-btn').forEach(b => b.classList.remove('active-brand'));
            btn.classList.add('active-brand');
            updatePageHeading();
            applyBrandFilter(brandName);
        });

        brandBar.appendChild(btn);
    });
}

function applyBrandFilter(brandName) {
    const productListContainer = document.getElementById('product-list');
    if (!productListContainer) return;

    const filtered = brandName === 'All'
        ? categoryBaseProducts
        : categoryBaseProducts.filter(product => {
            const prodBrand = (product.brand || 'Other').toLowerCase().trim();
            return prodBrand === brandName.toLowerCase().trim();
        });

    displayProducts(filtered, productListContainer);
}

function displayProducts(products, container) {
    container.innerHTML = '';

    if (!products || products.length === 0) {
        container.innerHTML = '<p class="status-message">No products match the selected filter.</p>';
        return;
    }

    products.forEach(product => {
        const imageUrl = product.image ? product.image : 'https://placehold.co/400x300/e9ecef/495057?text=No+Image';
        const productPriceRaw = Number(product.price) || 0;
        const productPriceFormatted = productPriceRaw.toLocaleString();
        const brandName = product.brand || 'Other';
        const stockQty = product.stock !== undefined ? Number(product.stock) : 10;
        const availability = product.availability || 'In Stock';
        const leadTime = product.leadTime || '1-2 business days';
        const detailUrl = `product-detail.html?id=${encodeURIComponent(product._id)}`;

        let stockClass = 'stock-in';
        let stockText = `In Stock (${stockQty} left)`;
        let isOutOfStock = false;

        if (availability === 'Pre-order') {
            stockClass = 'stock-preorder';
            stockText = 'Pre-order';
        } else if (stockQty <= 0) {
            stockClass = 'stock-out';
            stockText = 'Out of Stock';
            isOutOfStock = true;
        }

        const specParts = [];
        if (product.socket) specParts.push(product.socket);
        if (product.ramType) specParts.push(product.ramType);
        if (product.wattage > 0) specParts.push(`${product.wattage}W`);
        const specText = specParts.join(' • ');

        const card = document.createElement('div');
        card.className = 'product-card';

        card.innerHTML = `
            <a href="${detailUrl}" class="product-img-link" title="Click to view details • Hover to zoom">
                <img src="${imageUrl}" alt="${product.name}">
            </a>
            <div class="product-info">
                <div class="product-meta-row">
                    <a href="category.html?brand=${encodeURIComponent(brandName)}" class="brand-badge" title="View all ${brandName} products">${brandName}</a>
                    ${product.category ? `<span class="category">${product.category}</span>` : ''}
                </div>
                <h4 title="${product.name}">
                    <a href="${detailUrl}" class="product-title-link">${product.name}</a>
                </h4>
                <p class="spec-tag${specText ? '' : ' spec-tag-placeholder'}">${specText || '&nbsp;'}</p>
                <p class="stock-status ${stockClass}">${stockText}</p>
                <p class="lead-time-text"><i class="fa-regular fa-clock"></i> ${leadTime}</p>
                <p class="price">$${productPriceFormatted}</p>
                <button type="button" class="btn-add-cart" ${isOutOfStock ? 'disabled' : ''}>
                    ${isOutOfStock ? 'Out of Stock' : (availability === 'Pre-order' ? 'Pre-order Now' : 'Add to Cart')}
                </button>
            </div>
        `;

        const addBtn = card.querySelector('.btn-add-cart');
        if (!isOutOfStock) {
            addBtn.addEventListener('click', () => {
                addToCart(product._id, product.name, productPriceRaw, imageUrl);
            });
        }

        container.appendChild(card);
    });
}

function addToCart(productId, productName, price, image) {
    const cart = JSON.parse(localStorage.getItem('smartpc_cart')) || [];
    const existingItem = cart.find(item => item.id === productId);

    if (existingItem) {
        existingItem.quantity += 1;
    } else {
        cart.push({
            id: productId,
            name: productName,
            price: price,
            image: image,
            quantity: 1
        });
    }

    localStorage.setItem('smartpc_cart', JSON.stringify(cart));
    updateCartBadge();
    SmartNotify.toast(`Added "${productName}" to your cart!`, 'success', 'Added to Cart');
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