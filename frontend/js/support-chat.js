document.addEventListener('DOMContentLoaded', () => {
    initGlobalSupportChat();
});

function escapeChatHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function prefillSupportUserFields() {
    const currentUser = JSON.parse(localStorage.getItem('currentUser') || 'null');
    const nameInput = document.getElementById('chat-name');
    const emailInput = document.getElementById('chat-email');

    if (currentUser) {
        if (nameInput && !nameInput.value.trim()) {
            nameInput.value = currentUser.fullname || currentUser.username || '';
        }
        if (emailInput && !emailInput.value.trim()) {
            emailInput.value = currentUser.email || '';
        }
    }
}

function initGlobalSupportChat() {
    const launcherBtn = document.getElementById('chatLauncherBtn');
    const chatPanel = document.getElementById('chatWidgetPanel');
    const closeBtn = document.getElementById('closeChatBtn');
    const chatForm = document.getElementById('homeChatForm');
    const tabButtons = document.querySelectorAll('.chat-tab-btn');

    if (!launcherBtn || !chatPanel) return;

    prefillSupportUserFields();

    launcherBtn.addEventListener('click', () => {
        chatPanel.classList.toggle('is-open');
        if (chatPanel.classList.contains('is-open')) {
            prefillSupportUserFields();
            loadChatHistory();
        }
    });

    if (closeBtn) {
        closeBtn.addEventListener('click', () => {
            chatPanel.classList.remove('is-open');
        });
    }

    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && chatPanel.classList.contains('is-open')) {
            chatPanel.classList.remove('is-open');
        }
    });

    tabButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            const targetId = btn.getAttribute('data-chat-tab');
            tabButtons.forEach(b => b.classList.remove('active-tab'));
            document.querySelectorAll('.chat-tab-content').forEach(c => c.classList.remove('active-content'));

            btn.classList.add('active-tab');
            const targetEl = document.getElementById(targetId);
            if (targetEl) targetEl.classList.add('active-content');

            if (targetId === 'chat-tab-history') {
                loadChatHistory();
            }
        });
    });

    if (chatForm) {
        chatForm.addEventListener('submit', async (event) => {
            event.preventDefault();
            await submitSupportChatMessage();
        });
    }
}

async function submitSupportChatMessage() {
    const submitBtn = document.getElementById('sendChatBtn');
    const currentUser = JSON.parse(localStorage.getItem('currentUser') || 'null');

    const payload = {
        userId: currentUser ? (currentUser._id || currentUser.id) : null,
        customerName: document.getElementById('chat-name').value.trim(),
        customerEmail: document.getElementById('chat-email').value.trim(),
        source: 'Home Chat',
        subject: document.getElementById('chat-subject').value.trim(),
        message: document.getElementById('chat-message').value.trim()
    };

    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Sending...';
    }

    try {
        const response = await fetch('http://localhost:5001/api/support', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        const data = await response.json();

        if (response.ok) {
            SmartNotify.toast(data.message || 'Your message has been sent to our support team!', 'success', 'Message Sent');
            document.getElementById('chat-subject').value = '';
            document.getElementById('chat-message').value = '';
            localStorage.setItem('smartpc_support_email', payload.customerEmail);

            const historyTabBtn = document.querySelector('.chat-tab-btn[data-chat-tab="chat-tab-history"]');
            if (historyTabBtn) historyTabBtn.click();
        } else {
            SmartNotify.toast(data.message || 'Could not send message.', 'error', 'Submission Failed');
        }
    } catch (error) {
        console.error('Support chat error:', error);
        SmartNotify.toast('Cannot connect to server. Please ensure the backend is running.', 'error', 'Connection Error');
    } finally {
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.textContent = 'Send Message';
        }
    }
}

async function loadChatHistory() {
    const historyContainer = document.getElementById('chatHistoryList');
    if (!historyContainer) return;

    const currentUser = JSON.parse(localStorage.getItem('currentUser') || 'null');
    const email = (currentUser && currentUser.email) || localStorage.getItem('smartpc_support_email') || '';

    if (!email) {
        historyContainer.innerHTML = '<p class="chat-empty-note">Login or send a message first to view your conversation history.</p>';
        return;
    }

    historyContainer.innerHTML = '<p class="chat-empty-note">Loading messages...</p>';

    try {
        const response = await fetch(`http://localhost:5001/api/support/user/${encodeURIComponent(email)}`);
        const tickets = await response.json();

        if (!response.ok || tickets.length === 0) {
            historyContainer.innerHTML = '<p class="chat-empty-note">No support messages found yet.</p>';
            return;
        }

        historyContainer.innerHTML = tickets.map(ticket => {
            const statusClass = ticket.status === 'Resolved'
                ? 'chat-pill-resolved'
                : (ticket.status === 'Replied' ? 'chat-pill-replied' : 'chat-pill-open');

            const replyBlock = ticket.adminReply
                ? `<div class="chat-admin-reply"><strong>${escapeChatHtml(ticket.repliedBy || 'Admin')}:</strong> ${escapeChatHtml(ticket.adminReply)}</div>`
                : '<p class="chat-empty-note">Waiting for support reply...</p>';

            return `
                <div class="chat-history-item">
                    <div class="chat-history-top">
                        <span class="chat-history-subject">${escapeChatHtml(ticket.subject)}</span>
                        <span class="chat-status-pill ${statusClass}">${escapeChatHtml(ticket.status)}</span>
                    </div>
                    <p class="chat-history-msg">${escapeChatHtml(ticket.message)}</p>
                    ${replyBlock}
                </div>
            `;
        }).join('');
    } catch (error) {
        historyContainer.innerHTML = '<p class="chat-empty-note">Unable to load message history.</p>';
    }
}