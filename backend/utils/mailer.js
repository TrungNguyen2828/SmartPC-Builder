const nodemailer = require('nodemailer');

function createTransporter() {
    if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
        return null;
    }

    return nodemailer.createTransport({
        service: 'gmail',
        auth: {
            user: process.env.EMAIL_USER,
            pass: process.env.EMAIL_PASS
        }
    });
}

// Send an email alert to Admin whenever a customer submits a chat or order inquiry
async function sendAdminSupportAlert(ticket) {
    const transporter = createTransporter();
    const adminRecipient = process.env.ADMIN_EMAIL || process.env.EMAIL_USER;

    if (!transporter || !adminRecipient) {
        console.warn('[Mailer] Skipped admin email: EMAIL_USER or EMAIL_PASS not configured in .env');
        return false;
    }

    const orderLine = ticket.orderId
        ? `<p><strong>Related Order ID:</strong> #${ticket.orderId}</p>`
        : '';

    const mailOptions = {
        from: `"SmartPC Builder Support" <${process.env.EMAIL_USER}>`,
        to: adminRecipient,
        replyTo: ticket.customerEmail,
        subject: `[SmartPC Support - ${ticket.source}] ${ticket.subject}`,
        html: `
            <h2>New Customer Support Message</h2>
            <p><strong>Source:</strong> ${ticket.source}</p>
            <p><strong>Customer Name:</strong> ${ticket.customerName}</p>
            <p><strong>Customer Email:</strong> ${ticket.customerEmail}</p>
            ${orderLine}
            <p><strong>Subject:</strong> ${ticket.subject}</p>
            <hr>
            <p><strong>Message:</strong></p>
            <p>${ticket.message}</p>
            <hr>
            <p>Log in to the SmartPC Admin Dashboard to reply to this ticket.</p>
        `
    };

    try {
        await transporter.sendMail(mailOptions);
        return true;
    } catch (error) {
        console.error('[Mailer] Failed to send admin alert email:', error.message);
        return false;
    }
}

// Send an email notification to the customer when Admin or Staff replies
async function sendCustomerReplyEmail(ticket) {
    const transporter = createTransporter();

    if (!transporter || !ticket.customerEmail) {
        return false;
    }

    const mailOptions = {
        from: `"SmartPC Builder Support" <${process.env.EMAIL_USER}>`,
        to: ticket.customerEmail,
        subject: `Re: ${ticket.subject} - SmartPC Builder Support`,
        html: `
            <h2>Hello ${ticket.customerName},</h2>
            <p>Our support team has replied to your inquiry:</p>
            <blockquote>${ticket.adminReply}</blockquote>
            <p><strong>Ticket Status:</strong> ${ticket.status}</p>
            <p>Thank you for choosing SmartPC Builder.</p>
        `
    };

    try {
        await transporter.sendMail(mailOptions);
        return true;
    } catch (error) {
        console.error('[Mailer] Failed to send customer reply email:', error.message);
        return false;
    }
}

module.exports = {
    sendAdminSupportAlert,
    sendCustomerReplyEmail
};