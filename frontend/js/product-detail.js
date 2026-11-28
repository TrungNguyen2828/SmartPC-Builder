let currentDetailProduct = null;

document.addEventListener('DOMContentLoaded', () => {
    checkAuthState();
    updateCartBadge();
    prefillLoggedUserForms();
    bindInteractiveStarPicker();
    bindZoomAndModals();
    loadProductDetails();
});

function escapeDetailHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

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
        if (userNameDisplay) userNameDisplay.textContent = displayName;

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

function prefillLoggedUserForms() {
    const currentUserStr = localStorage.getItem('currentUser');
    if (!currentUserStr) return;

    const currentUser = JSON.parse(currentUserStr);
    const displayName = currentUser.fullname || currentUser.username || '';
    const email = currentUser.email || '';

    const reviewerNameInput = document.getElementById('reviewerNameInput');
    const consultNameInput = document.getElementById('consultCustomerName');
    const consultEmailInput = document.getElementById('consultCustomerEmail');

    if (reviewerNameInput && displayName) reviewerNameInput.value = displayName;
    if (consultNameInput && displayName) consultNameInput.value = displayName;
    if (consultEmailInput && email) consultEmailInput.value = email;
}

async function loadProductDetails() {
    const params = new URLSearchParams(window.location.search);
    const productId = params.get('id');
    const statusBox = document.getElementById('detailStatusBox');

    if (!productId) {
        statusBox.innerHTML = 'Product ID is missing. <a href="category.html?type=All">Browse all components</a>.';
        return;
    }

    try {
        const response = await fetch(`http://localhost:5001/api/products/${encodeURIComponent(productId)}`);
        if (!response.ok) throw new Error('Product not found');

        currentDetailProduct = await response.json();
        renderProductDetailUI(currentDetailProduct);
        loadRelatedProducts(currentDetailProduct);
    } catch (error) {
        console.error('Error loading product details:', error);
        statusBox.innerHTML = 'Unable to load this product. Please check if the backend server is running.';
    }
}

