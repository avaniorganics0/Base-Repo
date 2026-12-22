const express = require('express');
const router = express.Router();
const path = require('path');
const db = require('../config/database');
const { authenticate, isAdmin } = require('../middleware/auth');
const upload = require('../middleware/upload');
const { validate, productSchema, updateProductSchema } = require('../middleware/validators');

async function saveUploadedImage(file) {
  const uniqueName = Date.now() + '-' + Math.round(Math.random() * 1e9);
  const ext = path.extname(file.originalname) || '.jpg';
  const filename = uniqueName + ext;

  await db.query(
    `INSERT INTO uploaded_files (filename, mimetype, data)
     VALUES ($1, $2, $3)`,
    [filename, file.mimetype, file.buffer]
  );

  return `/uploads/${filename}`;
}

async function deleteUploadedImage(imageUrl) {
  if (!imageUrl || !imageUrl.startsWith('/uploads/')) return;
  const filename = path.basename(imageUrl);
  await db.query('DELETE FROM uploaded_files WHERE filename = $1', [filename]);
}

// GET /api/products - Get all products (public)
router.get('/', async (req, res) => {
  try {
    const { category, search, sort } = req.query;

    let query = 'SELECT * FROM products WHERE 1=1';
    const params = [];

    if (category) {
      params.push(category);
      query += ` AND category = $${params.length}`;
    }

    if (search) {
      params.push(`%${search}%`);
      query += ` AND (LOWER(name) LIKE LOWER($${params.length}) OR LOWER(description) LIKE LOWER($${params.length}))`;
    }

    if (sort === 'price_low') {
      query += ' ORDER BY price ASC';
    } else if (sort === 'price_high') {
      query += ' ORDER BY price DESC';
    } else {
      query += ' ORDER BY created_at DESC';
    }

    const result = await db.query(query, params);
    res.json({ count: result.rows.length, products: result.rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch products' });
  }
});

// GET /api/products/:id - Get single product (public)
router.get('/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid product ID' });
    }

    const result = await db.query('SELECT * FROM products WHERE id = $1', [id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Product not found' });
    }

    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch product' });
  }
});

// POST /api/products - Add new product with image (admin only)
router.post('/', authenticate, isAdmin, upload.single('image'), validate(productSchema), async (req, res) => {
  try {
    const { name, description, price, category, stock } = req.body;
    const image = req.file ? await saveUploadedImage(req.file) : '';

    const result = await db.query(
      `INSERT INTO products (name, description, price, category, stock, image)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [name, description || '', price, category, stock || 0, image]
    );

    res.status(201).json({ message: 'Product added successfully', product: result.rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to add product' });
  }
});

// PUT /api/products/:id - Update product (admin only)
router.put('/:id', authenticate, isAdmin, upload.single('image'), validate(updateProductSchema), async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid product ID' });
    }

    const existing = await db.query('SELECT * FROM products WHERE id = $1', [id]);
    if (existing.rows.length === 0) {
      return res.status(404).json({ error: 'Product not found' });
    }

    const oldImage = existing.rows[0].image;
    const fields = { ...req.body };
    if (req.file) {
      fields.image = await saveUploadedImage(req.file);
    }

    const keys = Object.keys(fields);
    if (keys.length === 0) {
      return res.status(400).json({ error: 'At least one field or image is required to update' });
    }

    const values = Object.values(fields);
    const setClause = keys.map((key, i) => `${key} = $${i + 1}`).join(', ');

    values.push(id);
    const result = await db.query(
      `UPDATE products SET ${setClause} WHERE id = $${values.length} RETURNING *`,
      values
    );

    if (req.file && oldImage) {
      await deleteUploadedImage(oldImage);
    }

    res.json({ message: 'Product updated', product: result.rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to update product' });
  }
});

// DELETE /api/products/:id - Delete product (admin only)
router.delete('/:id', authenticate, isAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid product ID' });
    }

    const result = await db.query('DELETE FROM products WHERE id = $1 RETURNING *', [id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Product not found' });
    }

    if (result.rows[0].image) {
      await deleteUploadedImage(result.rows[0].image);
    }

    res.json({ message: 'Product deleted', product: result.rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to delete product' });
  }
});

module.exports = router;
