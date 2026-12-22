const express = require('express');
const router = express.Router();
const db = require('../config/database');
const { authenticate, isAdmin } = require('../middleware/auth');
const { validate, placeOrderSchema } = require('../middleware/validators');

// All order routes require authentication
router.use(authenticate);

// POST /api/orders - Place order from cart
router.post('/', validate(placeOrderSchema), async (req, res) => {
  const client = await db.connect();

  try {
    await client.query('BEGIN');

    const { shippingAddress, paymentMethod } = req.body;

    // Get user's cart
    const cart = await client.query('SELECT id FROM carts WHERE user_id = $1', [req.user.id]);
    if (cart.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Cart is empty' });
    }

    const cartId = cart.rows[0].id;

    // Get cart items with product info
    const items = await client.query(
      `SELECT ci.product_id, ci.quantity, p.name, p.price, p.stock,
              (ci.quantity * p.price) AS subtotal
       FROM cart_items ci
       JOIN products p ON ci.product_id = p.id
       WHERE ci.cart_id = $1`,
      [cartId]
    );

    if (items.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Cart is empty' });
    }

    // Check stock for all items
    for (const item of items.rows) {
      if (item.stock < item.quantity) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: `Insufficient stock for ${item.name}` });
      }
    }

    // Calculate total
    const total = items.rows.reduce((sum, item) => sum + parseFloat(item.subtotal), 0);

    // Create order
    const order = await client.query(
      `INSERT INTO orders (user_id, total, shipping_address, payment_method)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [req.user.id, total, shippingAddress, paymentMethod || 'cod']
    );

    const orderId = order.rows[0].id;

    // Create order items and reduce stock
    for (const item of items.rows) {
      await client.query(
        `INSERT INTO order_items (order_id, product_id, name, price, quantity, subtotal)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [orderId, item.product_id, item.name, item.price, item.quantity, item.subtotal]
      );

      await client.query(
        'UPDATE products SET stock = stock - $1 WHERE id = $2',
        [item.quantity, item.product_id]
      );
    }

    // Clear cart
    await client.query('DELETE FROM cart_items WHERE cart_id = $1', [cartId]);

    await client.query('COMMIT');

    // Return order with items
    const orderItems = await db.query(
      'SELECT * FROM order_items WHERE order_id = $1',
      [orderId]
    );

    res.status(201).json({
      message: 'Order placed successfully',
      order: { ...order.rows[0], items: orderItems.rows },
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error(err);
    res.status(500).json({ error: 'Failed to place order' });
  } finally {
    client.release();
  }
});

// GET /api/orders - Get user's orders
router.get('/', async (req, res) => {
  try {
    const orders = await db.query(
      'SELECT * FROM orders WHERE user_id = $1 ORDER BY created_at DESC',
      [req.user.id]
    );

    // Attach items to each order
    for (const order of orders.rows) {
      const items = await db.query(
        'SELECT * FROM order_items WHERE order_id = $1',
        [order.id]
      );
      order.items = items.rows;
    }

    res.json({ count: orders.rows.length, orders: orders.rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch orders' });
  }
});

// GET /api/orders/admin/all - Get all store orders (admin only)
router.get('/admin/all', isAdmin, async (req, res) => {
  try {
    const orders = await db.query(`
      SELECT o.*, u.name AS customer_name, u.email AS customer_email, u.phone AS customer_phone
      FROM orders o
      JOIN users u ON o.user_id = u.id
      ORDER BY o.created_at DESC
    `);

    for (const order of orders.rows) {
      const items = await db.query(
        'SELECT * FROM order_items WHERE order_id = $1',
        [order.id]
      );
      order.items = items.rows;
    }

    res.json({ count: orders.rows.length, orders: orders.rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch all orders' });
  }
});

// GET /api/orders/:id - Get single order
router.get('/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid order ID' });
    }

    const order = await db.query(
      'SELECT * FROM orders WHERE id = $1 AND user_id = $2',
      [id, req.user.id]
    );

    if (order.rows.length === 0) {
      return res.status(404).json({ error: 'Order not found' });
    }

    const items = await db.query(
      'SELECT * FROM order_items WHERE order_id = $1',
      [id]
    );

    res.json({ ...order.rows[0], items: items.rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch order' });
  }
});

// PUT /api/orders/:id/cancel - Cancel order
router.put('/:id/cancel', async (req, res) => {
  const client = await db.connect();

  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid order ID' });
    }

    await client.query('BEGIN');

    const order = await client.query(
      'SELECT * FROM orders WHERE id = $1 AND user_id = $2',
      [id, req.user.id]
    );

    if (order.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Order not found' });
    }

    if (order.rows[0].status !== 'placed') {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: `Cannot cancel order with status: ${order.rows[0].status}` });
    }

    // Restore stock
    const items = await client.query(
      'SELECT product_id, quantity FROM order_items WHERE order_id = $1',
      [id]
    );

    for (const item of items.rows) {
      if (item.product_id) {
        await client.query(
          'UPDATE products SET stock = stock + $1 WHERE id = $2',
          [item.quantity, item.product_id]
        );
      }
    }

    // Update order status
    await client.query(
      "UPDATE orders SET status = 'cancelled' WHERE id = $1",
      [id]
    );

    await client.query('COMMIT');

    res.json({ message: 'Order cancelled' });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error(err);
    res.status(500).json({ error: 'Failed to cancel order' });
  } finally {
    client.release();
  }
});

// PUT /api/orders/:id/status - Update order status (admin only)
router.put('/:id/status', isAdmin, async (req, res) => {
  const client = await db.connect();

  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid order ID' });
    }

    const { status } = req.body;
    const allowed = ['placed', 'processing', 'shipped', 'delivered', 'cancelled'];
    if (!allowed.includes(status)) {
      return res.status(400).json({ error: `Status must be one of: ${allowed.join(', ')}` });
    }

    await client.query('BEGIN');

    const existing = await client.query('SELECT * FROM orders WHERE id = $1', [id]);
    if (existing.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Order not found' });
    }

    const currentStatus = existing.rows[0].status;
    if (currentStatus === 'cancelled' && status !== 'cancelled') {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Cannot reopen a cancelled order' });
    }

    // Restore product stock when transitioning a live order to cancelled
    if (currentStatus !== 'cancelled' && status === 'cancelled') {
      const items = await client.query(
        'SELECT product_id, quantity FROM order_items WHERE order_id = $1',
        [id]
      );
      for (const item of items.rows) {
        if (item.product_id) {
          await client.query(
            'UPDATE products SET stock = stock + $1 WHERE id = $2',
            [item.quantity, item.product_id]
          );
        }
      }
    }

    const result = await client.query(
      'UPDATE orders SET status = $1 WHERE id = $2 RETURNING *',
      [status, id]
    );

    await client.query('COMMIT');
    res.json({ message: 'Order status updated', order: result.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error(err);
    res.status(500).json({ error: 'Failed to update order status' });
  } finally {
    client.release();
  }
});

module.exports = router;