function renderProductDetailUI(product) {
    document.title = `${product.name} - SmartPC Builder`;

    document.getElementById('detailStatusBox').classList.add('is-hidden');
    document.getElementById('productDetailWrapper').classList.remove('is-hidden');
    document.getElementById('descriptionSection').classList.remove('is-hidden');
    document.getElementById('reviewsSection').classList.remove('is-hidden');

    const imageUrl = product.image || 'https://placehold.co/600x450/e9ecef/495057?text=No+Image';
    const brandName = product.brand || 'Other';
    const categoryName = product.category || 'Hardware';
    const priceNum = Number(product.price) || 0;
    const stockQty = product.stock !== undefined ? Number(product.stock) : 10;
    const availability = product.availability || 'In Stock';
    const leadTime = product.leadTime || '1-2 business days';
    const isOutOfStock = availability !== 'Pre-order' && stockQty <= 0;

    const breadCat = document.getElementById('breadcrumbCategory');
    breadCat.textContent = categoryName;
    breadCat.href = `category.html?type=${encodeURIComponent(categoryName)}`;
    document.getElementById('breadcrumbCurrent').textContent = product.name;

    const mainImg = document.getElementById('detailProductImage');
    mainImg.src = imageUrl;
    mainImg.alt = product.name;
    document.getElementById('lightboxPreviewImg').src = imageUrl;

    const brandBadge = document.getElementById('detailBrandBadge');
    brandBadge.textContent = brandName;
    brandBadge.href = `category.html?brand=${encodeURIComponent(brandName)}`;
    document.getElementById('detailCategoryBadge').textContent = categoryName;

    const hotBadge = document.getElementById('detailHotBadge');
    if (product.isHot) hotBadge.classList.remove('is-hidden');
    else hotBadge.classList.add('is-hidden');

    document.getElementById('detailProductName').textContent = product.name;
    document.getElementById('detailProductPrice').textContent = `$${priceNum.toLocaleString()}`;

    const stockEl = document.getElementById('detailStockStatus');
    stockEl.className = 'detail-stock-text';
    if (availability === 'Pre-order') {
        stockEl.classList.add('preorder');
        stockEl.innerHTML = '<i class="fa-solid fa-box-open"></i> Pre-order Available';
    } else if (isOutOfStock) {
        stockEl.classList.add('out-stock');
        stockEl.innerHTML = '<i class="fa-solid fa-circle-xmark"></i> Out of Stock';
    } else {
        stockEl.classList.add('in-stock');
        stockEl.innerHTML = `<i class="fa-solid fa-circle-check"></i> In Stock (${stockQty} units available)`;
    }

    document.getElementById('detailLeadTime').innerHTML = `<i class="fa-regular fa-clock"></i> Estimated Delivery: ${escapeDetailHtml(leadTime)}`;

    const specs = [
        { label: 'Manufacturer', value: brandName },
        { label: 'Component Type', value: categoryName },
        { label: 'CPU / MB Socket', value: product.socket || 'Standard / N/A' },
        { label: 'Memory Standard', value: product.ramType || 'N/A' },
        { label: 'Wattage / TDP', value: product.wattage > 0 ? `${product.wattage}W` : 'N/A' },
        { label: 'Warranty', value: '36 Months Official Warranty' }
    ];

    document.getElementById('detailSpecsGrid').innerHTML = specs.map(spec => `
        <div class="spec-grid-item">
            <span class="spec-grid-label">${escapeDetailHtml(spec.label)}</span>
            <span class="spec-grid-value">${escapeDetailHtml(spec.value)}</span>
        </div>
    `).join('');

    const descEl = document.getElementById('detailDescriptionText');
    descEl.textContent = product.description && product.description.trim()
        ? product.description
        : `High-performance ${product.name} manufactured by ${brandName}. Engineered for reliable thermal efficiency, sustained workloads, and custom gaming PC configurations.`;

    document.getElementById('consultSubject').value = `Product Consultation: ${product.name}`;

    const qtyInput = document.getElementById('detailQtyInput');
    const addCartBtn = document.getElementById('detailAddCartBtn');
    const buyNowBtn = document.getElementById('detailBuyNowBtn');

    if (availability !== 'Pre-order' && stockQty > 0) {
        qtyInput.max = String(stockQty);
    }

    if (isOutOfStock) {
        addCartBtn.disabled = true;
        buyNowBtn.disabled = true;
        addCartBtn.textContent = 'Out of Stock';
        buyNowBtn.textContent = 'Unavailable';
    } else {
        addCartBtn.onclick = () => handleDetailCartAction(false);
        buyNowBtn.onclick = () => handleDetailCartAction(true);
    }

    document.getElementById('qtyMinusBtn').onclick = () => {
        const val = Math.max(1, (parseInt(qtyInput.value, 10) || 1) - 1);
        qtyInput.value = val;
    };

    document.getElementById('qtyPlusBtn').onclick = () => {
        const maxLimit = availability === 'Pre-order' ? 99 : Math.max(1, stockQty);
        const val = Math.min(maxLimit, (parseInt(qtyInput.value, 10) || 1) + 1);
        qtyInput.value = val;
    };

    renderReviewsSection(product.reviews || []);
}

function handleDetailCartAction(redirectToCheckout) {
    if (!currentDetailProduct) return;

    const qtyInput = document.getElementById('detailQtyInput');
    const qty = Math.max(1, parseInt(qtyInput.value, 10) || 1);
    const imageUrl = currentDetailProduct.image || 'https://placehold.co/400x300/e9ecef/495057?text=No+Image';
    const priceRaw = Number(currentDetailProduct.price) || 0;

    const cart = JSON.parse(localStorage.getItem('smartpc_cart')) || [];
    const existingItem = cart.find(item => item.id === currentDetailProduct._id);

    if (existingItem) {
        existingItem.quantity += qty;
    } else {
        cart.push({
            id: currentDetailProduct._id,
            name: currentDetailProduct.name,
            price: priceRaw,
            image: imageUrl,
            quantity: qty
        });
    }

    localStorage.setItem('smartpc_cart', JSON.stringify(cart));
    updateCartBadge();

    if (redirectToCheckout) {
        window.location.href = 'cart.html';
    } else {
        SmartNotify.toast(`Added ${qty} × "${currentDetailProduct.name}" to your cart!`, 'success', 'Added to Cart');
    }
}

