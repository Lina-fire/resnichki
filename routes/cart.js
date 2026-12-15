const express = require('express');
const router = express.Router();
const bcrypt = require('bcrypt');
const pool = require('../config/db');
const { isAuthenticated } = require('../middleware/auth');
router.get('/cart', isAuthenticated, async (req, res) => {
    try {
        const userId = req.session.user.id;
        const result = await pool.query(`
            SELECT ci.id, ci.quantity, p.id AS product_id, p.name,
                   p.price, p.stock_quantity, p.image_url
            FROM cart_items ci
            JOIN products p ON p.id = ci.product_id
            WHERE ci.user_id = $1
            ORDER BY ci.created_at DESC
        `, [userId]);
        const total = result.rows.reduce(
            (sum, item) => sum + Number(item.price) * item.quantity, 0
        );
        res.render('cart', {
            title: 'Корзина',
            items: result.rows,
            total: total.toFixed(2),
            user: req.session.user
        });
    } catch (err) {
        console.error('Ошибка загрузки корзины:', err);
        res.status(500).send('Ошибка сервера');
    }
});
router.post('/cart/add', isAuthenticated, async (req, res) => {
    try {
        const userId = req.session.user.id;
        const { product_id } = req.body;
        const product = await pool.query(
            'SELECT id, stock_quantity FROM products WHERE id = $1 AND stock_quantity > 0',
            [product_id]
        );
        if (product.rows.length === 0) {
            return res.status(400).json({ success: false, message: 'Места закончились' });
        }
        const existing = await pool.query(
            'SELECT id, quantity FROM cart_items WHERE user_id = $1 AND product_id = $2',
            [userId, product_id]
        );
        if (existing.rows.length > 0) {
            const newQty = existing.rows[0].quantity + 1;
            if (newQty > product.rows[0].stock_quantity) {
                return res.status(400).json({ success: false, message: 'Места закончились' });
            }
            await pool.query(
                'UPDATE cart_items SET quantity = $1, updated_at = NOW() WHERE id = $2',
                [newQty, existing.rows[0].id]
            );
        } else {
            await pool.query(
                'INSERT INTO cart_items (user_id, product_id, quantity) VALUES ($1, $2, 1)',
                [userId, product_id]
            );
        }
        return res.json({ success: true, message: 'Товар добавлен в корзину' });
    } catch (err) {
        console.error('Ошибка добавления в корзину:', err);
        return res.status(500).json({ success: false, message: 'Ошибка сервера' });
    }
});
router.post('/cart/update', isAuthenticated, async (req, res) => {
    try {
        const userId = req.session.user.id;
        const { item_id, action } = req.body;
        const item = await pool.query(`
            SELECT ci.id, ci.quantity, p.stock_quantity
            FROM cart_items ci
            JOIN products p ON p.id = ci.product_id
            WHERE ci.id = $1 AND ci.user_id = $2
        `, [item_id, userId]);

        if (item.rows.length === 0) {
            return res.status(404).json({ success: false, message: 'Позиция не найдена' });
        }
        const current = item.rows[0];
        let newQty = current.quantity;

        if (action === 'inc') {
            if (current.quantity + 1 > current.stock_quantity) {
                return res.status(400).json({ success: false, message: 'Места закончились' });
            }
            newQty += 1;
        } else if (action === 'dec') {
            newQty -= 1;
        }
        if (newQty <= 0) {
            await pool.query('DELETE FROM cart_items WHERE id = $1', [item_id]);
            return res.json({ success: true, quantity: 0, message: 'Товар удалён из корзины' });
        }
        await pool.query(
            'UPDATE cart_items SET quantity = $1, updated_at = NOW() WHERE id = $2',
            [newQty, item_id]
        );
        return res.json({ success: true, quantity: newQty });
    } catch (err) {
        console.error('Ошибка обновления корзины:', err);
        return res.status(500).json({ success: false, message: 'Ошибка сервера' });
    }
});
router.post('/cart/checkout', isAuthenticated, async (req, res) => {
    const client = await pool.connect();
    try {
        const userId = req.session.user.id;
        const { password } = req.body;
        if (!password) {
            return res.status(400).json({
                success: false,
                errors: { password: 'Введите пароль для подтверждения' }
            });
        }
        const userRes = await pool.query(
            'SELECT password_hash FROM users WHERE id = $1',
            [userId]
        );
        const isMatch = await bcrypt.compare(password, userRes.rows[0].password_hash);
        if (!isMatch) {
            return res.status(400).json({
                success: false,
                errors: { password: 'Неверный пароль' }
            });
        }
        await client.query('BEGIN');
        const cart = await client.query(`
            SELECT ci.product_id, ci.quantity, p.price, p.stock_quantity, p.name
            FROM cart_items ci
            JOIN products p ON p.id = ci.product_id
            WHERE ci.user_id = $1
            FOR UPDATE OF p
        `, [userId]);
        if (cart.rows.length === 0) {
            await client.query('ROLLBACK');
            return res.status(400).json({ success: false, message: 'Корзина пуста' });
        }
        for (const item of cart.rows) {
            if (item.quantity > item.stock_quantity) {
                await client.query('ROLLBACK');
                return res.status(400).json({
                    success: false,
                    message: `Места закончились на курс «${item.name}»`
                });
            }
        }
        const total = cart.rows.reduce(
            (sum, item) => sum + Number(item.price) * item.quantity, 0
        );
        const orderRes = await client.query(`
            INSERT INTO orders (user_id, status, total_sum)
            VALUES ($1, 'new', $2)
            RETURNING id
        `, [userId, total]);
        const orderId = orderRes.rows[0].id;
        for (const item of cart.rows) {
            // Атомарное списание: если кто-то успел забрать места — rowCount = 0
            const upd = await client.query(`
                UPDATE products
                SET stock_quantity = stock_quantity - $1
                WHERE id = $2 AND stock_quantity >= $1
            `, [item.quantity, item.product_id]);
            if (upd.rowCount === 0) {
                await client.query('ROLLBACK');
                return res.status(400).json({
                    success: false,
                    message: `Места закончились на курс «${item.name}»`
                });
            }
            await client.query(`
                INSERT INTO order_items (order_id, product_id, quantity, price_at_time)
                VALUES ($1, $2, $3, $4)
            `, [orderId, item.product_id, item.quantity, item.price]);
        }
        await client.query('DELETE FROM cart_items WHERE user_id = $1', [userId]);
        await client.query('COMMIT');
        return res.json({
            success: true,
            message: 'Заказ успешно сформирован!',
            redirect: '/profile'
        });
    } catch (err) {
        try { await client.query('ROLLBACK'); } catch (_) {}
        console.error('Ошибка оформления заказа:', err);
        return res.status(500).json({ success: false, message: 'Ошибка сервера' });
    } finally {
        client.release();
    }
});
module.exports = router;