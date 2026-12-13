const express = require('express');
const router = express.Router();
const db = require('../config/database');
const { authenticate } = require('../middleware/auth');
const { validate, addToCartSchema, updateCartSchema } = require('../middleware/validators');

// All cart routes require authentication
router.use(authenticate);

// GET /api/cart - Get user's cart
router.get('/', async (req, res) => {
  try {
    const cart = await db.query('SELECT id FROM carts WHERE user_id = $1', [req.user.id]);

    if (cart.rows.length === 0) {
      return res.json({ items: [], total: 0 });
    }

    const items = await db.query(
      `SELECT ci.id, ci.product_id, ci.quantity, p.name, p.price, p.image,
              (ci.quantity * p.price) AS subtotal
       FROM cart_items ci
       JOIN products p ON ci.product_id = p.id
       WHERE ci.cart_id = $1`,
      [cart.rows[0].id]
    );

    const total = items.rows.reduce((sum, item) => sum + parseFloat(item.subtotal), 0);

    res.json({ items: items.rows, total });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch cart' });
  }
});

// POST /api/cart - Add item to cart
router.post('/', validate(addToCartSchema), async (req, res) => {
  try {
    const { productId, quantity } = req.body;

    // Check product exists and has stock
    const product = await db.query('SELECT * FROM products WHERE id = $1', [productId]);
    if (product.rows.length === 0) {
      return res.status(404).json({ error: 'Product not found' });
    }
    if (product.rows[0].stock < quantity) {
      return res.status(400).json({ error: `Only ${product.rows[0].stock} items in stock` });
    }

    // Get or create cart
    let cart = await db.query('SELECT id FROM carts WHERE user_id = $1', [req.user.id]);
    if (cart.rows.length === 0) {
      cart = await db.query('INSERT INTO carts (user_id) VALUES ($1) RETURNING id', [req.user.id]);
    }
    const cartId = cart.rows[0].id;

    // Add or update cart item
    await db.query(
      `INSERT INTO cart_items (cart_id, product_id, quantity)
       VALUES ($1, $2, $3)
       ON CONFLICT (cart_id, product_id)
       DO UPDATE SET quantity = cart_items.quantity + $3`,
      [cartId, productId, quantity]
    );

    // Return updated cart
    const items = await db.query(
      `SELECT ci.id, ci.product_id, ci.quantity, p.name, p.price, p.image,
              (ci.quantity * p.price) AS subtotal
       FROM cart_items ci
       JOIN products p ON ci.product_id = p.id
       WHERE ci.cart_id = $1`,
      [cartId]
    );

    const total = items.rows.reduce((sum, item) => sum + parseFloat(item.subtotal), 0);

    res.json({ message: 'Item added to cart', items: items.rows, total });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to add to cart' });
  }
});

// PUT /api/cart/:productId - Update item quantity
router.put('/:productId', validate(updateCartSchema), async (req, res) => {
  try {
    const { quantity } = req.body;

    // Check stock
    const product = await db.query('SELECT stock FROM products WHERE id = $1', [req.params.productId]);
    if (product.rows.length > 0 && product.rows[0].stock < quantity) {
      return res.status(400).json({ error: `Only ${product.rows[0].stock} items in stock` });
    }

    const cart = await db.query('SELECT id FROM carts WHERE user_id = $1', [req.user.id]);
    if (cart.rows.length === 0) {
      return res.status(404).json({ error: 'Cart not found' });
    }

    const result = await db.query(
      `UPDATE cart_items SET quantity = $1
       WHERE cart_id = $2 AND product_id = $3 RETURNING *`,
      [quantity, cart.rows[0].id, req.params.productId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Item not in cart' });
    }

    res.json({ message: 'Cart updated' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to update cart' });
  }
});

// DELETE /api/cart/:productId - Remove item from cart
router.delete('/:productId', async (req, res) => {
  try {
    const cart = await db.query('SELECT id FROM carts WHERE user_id = $1', [req.user.id]);
    if (cart.rows.length === 0) {
      return res.status(404).json({ error: 'Cart not found' });
    }

    await db.query(
      'DELETE FROM cart_items WHERE cart_id = $1 AND product_id = $2',
      [cart.rows[0].id, req.params.productId]
    );

    res.json({ message: 'Item removed from cart' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to remove item' });
  }
});

// DELETE /api/cart - Clear entire cart
router.delete('/', async (req, res) => {
  try {
    const cart = await db.query('SELECT id FROM carts WHERE user_id = $1', [req.user.id]);
    if (cart.rows.length > 0) {
      await db.query('DELETE FROM cart_items WHERE cart_id = $1', [cart.rows[0].id]);
    }

    res.json({ message: 'Cart cleared' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to clear cart' });
  }
});

module.exports = router;
