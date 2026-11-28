document.addEventListener('DOMContentLoaded', () => {
    const loginForm = document.getElementById('loginForm');
    const emailInput = document.getElementById('email');
    const passwordInput = document.getElementById('password');
    const errorMessage = document.getElementById('error-message');
    const forgotLink = document.getElementById('forgotPasswordLink');

    if (forgotLink) {
        forgotLink.addEventListener('click', (event) => {
            event.preventDefault();
            SmartNotify.modal({
                type: 'info',
                title: 'Password Assistance',
                message: 'Please contact our team via the Support Chat widget on the Home page with your registered email address to reset your password.',
                buttonText: 'Got It'
            });
        });
    }

    if (!loginForm) return;

    loginForm.addEventListener('submit', async (event) => {
        event.preventDefault();

        const email = emailInput.value.trim();
        const password = passwordInput.value.trim();
        const submitBtn = loginForm.querySelector('button[type="submit"]');

        if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.textContent = 'Signing in...';
        }

        try {
            const response = await fetch('http://localhost:5001/api/users/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email, password })
            });

            const data = await response.json();

            if (response.ok) {
                if (errorMessage) errorMessage.style.display = 'none';

                if (!data.user.role) {
                    await SmartNotify.modal({
                        type: 'warning',
                        title: 'Role Property Missing',
                        message: 'Backend did not return a user role. Please restart your Node.js server.',
                        buttonText: 'Continue'
                    });
                }

                localStorage.setItem('currentUser', JSON.stringify(data.user));

                const displayName = data.user.fullname || data.user.username || 'User';
                const userRole = (data.user.role || '').toLowerCase().trim();
                const isDashboardStaff = userRole === 'admin' || userRole === 'staff';

                await SmartNotify.modal({
                    type: 'success',
                    title: 'Login Successful!',
                    message: isDashboardStaff
                        ? `Welcome back, ${displayName} (${userRole.toUpperCase()})! Redirecting you to the Management Dashboard.`
                        : `Welcome back, ${displayName}! You have signed in successfully.`,
                    buttonText: isDashboardStaff ? 'Open Dashboard' : 'Continue to Store'
                });

                window.location.href = isDashboardStaff ? 'admin.html' : 'home.html';
            } else {
                const msg = data.message || 'Invalid email or password.';
                if (errorMessage) {
                    errorMessage.textContent = msg;
                    errorMessage.style.display = 'block';
                }
                SmartNotify.toast(msg, 'error', 'Login Failed');
                passwordInput.value = '';
                passwordInput.focus();
            }
        } catch (error) {
            console.error('Error connecting to server:', error);
            const netMsg = 'Server is not responding. Please check if backend port 5001 is running.';
            if (errorMessage) {
                errorMessage.textContent = netMsg;
                errorMessage.style.display = 'block';
            }
            SmartNotify.toast(netMsg, 'error', 'Connection Error');
        } finally {
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.textContent = 'Log In';
            }
        }
    });
});