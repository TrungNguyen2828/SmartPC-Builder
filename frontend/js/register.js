document.addEventListener('DOMContentLoaded', () => {
    const registerForm = document.getElementById('registerForm');
    const fullnameInput = document.getElementById('fullname');
    const emailInput = document.getElementById('email');
    const phoneInput = document.getElementById('phone');
    const addressInput = document.getElementById('address');
    const passwordInput = document.getElementById('password');
    const confirmPasswordInput = document.getElementById('confirmPassword');
    const errorMessage = document.getElementById('error-message');
    const togglePassword = document.getElementById('togglePassword');
    const toggleConfirmPassword = document.getElementById('toggleConfirmPassword');

    if (togglePassword) {
        togglePassword.addEventListener('click', function () {
            const newType = passwordInput.getAttribute('type') === 'password' ? 'text' : 'password';
            passwordInput.setAttribute('type', newType);
            this.classList.toggle('fa-eye');
            this.classList.toggle('fa-eye-slash');
        });
    }

    if (toggleConfirmPassword) {
        toggleConfirmPassword.addEventListener('click', function () {
            const newType = confirmPasswordInput.getAttribute('type') === 'password' ? 'text' : 'password';
            confirmPasswordInput.setAttribute('type', newType);
            this.classList.toggle('fa-eye');
            this.classList.toggle('fa-eye-slash');
        });
    }

    if (!registerForm) return;

    registerForm.addEventListener('submit', async (event) => {
        event.preventDefault();

        const fullname = fullnameInput.value.trim();
        const email = emailInput.value.trim();
        const phone = phoneInput.value.trim();
        const address = addressInput.value.trim();
        const password = passwordInput.value.trim();
        const confirmPassword = confirmPasswordInput.value.trim();

        if (password !== confirmPassword) {
            const mismatchMsg = 'Passwords do not match. Please try again.';
            errorMessage.textContent = mismatchMsg;
            errorMessage.style.display = 'block';
            SmartNotify.toast(mismatchMsg, 'warning', 'Password Mismatch');
            return;
        }

        errorMessage.style.display = 'none';

        try {
            const response = await fetch('http://localhost:5001/api/users/register', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ fullname, email, phone, address, password })
            });

            const data = await response.json();

            if (response.ok) {
                await SmartNotify.modal({
                    type: 'success',
                    title: 'Account Created!',
                    message: 'Welcome to SmartPC Builder! Your account has been registered successfully.',
                    buttonText: 'Proceed to Login'
                });
                window.location.href = 'login.html';
            } else {
                const errMsg = data.message || 'Registration failed. Please try again.';
                errorMessage.textContent = errMsg;
                errorMessage.style.display = 'block';
                SmartNotify.toast(errMsg, 'error', 'Registration Failed');
            }
        } catch (error) {
            console.error('Server connection error:', error);
            const netMsg = 'Cannot connect to the server. Please ensure the backend is running.';
            errorMessage.textContent = netMsg;
            errorMessage.style.display = 'block';
            SmartNotify.toast(netMsg, 'error', 'Connection Error');
        }
    });
});