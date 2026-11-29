const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const User = require('../models/User');

// ==========================================
// 1. AUTHENTICATION ROUTES (Register & Login)
// ==========================================

router.post('/register', async (req, res) => {
    try {
        const { fullname, email, password, phone, address } = req.body;

        let user = await User.findOne({ email });
        if (user) {
            return res.status(400).json({ message: 'User already exists with this email.' });
        }

        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(password, salt);

        user = new User({
            fullname: fullname,
            email: email,
            password: hashedPassword,
            phone: phone || '',
            address: address || '',
            role: 'customer'
        });

        await user.save();
        res.status(201).json({ message: 'User registered successfully!' });
    } catch (error) {
        console.error('Register Error:', error.message);
        res.status(500).json({ message: 'Internal Server Error' });
    }
});

router.post('/login', async (req, res) => {
    try {
        const { email, password } = req.body;

        const user = await User.findOne({ email });
        if (!user) {
            return res.status(400).json({ message: 'Invalid email or password.' });
        }

        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) {
            return res.status(400).json({ message: 'Invalid email or password.' });
        }

        res.status(200).json({
            message: 'Login successful!',
            user: {
                id: user._id,
                fullname: user.fullname,
                email: user.email,
                role: user.role || 'customer'
            }
        });
    } catch (error) {
        console.error('Login Error:', error.message);
        res.status(500).json({ message: 'Internal Server Error' });
    }
});

// ==========================================
// 2. USER PROFILE ROUTES
// ==========================================

router.get('/profile/:email', async (req, res) => {
    try {
        const user = await User.findOne({ email: req.params.email }).select('-password');
        if (!user) {
            return res.status(404).json({ message: 'User not found.' });
        }

        res.status(200).json(user);
    } catch (err) {
        res.status(500).json({ message: 'Server error', error: err.message });
    }
});

router.put('/profile/:email', async (req, res) => {
    try {
        const { username, phone, address } = req.body;

        const updatedUser = await User.findOneAndUpdate(
            { email: req.params.email },
            {
                $set: {
                    fullname: username,
                    phone: phone,
                    address: address
                }
            },
            { returnDocument: 'after' }
        ).select('-password');

        if (!updatedUser) {
            return res.status(404).json({ message: 'User not found.' });
        }

        res.status(200).json({ message: 'Profile updated successfully!', user: updatedUser });
    } catch (err) {
        res.status(500).json({ message: 'Error updating profile', error: err.message });
    }
});

// ==========================================
// 3. ROLE MANAGEMENT ROUTES (ADMIN ONLY)
// ==========================================

router.get('/', async (req, res) => {
    try {
        const users = await User.find({}, '-password').sort({ createdAt: -1 });
        res.status(200).json(users);
    } catch (error) {
        console.error('Error fetching users:', error);
        res.status(500).json({ message: 'Failed to fetch user accounts.' });
    }
});

router.put('/:id/role', async (req, res) => {
    try {
        const { role, requesterRole } = req.body;
        const allowedRoles = ['customer', 'staff', 'admin'];

        if (requesterRole !== 'admin') {
            return res.status(403).json({ message: 'Only administrators can modify user roles.' });
        }

        if (!allowedRoles.includes(role)) {
            return res.status(400).json({ message: 'Invalid role selected.' });
        }

        const updatedUser = await User.findByIdAndUpdate(
            req.params.id,
            { role },
            { returnDocument: 'after' }
        ).select('-password');

        if (!updatedUser) {
            return res.status(404).json({ message: 'User not found.' });
        }

        res.status(200).json({
            message: `Role updated to "${role}" successfully!`,
            user: updatedUser
        });
    } catch (error) {
        console.error('Error updating role:', error);
        res.status(500).json({ message: 'Server error while updating role.' });
    }
});
// ==========================================
// DELETE USER ACCOUNT (STRICTLY ADMIN ONLY)
// ==========================================
router.delete('/:id', async (req, res) => {
    try {
        const requesterRole = String(
            req.query.requesterRole ||
            (req.body && req.body.requesterRole) ||
            req.headers['x-user-role'] ||
            ''
        ).toLowerCase().trim();

        const requesterId = String(
            req.query.requesterId ||
            (req.body && req.body.requesterId) ||
            ''
        ).trim();

        if (requesterRole !== 'admin') {
            return res.status(403).json({
                message: 'Access denied. Only Administrators are permitted to delete user accounts.'
            });
        }

        if (requesterId && requesterId === String(req.params.id)) {
            return res.status(400).json({
                message: 'You cannot delete your own active Administrator account.'
            });
        }

        const mongooseRef = require('mongoose');
        if (!mongooseRef.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ message: 'Invalid user ID.' });
        }

        const UserModel =
            mongooseRef.models.user ||
            mongooseRef.models.User ||
            require('../models/user');

        const targetUser = await UserModel.findById(req.params.id);
        if (!targetUser) {
            return res.status(404).json({ message: 'User account not found.' });
        }

        if (String(targetUser.role || '').toLowerCase().trim() === 'admin') {
            return res.status(400).json({
                message: 'Cannot directly delete an Administrator account. Please change their role to Staff or Customer first.'
            });
        }

        await UserModel.findByIdAndDelete(req.params.id);

        res.status(200).json({
            message: `Account "${targetUser.fullname || targetUser.email}" has been permanently deleted.`
        });
    } catch (error) {
        console.error('Error deleting user:', error);
        res.status(500).json({ message: 'Server error while deleting user account.' });
    }
});
module.exports = router;