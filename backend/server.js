require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');

const app = express();
const PORT = 5001;

// Configure CORS to allow Frontend requests
app.use(cors());

// Increase payload limit to handle Base64 image uploads
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// Connect to MongoDB
mongoose.connect('mongodb://127.0.0.1:27017/SmartPC_Builder')
    .then(() => console.log('MongoDB connected successfully to SmartPC_Builder!'))
    .catch(err => console.error('MongoDB connection error:', err));

// Health Check Route
app.get('/', (req, res) => {
    res.send('Backend server is running perfectly on port 5001!');
});

// Load API Routes
const userRoute = require('./routes/user');
const productRoute = require('./routes/product');
const orderRoute = require('./routes/order');
const supportRoute = require('./routes/support');

// Mount Routes
app.use('/api/users', userRoute);
app.use('/api/products', productRoute);
app.use('/api/orders', orderRoute);
app.use('/api/support', supportRoute);

// 404 JSON Fallback Handler
app.use((req, res) => {
    console.log(`WARNING: Frontend called invalid route: ${req.method} ${req.url}`);
    res.status(404).json({ message: 'API route not found on the server!' });
});

app.listen(PORT, () => {
    console.log(`Server is running flawlessly on port ${PORT}`);
});