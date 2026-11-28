// Shared Navbar Live Search & Keyword Navigation
let cachedNavbarProducts = null;

document.addEventListener('DOMContentLoaded', () => {
    initNavbarSearch();
});

function escapeSearchHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function initNavbarSearch() {
    const searchForm = document.getElementById('navbarSearchForm');
    const searchInput = document.getElementById('navbarSearchInput');
    const dropdown = document.getElementById('navbarSearchDropdown');

    if (!searchForm || !searchInput || !dropdown) return;

    // Pre-fill input if URL contains ?search=...
    const urlParams = new URLSearchParams(window.location.search);
    const currentSearch = urlParams.get('search');
    if (currentSearch) {
        searchInput.value = currentSearch;
    }

    // Live suggestions while typing
    searchInput.addEventListener('input', async () => {
        const keyword = searchInput.value.trim();
        if (!keyword) {
            dropdown.classList.remove('is-open');
            dropdown.innerHTML = '';
            return;
        }

        const products = await fetchSearchCatalog();
        renderSearchSuggestions(keyword, products, dropdown);
    });

    // Re-open dropdown on focus if input has text
    searchInput.addEventListener('focus', async () => {
        const keyword = searchInput.value.trim();
        if (keyword) {
            const products = await fetchSearchCatalog();
            renderSearchSuggestions(keyword, products, dropdown);
        }
    });

    // Navigate to full search results page on Enter / Search button click
    searchForm.addEventListener('submit', (event) => {
        event.preventDefault();
        const keyword = searchInput.value.trim();
        if (!keyword) {
            window.location.href = 'category.html?type=All';
            return;
        }
        window.location.href = `category.html?search=${encodeURIComponent(keyword)}`;
    });

    // Close dropdown when clicking outside
    document.addEventListener('click', (event) => {
        if (!event.target.closest('.nav-search-wrapper')) {
            dropdown.classList.remove('is-open');
        }
    });
}

async function fetchSearchCatalog() {
    if (cachedNavbarProducts !== null) return cachedNavbarProducts;

    try {
        const response = await fetch('http://localhost:5001/api/products');
        if (!response.ok) throw new Error('Failed to load catalog');
        cachedNavbarProducts = await response.json();
    } catch (error) {
        console.error('Navbar search error:', error);
        cachedNavbarProducts = [];
    }
    return cachedNavbarProducts;
}

function renderSearchSuggestions(keyword, products, dropdown) {
    const lowerKey = keyword.toLowerCase();

    const matched = products.filter(item => {
        const searchable = [
            item.name,
            item.brand,
            item.category,
            item.socket,
            item.ramType,
            item.description
        ].join(' ').toLowerCase();
        return searchable.includes(lowerKey);
    });

    if (matched.length === 0) {
        dropdown.innerHTML = `<div class="search-empty-state">No components found for "${escapeSearchHtml(keyword)}"</div>`;
        dropdown.classList.add('is-open');
        return;
    }

    const previewItems = matched.slice(0, 5).map(product => {
        const imgUrl = product.image || 'https://placehold.co/80x80/e9ecef/495057?text=Part';
        const priceFormatted = (Number(product.price) || 0).toLocaleString();
        const metaParts = [product.brand || 'Other', product.category || 'Hardware'];
        if (product.socket) metaParts.push(product.socket);
        if (product.ramType) metaParts.push(product.ramType);

        return `
            <a href="product-detail.html?id=${encodeURIComponent(product._id)}" class="search-suggestion-item">
                <img src="${escapeSearchHtml(imgUrl)}" alt="${escapeSearchHtml(product.name)}" class="search-suggestion-thumb">
                <div class="search-suggestion-info">
                    <div class="search-suggestion-name">${escapeSearchHtml(product.name)}</div>
                    <div class="search-suggestion-meta">${escapeSearchHtml(metaParts.join(' • '))}</div>
                </div>
                <span class="search-suggestion-price">$${priceFormatted}</span>
            </a>
        `;
    }).join('');

    const viewAllLink = `
        <a href="category.html?search=${encodeURIComponent(keyword)}" class="search-suggestion-footer">
            View all ${matched.length} result(s) for "${escapeSearchHtml(keyword)}" &rarr;
        </a>
    `;

    dropdown.innerHTML = previewItems + viewAllLink;
    dropdown.classList.add('is-open');
}