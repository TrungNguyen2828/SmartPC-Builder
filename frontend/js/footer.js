// Interactive Policy Popups for Global Storefront Footer
document.addEventListener('DOMContentLoaded', () => {
    bindFooterPolicyModals();
});

function bindFooterPolicyModals() {
    const POLICY_CONTENT = {
        deposit: {
            type: 'info',
            title: '30% QR Deposit Policy',
            message: '• Standard orders under $1,000 support both Cash on Delivery (COD) and 100% QR Bank Transfer.\n• High-value custom builds and orders of $1,000 or above require a mandatory 30% upfront deposit via QR Bank Transfer.\n• Every QR transfer generates a unique SPC reference code saved directly to your order receipt.'
        },
        warranty: {
            type: 'success',
            title: '36-Month Official Warranty',
            message: '• Every processor, motherboard, memory kit, graphics card, and power supply sold by SmartPC Builder is 100% brand-new and genuine.\n• Components include up to 36 months of official manufacturer warranty.\n• 1-to-1 hardware replacement applies within the first 30 days for verified manufacturer defects.'
        },
        shipping: {
            type: 'info',
            title: 'Shipping & Free Cancellation',
            message: '• In-Stock hardware ships within 1–2 business days; Pre-order components ship within 5–7 business days.\n• Customers can cancel orders free of charge from the Profile page while the order status is "Pending".\n• Any QR deposit paid on a cancelled Pending order is automatically queued for refund within 3–5 business days.'
        }
    };

    document.querySelectorAll('[data-footer-policy]').forEach(link => {
        link.addEventListener('click', (event) => {
            event.preventDefault();
            const key = link.getAttribute('data-footer-policy');
            const policy = POLICY_CONTENT[key];
            if (!policy || !window.SmartNotify) return;

            window.SmartNotify.modal({
                type: policy.type,
                title: policy.title,
                message: policy.message,
                buttonText: 'Understood'
            });
        });
    });
}