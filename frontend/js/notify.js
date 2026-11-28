// SmartPC Builder Custom Notification & Confirmation Engine
(function initSmartNotify() {
    const ICON_MAP = {
        success: 'fa-solid fa-circle-check',
        error: 'fa-solid fa-circle-xmark',
        warning: 'fa-solid fa-triangle-exclamation',
        info: 'fa-solid fa-circle-info'
    };

    const DEFAULT_TITLES = {
        success: 'Success',
        error: 'Action Failed',
        warning: 'Attention',
        info: 'SmartPC Notice'
    };

    function getToastContainer() {
        let container = document.getElementById('sp-toast-container');
        if (!container) {
            container = document.createElement('div');
            container.id = 'sp-toast-container';
            container.className = 'sp-toast-container';
            document.body.appendChild(container);
        }
        return container;
    }

    function escapeText(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    // 1. Slide-in Toast Notification (Auto-dismisses in 3.4s)
    function toast(message, type = 'success', customTitle = '') {
        const normalizedType = ICON_MAP[type] ? type : 'info';
        const title = customTitle || DEFAULT_TITLES[normalizedType];
        const container = getToastContainer();

        const toastEl = document.createElement('div');
        toastEl.className = `sp-toast sp-toast-${normalizedType}`;
        toastEl.innerHTML = `
            <div class="sp-toast-icon">
                <i class="${ICON_MAP[normalizedType]}"></i>
            </div>
            <div class="sp-toast-content">
                <div class="sp-toast-title">${escapeText(title)}</div>
                <div class="sp-toast-message">${escapeText(message)}</div>
            </div>
            <button type="button" class="sp-toast-close" aria-label="Dismiss notification">&times;</button>
            <div class="sp-toast-progress"></div>
        `;

        const dismiss = () => {
            if (toastEl.classList.contains('is-leaving')) return;
            toastEl.classList.add('is-leaving');
            setTimeout(() => toastEl.remove(), 240);
        };

        toastEl.querySelector('.sp-toast-close').addEventListener('click', dismiss);
        container.appendChild(toastEl);

        setTimeout(dismiss, 3400);
    }

    // 2. Centered Custom Popup Modal (Returns a Promise)
    function modal({ title = '', message = '', type = 'success', buttonText = 'OK' } = {}) {
        return new Promise((resolve) => {
            const normalizedType = ICON_MAP[type] ? type : 'info';
            const finalTitle = title || DEFAULT_TITLES[normalizedType];
            const btnClass = normalizedType === 'success'
                ? 'sp-btn sp-btn-success'
                : (normalizedType === 'error' ? 'sp-btn sp-btn-danger' : 'sp-btn sp-btn-primary');

            const backdrop = document.createElement('div');
            backdrop.className = 'sp-modal-backdrop';
            backdrop.innerHTML = `
                <div class="sp-modal-card" role="dialog" aria-modal="true">
                    <div class="sp-modal-brand">
                        <i class="fa-solid fa-desktop"></i> SmartPC Builder
                    </div>
                    <div class="sp-modal-icon is-${normalizedType}">
                        <i class="${ICON_MAP[normalizedType]}"></i>
                    </div>
                    <h3 class="sp-modal-title">${escapeText(finalTitle)}</h3>
                    <p class="sp-modal-message">${escapeText(message)}</p>
                    <div class="sp-modal-actions">
                        <button type="button" class="${btnClass}" id="spModalOkBtn">${escapeText(buttonText)}</button>
                    </div>
                </div>
            `;

            const closeAndResolve = () => {
                document.removeEventListener('keydown', onKeyDown);
                backdrop.remove();
                resolve(true);
            };

            const onKeyDown = (event) => {
                if (event.key === 'Escape' || event.key === 'Enter') {
                    event.preventDefault();
                    closeAndResolve();
                }
            };

            backdrop.querySelector('#spModalOkBtn').addEventListener('click', closeAndResolve);
            backdrop.addEventListener('click', (event) => {
                if (event.target === backdrop) closeAndResolve();
            });

            document.addEventListener('keydown', onKeyDown);
            document.body.appendChild(backdrop);
            backdrop.querySelector('#spModalOkBtn').focus();
        });
    }

    // 3. Centered Custom Confirmation Dialog (Replaces native confirm(), returns Promise<boolean>)
    function confirm({
        title = 'Confirm Action',
        message = 'Are you sure you want to proceed?',
        confirmText = 'Confirm',
        cancelText = 'Cancel',
        danger = false
    } = {}) {
        return new Promise((resolve) => {
            const iconType = danger ? 'error' : 'warning';
            const confirmBtnClass = danger ? 'sp-btn sp-btn-danger' : 'sp-btn sp-btn-primary';

            const backdrop = document.createElement('div');
            backdrop.className = 'sp-modal-backdrop';
            backdrop.innerHTML = `
                <div class="sp-modal-card" role="dialog" aria-modal="true">
                    <div class="sp-modal-brand">
                        <i class="fa-solid fa-desktop"></i> SmartPC Builder
                    </div>
                    <div class="sp-modal-icon is-${iconType}">
                        <i class="${danger ? 'fa-solid fa-trash-can' : 'fa-solid fa-circle-question'}"></i>
                    </div>
                    <h3 class="sp-modal-title">${escapeText(title)}</h3>
                    <p class="sp-modal-message">${escapeText(message)}</p>
                    <div class="sp-modal-actions">
                        <button type="button" class="sp-btn sp-btn-cancel" id="spConfirmCancelBtn">${escapeText(cancelText)}</button>
                        <button type="button" class="${confirmBtnClass}" id="spConfirmOkBtn">${escapeText(confirmText)}</button>
                    </div>
                </div>
            `;

            const cleanup = (result) => {
                document.removeEventListener('keydown', onKeyDown);
                backdrop.remove();
                resolve(result);
            };

            const onKeyDown = (event) => {
                if (event.key === 'Escape') cleanup(false);
            };

            backdrop.querySelector('#spConfirmCancelBtn').addEventListener('click', () => cleanup(false));
            backdrop.querySelector('#spConfirmOkBtn').addEventListener('click', () => cleanup(true));
            backdrop.addEventListener('click', (event) => {
                if (event.target === backdrop) cleanup(false);
            });

            document.addEventListener('keydown', onKeyDown);
            document.body.appendChild(backdrop);
            backdrop.querySelector('#spConfirmOkBtn').focus();
        });
    }

    window.SmartNotify = { toast, modal, confirm };
})();