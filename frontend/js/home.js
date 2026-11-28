let activeScrollRafId = null;

document.addEventListener('DOMContentLoaded', () => {
    checkAuthState();
    initSmoothScrollLinks();
    loadHotProducts();
    updateCartBadge();
});

// ==========================================
// 1. CUSTOM SILKY SMOOTH SCROLL TO HOT PRODUCTS
// ==========================================
function initSmoothScrollLinks() {
    const trendingLinks = document.querySelectorAll('a[href="#trending"]');

    trendingLinks.forEach(link => {
        link.addEventListener('click', (event) => {
            const targetSection = document.getElementById('trending');
            if (!targetSection) return;

            event.preventDefault();
            glideToElement(targetSection);
        });
    });
}

function easeInOutCubic(progress) {
    return progress < 0.5
        ? 4 * progress * progress * progress
        : 1 - Math.pow(-2 * progress + 2, 3) / 2;
}

function glideToElement(targetElement) {
    if (activeScrollRafId !== null) {
        cancelAnimationFrame(activeScrollRafId);
        activeScrollRafId = null;
    }

    const navbar = document.querySelector('.navbar');
    const navbarOffset = navbar ? navbar.offsetHeight : 72;

    const startY = window.scrollY || window.pageYOffset;
    const targetTop = targetElement.getBoundingClientRect().top + startY - navbarOffset + 6;
    const maxScrollY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    const destinationY = Math.min(Math.max(0, targetTop), maxScrollY);
    const distance = destinationY - startY;

    if (Math.abs(distance) < 4) {
        pulseHotProductsHeading();
        return;
    }

    // Adaptive duration (750ms - 1050ms) for a soft, unhurried glide
    const duration = Math.min(1050, Math.max(750, Math.abs(distance) * 0.62));
    let startTime = null;

    // Temporarily disable native CSS smooth behavior so rAF controls every frame cleanly
    const htmlEl = document.documentElement;
    const prevScrollBehavior = htmlEl.style.scrollBehavior;
    htmlEl.style.scrollBehavior = 'auto';

    const cancelOnUserScroll = () => {
        if (activeScrollRafId !== null) {
            cancelAnimationFrame(activeScrollRafId);
            activeScrollRafId = null;
        }
        htmlEl.style.scrollBehavior = prevScrollBehavior;
        cleanupInterruptListeners();
    };

    const cleanupInterruptListeners = () => {
        window.removeEventListener('wheel', cancelOnUserScroll);
        window.removeEventListener('touchstart', cancelOnUserScroll);
    };

    window.addEventListener('wheel', cancelOnUserScroll, { passive: true });
    window.addEventListener('touchstart', cancelOnUserScroll, { passive: true });

    function step(timestamp) {
        if (startTime === null) startTime = timestamp;
        const elapsed = timestamp - startTime;
        const progress = Math.min(elapsed / duration, 1);
        const easedProgress = easeInOutCubic(progress);

        window.scrollTo(0, startY + distance * easedProgress);

        if (progress < 1) {
            activeScrollRafId = requestAnimationFrame(step);
        } else {
            activeScrollRafId = null;
            htmlEl.style.scrollBehavior = prevScrollBehavior;
            cleanupInterruptListeners();
            pulseHotProductsHeading();
        }
    }

    activeScrollRafId = requestAnimationFrame(step);
}

function pulseHotProductsHeading() {
    const heading = document.getElementById('category-heading');
    if (!heading) return;

    heading.classList.add('heading-arrival-glow');
    setTimeout(() => {
        heading.classList.remove('heading-arrival-glow');
    }, 700);
}

// Staggered soft fade-up entrance as Hot Product cards enter the viewport
function observeProductCardsReveal(container) {
    const cards = container.querySelectorAll('.product-card');
    if (cards.length === 0) return;

    if (!('IntersectionObserver' in window)) {
        cards.forEach(card => card.classList.add('card-reveal-visible'));
        return;
    }

    const observer = new IntersectionObserver((entries, obs) => {
        entries.forEach(entry => {
            if (!entry.isIntersecting) return;

            const card = entry.target;
            const staggerDelay = Number(card.dataset.revealDelay) || 0;

            setTimeout(() => {
                card.classList.remove('card-reveal-pending');
                card.classList.add('card-reveal-visible');
            }, staggerDelay);

            obs.unobserve(card);
        });
    }, {
        threshold: 0.12,
        rootMargin: '0px 0px -30px 0px'
    });

    cards.forEach((card, index) => {
        card.dataset.revealDelay = String((index % 4) * 85);
        card.classList.add('card-reveal-pending');
        observer.observe(card);
    });
}

// ==========================================
// 2. NAVBAR AUTHENTICATION STATE
// ==========================================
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

// ==========================================
// 3. LOAD & RENDER HOT PRODUCTS
// ==========================================
async function loadHotProducts() {
    const productListContainer = document.getElementById('product-list');
    if (!productListContainer) return;

    productListContainer.innerHTML = '<p class="status-message">Loading hot products...</p>';

    try {
        const response = await fetch('http://localhost:5001/api/products');
        if (!response.ok) throw new Error(`HTTP error! Status: ${response.status}`);

        const products = await response.json();
        const hotProducts = products.filter(product => product.isHot === true);

        displayProducts(hotProducts, productListContainer);
    } catch (error) {
        console.error('Error connecting to server:', error);
        productListContainer.innerHTML = '<p class="status-error">Server is not responding. Please make sure the backend is running.</p>';
    }
}

function displayProducts(products, container) {
    container.innerHTML = '';

    if (!products || products.length === 0) {
        container.innerHTML = '<p class="status-message">No hot products available at the moment. Please mark products as Hot in the Admin Dashboard.</p>';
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

        const addToCartBtn = card.querySelector('.btn-add-cart');
        if (!isOutOfStock) {
            addToCartBtn.addEventListener('click', () => {
                addToCart(product._id, product.name, productPriceRaw, imageUrl);
            });
        }

        container.appendChild(card);
    });

    observeProductCardsReveal(container);
}

// ==========================================
// 4. CART MANAGEMENT
// ==========================================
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