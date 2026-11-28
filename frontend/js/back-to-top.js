// Smooth 60fps Back to Top Controller
(function initBackToTopModule() {
    let scrollTopRafId = null;

    document.addEventListener('DOMContentLoaded', () => {
        const backToTopBtn = document.getElementById('backToTopBtn');
        if (!backToTopBtn) return;

        const updateVisibility = () => {
            const currentY = window.scrollY || window.pageYOffset;
            if (currentY > 260) {
                backToTopBtn.classList.add('is-visible');
            } else {
                backToTopBtn.classList.remove('is-visible');
            }
        };

        window.addEventListener('scroll', updateVisibility, { passive: true });
        updateVisibility();

        backToTopBtn.addEventListener('click', () => {
            glideToPageTop();
        });
    });

    function easeInOutCubic(progress) {
        return progress < 0.5
            ? 4 * progress * progress * progress
            : 1 - Math.pow(-2 * progress + 2, 3) / 2;
    }

    function glideToPageTop() {
        if (scrollTopRafId !== null) {
            cancelAnimationFrame(scrollTopRafId);
            scrollTopRafId = null;
        }

        const startY = window.scrollY || window.pageYOffset;
        if (startY <= 2) return;

        const duration = Math.min(920, Math.max(580, startY * 0.45));
        let startTime = null;

        const htmlEl = document.documentElement;
        const previousBehavior = htmlEl.style.scrollBehavior;
        htmlEl.style.scrollBehavior = 'auto';

        const stopOnManualScroll = () => {
            if (scrollTopRafId !== null) {
                cancelAnimationFrame(scrollTopRafId);
                scrollTopRafId = null;
            }
            htmlEl.style.scrollBehavior = previousBehavior;
            removeInterruptListeners();
        };

        const removeInterruptListeners = () => {
            window.removeEventListener('wheel', stopOnManualScroll);
            window.removeEventListener('touchstart', stopOnManualScroll);
        };

        window.addEventListener('wheel', stopOnManualScroll, { passive: true });
        window.addEventListener('touchstart', stopOnManualScroll, { passive: true });

        function frame(timestamp) {
            if (startTime === null) startTime = timestamp;
            const elapsed = timestamp - startTime;
            const progress = Math.min(elapsed / duration, 1);
            const eased = easeInOutCubic(progress);

            window.scrollTo(0, startY * (1 - eased));

            if (progress < 1) {
                scrollTopRafId = requestAnimationFrame(frame);
            } else {
                scrollTopRafId = null;
                htmlEl.style.scrollBehavior = previousBehavior;
                removeInterruptListeners();
            }
        }

        scrollTopRafId = requestAnimationFrame(frame);
    }
})();