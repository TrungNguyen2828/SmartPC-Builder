const express = require('express');
const router = express.Router();
const Product = require('../models/product');

// 1. GET ALL PRODUCTS
router.get('/', async (req, res) => {
    try {
        const products = await Product.find({}).sort({ createdAt: -1 });
        res.status(200).json(products);
    } catch (error) {
        console.error('Error fetching products:', error);
        res.status(500).json({ message: 'Failed to fetch products.' });
    }
});

// 2. GET PRODUCTS BY CATEGORY
router.get('/category/:category', async (req, res) => {
    try {
        const categoryParam = req.params.category;
        const products = await Product.find({
            category: { $regex: new RegExp(categoryParam, 'i') }
        }).sort({ createdAt: -1 });
        res.status(200).json(products);
    } catch (error) {
        console.error('Error fetching products by category:', error);
        res.status(500).json({ message: 'Failed to fetch category products.' });
    }
});

// 3. ADD A CUSTOMER REVIEW TO A PRODUCT (Must be before /:id generic routes)
router.post('/:id/reviews', async (req, res) => {
    try {
        const { userId, reviewerName, rating, comment } = req.body;
        const numericRating = Number(rating);

        if (!reviewerName || !reviewerName.trim() || !comment || !comment.trim()) {
            return res.status(400).json({ message: 'Please provide both your name and review comment.' });
        }

        if (!numericRating || numericRating < 1 || numericRating > 5) {
            return res.status(400).json({ message: 'Please select a valid star rating between 1 and 5.' });
        }

        const product = await Product.findById(req.params.id);
        if (!product) {
            return res.status(404).json({ message: 'Product not found.' });
        }

        const newReview = {
            userId: userId || null,
            reviewerName: reviewerName.trim(),
            rating: numericRating,
            comment: comment.trim(),
            createdAt: new Date()
        };

        product.reviews.unshift(newReview);
        const savedProduct = await product.save();

        res.status(201).json({
            message: 'Thank you! Your review has been submitted successfully.',
            reviews: savedProduct.reviews
        });
    } catch (error) {
        console.error('Error adding product review:', error);
        res.status(500).json({ message: 'Failed to submit product review.' });
    }
});

// 4. TOGGLE HOT PRODUCT STATUS (Must be placed BEFORE PUT /:id)
router.put('/:id/hot', async (req, res) => {
    try {
        const product = await Product.findById(req.params.id);
        if (!product) {
            return res.status(404).json({ message: 'Product not found.' });
        }

        product.isHot = !product.isHot;
        const updatedProduct = await product.save();

        res.status(200).json({
            message: `Product marked as ${updatedProduct.isHot ? 'Hot' : 'Standard'}.`,
            product: updatedProduct
        });
    } catch (error) {
        console.error('Error toggling hot status:', error);
        res.status(500).json({ message: 'Failed to update hot status.' });
    }
});

// 5. GET SINGLE PRODUCT BY ID
router.get('/:id', async (req, res) => {
    try {
        const product = await Product.findById(req.params.id);
        if (!product) {
            return res.status(404).json({ message: 'Product not found.' });
        }
        res.status(200).json(product);
    } catch (error) {
        console.error('Error fetching product:', error);
        res.status(500).json({ message: 'Failed to fetch product.' });
    }
});

// 6. CREATE A NEW PRODUCT
router.post('/', async (req, res) => {
    try {
        const {
            name,
            brand,
            category,
            price,
            stock,
            availability,
            leadTime,
            socket,
            ramType,
            wattage,
            image,
            description,
            isHot
        } = req.body;

        const parsedStock = (stock !== undefined && stock !== null && stock !== '')
            ? Math.max(0, Number(stock))
            : 10;

        const parsedWattage = (wattage !== undefined && wattage !== null && wattage !== '')
            ? Math.max(0, Number(wattage))
            : 0;

        const newProduct = new Product({
            name: (name || '').trim(),
            brand: (brand || 'Other').trim(),
            category: (category || '').trim(),
            price: Number(price) || 0,
            stock: parsedStock,
            availability: availability === 'Pre-order' ? 'Pre-order' : 'In Stock',
            leadTime: (leadTime || '1-2 business days').trim(),
            socket: (socket || '').trim().toUpperCase(),
            ramType: (ramType || '').trim().toUpperCase(),
            wattage: parsedWattage,
            image: image || '',
            description: (description || '').trim(),
            isHot: Boolean(isHot)
        });

        const savedProduct = await newProduct.save();
        res.status(201).json({
            message: 'Product added successfully!',
            product: savedProduct
        });
    } catch (error) {
        console.error('Error adding product:', error);
        res.status(500).json({ message: 'Failed to add product.' });
    }
});

// 7. UPDATE AN EXISTING PRODUCT (Preserves existing reviews)
router.put('/:id', async (req, res) => {
    try {
        const {
            name,
            brand,
            category,
            price,
            stock,
            availability,
            leadTime,
            socket,
            ramType,
            wattage,
            image,
            description,
            isHot
        } = req.body;

        const parsedStock = (stock !== undefined && stock !== null && stock !== '')
            ? Math.max(0, Number(stock))
            : 10;

        const parsedWattage = (wattage !== undefined && wattage !== null && wattage !== '')
            ? Math.max(0, Number(wattage))
            : 0;

        const updatedFields = {
            name: (name || '').trim(),
            brand: (brand || 'Other').trim(),
            category: (category || '').trim(),
            price: Number(price) || 0,
            stock: parsedStock,
            availability: availability === 'Pre-order' ? 'Pre-order' : 'In Stock',
            leadTime: (leadTime || '1-2 business days').trim(),
            socket: (socket || '').trim().toUpperCase(),
            ramType: (ramType || '').trim().toUpperCase(),
            wattage: parsedWattage,
            image: image || '',
            description: (description || '').trim(),
            isHot: Boolean(isHot)
        };

        const updatedProduct = await Product.findByIdAndUpdate(
            req.params.id,
            { $set: updatedFields },
            { returnDocument: 'after', runValidators: true }
        );

        if (!updatedProduct) {
            return res.status(404).json({ message: 'Product not found.' });
        }

        res.status(200).json({
            message: 'Product updated successfully!',
            product: updatedProduct
        });
    } catch (error) {
        console.error('Error updating product:', error);
        res.status(500).json({ message: 'Failed to update product.' });
    }
});

// 8. DELETE A PRODUCT
router.delete('/:id', async (req, res) => {
    try {
        const deletedProduct = await Product.findByIdAndDelete(req.params.id);
        if (!deletedProduct) {
            return res.status(404).json({ message: 'Product not found.' });
        }
        res.status(200).json({ message: 'Product deleted successfully!' });
    } catch (error) {
        console.error('Error deleting product:', error);
        res.status(500).json({ message: 'Failed to delete product.' });
    }
});

module.exports = router;