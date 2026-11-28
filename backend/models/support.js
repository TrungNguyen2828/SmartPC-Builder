const mongoose = require('mongoose');

const supportSchema = new mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null
    },
    customerName: {
        type: String,
        required: true
    },
    customerEmail: {
        type: String,
        required: true
    },
    orderId: {
        type: String,
        default: ''
    },
    productId: {
        type: String,
        default: ''
    },
    productName: {
        type: String,
        default: ''
    },
    source: {
        type: String,
        enum: ['Home Chat', 'Order Inquiry', 'Product Consultation'],
        default: 'Home Chat'
    },
    subject: {
        type: String,
        required: true
    },
    message: {
        type: String,
        required: true
    },
    status: {
        type: String,
        enum: ['Open', 'Replied', 'Resolved'],
        default: 'Open'
    },
    adminReply: {
        type: String,
        default: ''
    },
    repliedBy: {
        type: String,
        default: ''
    },
    repliedAt: {
        type: Date,
        default: null
    }
}, {
    timestamps: true
});

module.exports = mongoose.model('SupportTicket', supportSchema, 'support_tickets');