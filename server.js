const express = require('express');
const cors = require('cors');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config();

const db = require('./config/database');
const productRoutes = require('./routes/productRoutes');
const userRoutes = require('./routes/userRoutes');
const cartRoutes = require('./routes/cartRoutes');
const orderRoutes = require('./routes/orderRoutes');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve uploaded images from PostgreSQL (serverless-safe), with local fallback
app.get('/uploads/:filename', async (req, res, next) => {
  try {
    const result = await db.query(
      'SELECT mimetype, data FROM uploaded_files WHERE filename = $1',
      [req.params.filename]
    );
    if (result.rows.length > 0) {
      res.set('Content-Type', result.rows[0].mimetype);
      res.set('Cache-Control', 'public, max-age=31536000, immutable');
      return res.send(result.rows[0].data);
    }
    next();
  } catch (err) {
    next(err);
  }
});
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Serve frontend static assets
app.use(express.static(path.join(__dirname, 'public')));

// Dedicated Admin Portal route
app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'admin.html'));
});

// Health check endpoint for cloud hosting
app.get('/health', async (req, res) => {
  try {
    await db.query('SELECT 1');
    res.json({ status: 'ok', database: 'connected' });
  } catch (err) {
    res.status(500).json({ status: 'error', database: 'disconnected' });
  }
});

// API Info route
app.get('/api', (req, res) => {
  res.json({
    name: 'Avani Organics API',
    version: '1.0.0',
    endpoin