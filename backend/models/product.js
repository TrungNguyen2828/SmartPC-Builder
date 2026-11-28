const mongoose = require('mongoose');

const reviewSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null
    },
    reviewerName: {
        type: String,
        required: true,
        trim: true
    },
    rating: {
        type: Number,
        required: true,
        min: 1,
        max: 5
    },
    comment: {
        type: String,
        required: true,
        trim: true
    },
    createdAt: {
        type: Date,
        default: Date.now
    }
});

const productSchema = new mongoose.Schema({
    name: {
        type: String,
        required: true,
        trim: true
    },
    brand: {
        type: String,
        default: 'Other',
        trim: true
    },
    category: {
        type: String,
        required: true,
        trim: true
    },
    price: {
        type: Number,
        required: true,
        default: 0,
        min: 0
    },
    stock: {
        type: Number,
        default: 10,
        min: 0
    },
    availability: {
        type: String,
        enum: ['In Stock', 'Pre-order'],
        default: 'In Stock'
    },
    leadTime: {
        type: String,
        default: '1-2 business days',
        trim: true
    },
    socket: {
        type: String,
        default: '',
        trim: true
    },
    ramType: {
        type: String,
        default: '',
        trim: true
    },
    wattage: {
        type: Number,
        default: 0,
        min: 0
    },
    image: {
        type: String,
        default: ''
    },
    description: {
        type: String,
        default: ''
    },
    isHot: {
        type: Boolean,
        default: false
    },
    reviews: {
        type: [reviewSchema],
        default: []
    }
}, {
    timestamps: true
});

module.exports = mongoose.model('Product', productSchema);