function bindZoomAndModals() {
    const zoomContainer = document.getElementById('zoomImageContainer');
    const zoomImg = document.getElementById('detailProductImage');
    const lightboxModal = document.getElementById('imageLightboxModal');
    const consultModal = document.getElementById('consultationModal');

    if (zoomContainer && zoomImg) {
        zoomContainer.addEventListener('mousemove', (event) => {
            const rect = zoomContainer.getBoundingClientRect();
            const xPercent = ((event.clientX - rect.left) / rect.width) * 100;
            const yPercent = ((event.clientY - rect.top) / rect.height) * 100;
            zoomImg.style.transformOrigin = `${xPercent}% ${yPercent}%`;
            zoomContainer.classList.add('is-zooming');
        });

        zoomContainer.addEventListener('mouseleave', () => {
            zoomContainer.classList.remove('is-zooming');
            zoomImg.style.transformOrigin = 'center center';
        });

        zoomContainer.addEventListener('click', () => {
            lightboxModal.classList.add('is-open');
        });
    }

    document.getElementById('closeLightboxBtn')?.addEventListener('click', () => {
        lightboxModal.classList.remove('is-open');
    });

    document.getElementById('openConsultModalBtn')?.addEventListener('click', () => {
        consultModal.classList.add('is-open');
    });

    document.getElementById('closeConsultModalBtn')?.addEventListener('click', () => {
        consultModal.classList.remove('is-open');
    });

    [lightboxModal, consultModal].forEach(modal => {
        modal?.addEventListener('click', (event) => {
            if (event.target === modal) modal.classList.remove('is-open');
        });
    });

    const consultForm = document.getElementById('consultationForm');
    consultForm?.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (!currentDetailProduct) return;

        const submitBtn = document.getElementById('sendConsultBtn');
        const currentUser = JSON.parse(localStorage.getItem('currentUser') || 'null');

        const payload = {
            userId: currentUser ? (currentUser._id || currentUser.id || null) : null,
            customerName: document.getElementById('consultCustomerName').value.trim(),
            customerEmail: document.getElementById('consultCustomerEmail').value.trim(),
            productId: currentDetailProduct._id,
            productName: currentDetailProduct.name,
            source: 'Product Consultation',
            subject: document.getElementById('consultSubject').value.trim(),
            message: document.getElementById('consultMessage').value.trim()
        };

        submitBtn.disabled = true;
        submitBtn.textContent = 'Sending...';

        try {
            const response = await fetch('http://localhost:5001/api/support', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });

            const result = await response.json();
            if (!response.ok) throw new Error(result.message || 'Failed to send inquiry.');

            document.getElementById('consultMessage').value = '';
            consultModal.classList.remove('is-open');

            await SmartNotify.modal({
                type: 'success',
                title: 'Consultation Sent!',
                message: 'Your question has been forwarded to our PC specialist team. You can view replies in Support Chat or your Profile.',
                buttonText: 'Great'
            });
        } catch (error) {
            SmartNotify.toast(error.message || 'Could not send consultation.', 'error', 'Submission Failed');
        } finally {
            submitBtn.disabled = false;
            submitBtn.textContent = 'Send Consultation Request';
        }
    });

    const reviewForm = document.getElementById('submitReviewForm');
    reviewForm?.addEventListener('submit', handleReviewSubmit);
}

function bindInteractiveStarPicker() {
    const picker = document.getElementById('interactiveStarPicker');
    const hiddenRating = document.getElementById('selectedRatingInput');
    if (!picker || !hiddenRating) return;

    const buttons = picker.querySelectorAll('button');
    buttons.forEach(btn => {
        btn.addEventListener('click', () => {
            const selected = Number(btn.dataset.star) || 5;
            hiddenRating.value = String(selected);

            buttons.forEach(starBtn => {
                const val = Number(starBtn.dataset.star);
                starBtn.classList.toggle('inactive-star', val > selected);
            });
        });
    });
}

async function handleReviewSubmit(event) {
    event.preventDefault();
    if (!currentDetailProduct) return;

    const submitBtn = document.getElementById('submitReviewBtn');
    const currentUser = JSON.parse(localStorage.getItem('currentUser') || 'null');
    const reviewerName = document.getElementById('reviewerNameInput').value.trim();
    const rating = Number(document.getElementById('selectedRatingInput').value) || 5;
    const comment = document.getElementById('reviewCommentInput').value.trim();

    submitBtn.disabled = true;
    submitBtn.textContent = 'Submitting...';

    try {
        const response = await fetch(`http://localhost:5001/api/products/${encodeURIComponent(currentDetailProduct._id)}/reviews`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                userId: currentUser ? (currentUser._id || currentUser.id || null) : null,
                reviewerName,
                rating,
                comment
            })
        });

        const data = await response.json();
        if (!response.ok) throw new Error(data.message || 'Failed to submit review.');

        currentDetailProduct.reviews = data.reviews;
        renderReviewsSection(data.reviews);
        document.getElementById('reviewCommentInput').value = '';
        SmartNotify.toast(data.message || 'Your review has been published!', 'success', 'Review Submitted');
    } catch (error) {
        SmartNotify.toast(error.message || 'Could not publish review.', 'error', 'Review Failed');
    } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Submit Review';
    }
}

