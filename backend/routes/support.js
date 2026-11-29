const express = require('express');
const router = express.Router();
const SupportTicket = require('../models/support');
const { sendAdminSupportAlert, sendCustomerReplyEmail } = require('../utils/mailer');

// 1. POST: Customer sends a message (Home Chat, Order Inquiry, or Product Consultation)
router.post('/', async (req, res) => {
    try {
        const {
            userId,
            customerName,
            customerEmail,
            orderId,
            productId,
            productName,
            source,
            subject,
            message
        } = req.body;

        if (!customerName || !customerEmail || !subject || !message) {
            return res.status(400).json({ message: 'Please fill in all required fields.' });
        }

        const validSources = ['Home Chat', 'Order Inquiry', 'Product Consultation'];
        const normalizedSource = validSources.includes(source) ? source : 'Home Chat';

        const newTicket = new SupportTicket({
            user: userId || null,
            customerName: customerName.trim(),
            customerEmail: customerEmail.trim().toLowerCase(),
            orderId: (orderId || '').trim(),
            productId: (productId || '').trim(),
            productName: (productName || '').trim(),
            source: normalizedSource,
            subject: subject.trim(),
            message: message.trim(),
            status: 'Open'
        });

        const savedTicket = await newTicket.save();
        const emailSent = await sendAdminSupportAlert(savedTicket);

        res.status(201).json({
            message: 'Your inquiry has been sent! Our specialist team will respond shortly.',
            emailSent,
            ticket: savedTicket
        });
    } catch (error) {
        console.error('Error creating support ticket:', error);
        res.status(500).json({ message: 'Failed to send support message.' });
    }
});

// 2. GET: Fetch all support tickets (For Admin & Staff Dashboard)
router.get('/', async (req, res) => {
    try {
        const tickets = await SupportTicket.find({}).sort({ createdAt: -1 });
        res.status(200).json(tickets);
    } catch (error) {
        console.error('Error fetching support tickets:', error);
        res.status(500).json({ message: 'Failed to fetch support tickets.' });
    }
});

// 3. GET: Fetch tickets by customer email (For Home Chat History & Profile)
router.get('/user/:email', async (req, res) => {
    try {
        const email = req.params.email.trim().toLowerCase();
        const tickets = await SupportTicket.find({ customerEmail: email }).sort({ createdAt: -1 });
        res.status(200).json(tickets);
    } catch (error) {
        console.error('Error fetching user support history:', error);
        res.status(500).json({ message: 'Failed to load your support history.' });
    }
});

// 4. PUT: Admin or Staff replies to a ticket
router.put('/:id/reply', async (req, res) => {
    try {
        const { adminReply, status, repliedBy } = req.body;

        if (!adminReply || !adminReply.trim()) {
            return res.status(400).json({ message: 'Reply message cannot be empty.' });
        }

        const ticket = await SupportTicket.findById(req.params.id);
        if (!ticket) {
            return res.status(404).json({ message: 'Support ticket not found.' });
        }

        ticket.adminReply = adminReply.trim();
        ticket.status = status === 'Resolved' ? 'Resolved' : 'Replied';
        ticket.repliedBy = repliedBy || 'Support Team';
        ticket.repliedAt = new Date();

        const updatedTicket = await ticket.save();
        await sendCustomerReplyEmail(updatedTicket);

        res.status(200).json({
            message: 'Reply sent and saved successfully!',
            ticket: updatedTicket
        });
    } catch (error) {
        console.error('Error replying to ticket:', error);
        res.status(500).json({ message: 'Failed to send reply.' });
    }
});
// ==========================================
// DELETE SUPPORT TICKET (STRICTLY ADMIN ONLY)
// ==========================================
router.delete('/:id', async (req, res) => {
    try {
        const requesterRole = String(
            req.query.requesterRole ||
            (req.body && req.body.requesterRole) ||
            req.headers['x-user-role'] ||
            ''
        ).toLowerCase().trim();

        if (requesterRole !== 'admin') {
            return res.status(403).json({
                message: 'Access denied. Only Administrators are permitted to delete support tickets.'
            });
        }

        const mongooseRef = require('mongoose');
        if (!mongooseRef.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ message: 'Invalid support ticket ID.' });
        }

        const SupportModel =
            mongooseRef.models.Support ||
            mongooseRef.models.support ||
            mongooseRef.models.SupportTicket ||
            mongooseRef.models.Ticket ||
            Object.values(mongooseRef.models).find(m => m.schema && m.schema.path('adminReply'));

        if (!SupportModel) {
            return res.status(500).json({ message: 'Support model is not initialized.' });
        }

        const deletedTicket = await SupportModel.findByIdAndDelete(req.params.id);
        if (!deletedTicket) {
            return res.status(404).json({ message: 'Support ticket not found.' });
        }

        res.status(200).json({
            message: 'Support ticket has been permanently deleted.'
        });
    } catch (error) {
        console.error('Error deleting support ticket:', error);
        res.status(500).json({ message: 'Server error while deleting support ticket.' });
    }
});
module.exports = router;