function generateStarsHtml(score) {
    const rounded = Math.round(score);
    let html = '';
    for (let i = 1; i <= 5; i++) {
        html += `<i class="fa-solid fa-star ${i <= rounded ? '' : 'star-muted'}"></i>`;
    }
    return html;
}

function renderReviewsSection(reviews) {
    const count = reviews.length;
    const avg = count > 0
        ? (reviews.reduce((sum, r) => sum + (Number(r.rating) || 0), 0) / count)
        : 0;
    const avgFormatted = avg.toFixed(1);

    document.getElementById('detailTopStars').innerHTML = generateStarsHtml(count > 0 ? avg : 5);
    document.getElementById('detailRatingText').textContent = count > 0
        ? `${avgFormatted} out of 5 (${count} review${count > 1 ? 's' : ''})`
        : 'No reviews yet — Be the first to review!';

    document.getElementById('avgScoreBig').textContent = avgFormatted;
    document.getElementById('avgScoreStars').innerHTML = generateStarsHtml(avg);
    document.getElementById('totalReviewsLabel').textContent = `Based on ${count} customer review${count === 1 ? '' : 's'}`;

    const feed = document.getElementById('reviewsListContainer');
    if (count === 0) {
        feed.innerHTML = `
            <div class="empty-reviews-box">
                <p>There are no customer reviews for this component yet. Share your thoughts using the form on the left!</p>
            </div>
        `;
        return;
    }

    feed.innerHTML = reviews.map(rev => {
        const name = rev.reviewerName || 'Customer';
        const initial = name.charAt(0).toUpperCase();
        const dateStr = rev.createdAt ? new Date(rev.createdAt).toLocaleDateString('en-US', {
            year: 'numeric',
            month: 'short',
            day: 'numeric'
        }) : '';

        return `
            <div class="review-card-item">
                <div class="review-card-top">
                    <div class="reviewer-profile">
                        <div class="reviewer-avatar">${escapeDetailHtml(initial)}</div>
                        <div>
                            <div class="reviewer-name">${escapeDetailHtml(name)}</div>
                            <div class="review-date">${escapeDetailHtml(dateStr)}</div>
                        </div>
                    </div>
                    <div class="star-icons">${generateStarsHtml(Number(rev.rating) || 5)}</div>
                </div>
                <p class="review-comment-text">${escapeDetailHtml(rev.comment)}</p>
            </div>
        `;
    }).join('');
}

async function loadRelatedProducts(currentProd) {
    try {
        const response = await fetch('http://localhost:5001/api/products');
        if (!response.ok) return;

        const allProducts = await response.json();
        const related = allProducts
            .filter(p => p._id !== currentProd._id && (
                (p.category || '').toLowerCase() === (currentProd.category || '').toLowerCase() ||
                (p.brand || '').toLowerCase() === (currentProd.brand || '').toLowerCase()
            ))
            .slice(0, 4);

        if (related.length === 0) return;

        const section = document.getElementById('relatedSection');
        const grid = document.getElementById('relatedProductsGrid');
        section.classList.remove('is-hidden');
        grid.innerHTML = '';

        related.forEach(item => {
            const img = item.image || 'https://placehold.co/400x300/e9ecef/495057?text=No+Image';
            const price = (Number(item.price) || 0).toLocaleString();
            const url = `product-detail.html?id=${encodeURIComponent(item._id)}`;
            const brand = item.brand || 'Other';

            const card = document.createElement('div');
            card.className = 'product-card';
            card.innerHTML = `
                <a href="${url}" class="product-img-link" title="Click to view details • Hover to zoom">
                    <img src="${escapeDetailHtml(img)}" alt="${escapeDetailHtml(item.name)}">
                </a>
                <div class="product-info">
                    <div class="product-meta-row">
                        <a href="category.html?brand=${encodeURIComponent(brand)}" class="brand-badge">${escapeDetailHtml(brand)}</a>
                        <span class="category">${escapeDetailHtml(item.category || '')}</span>
                    </div>
                    <h4 title="${escapeDetailHtml(item.name)}">
                        <a href="${url}" class="product-title-link">${escapeDetailHtml(item.name)}</a>
                    </h4>
                    <p class="price">$${price}</p>
                    <button type="button" class="btn-add-cart">View Details</button>
                </div>
            `;

            card.querySelector('.btn-add-cart').addEventListener('click', () => {
                window.location.href = url;
            });

            grid.appendChild(card);
        });
    } catch (error) {
        console.error('Error loading related products:', error);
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