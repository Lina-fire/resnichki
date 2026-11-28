const express = require('express');
const router = express.Router();
const pool = require('../config/db');
function isAuth(req, res, next) {
    if (!req.session.user) return res.redirect('/auth/login');
    next();
}
router.get('/profile', isAuth, async (req, res) => {
    try {
        const userId = req.session.user.id;

        const ordersResult = await pool.query(
            `SELECT o.id, 
                    o.status, 
                    o.total_sum, 
                    o.created_at,
                    o.cancellation_reason, -- <--- ВОТ ЭТА СТРОКА ОЧЕНЬ ВАЖНА
                    COALESCE(SUM(oi.quantity), 0) AS items_count,
                    STRING_AGG(p.name, ', ' ORDER BY p.name) AS product_names
             FROM orders o
             LEFT JOIN order_items oi ON oi.order_id = o.id
             LEFT JOIN products p ON p.id = oi.product_id
             WHERE o.user_id = $1
             GROUP BY o.id
             ORDER BY o.created_at DESC`,
            [userId]
        );

        res.render('profile', {
            title: 'Личный кабинет',
            user: req.session.user,
            orders: ordersResult.rows
        });
    } catch (err) {
        console.error(err);
        res.status(500).send('Ошибка сервера');
    }
});
router.post('/profile/orders/:id/delete', isAuth, async (req, res) => {
    try {
        const userId = req.session.user.id;
        const orderId = req.params.id;
        const check = await pool.query(
            `SELECT id FROM orders
             WHERE id = $1 AND user_id = $2 AND status = 'new'`,
            [orderId, userId]
        );
        if (check.rows.length === 0) {
            return res.status(403).send('Удалить можно только новый заказ');
        }
        await pool.query('DELETE FROM orders WHERE id = $1', [orderId]);
        res.redirect('/profile');
    } catch (err) {
        console.error(err);
        res.status(500).send('Ошибка сервера');
    }
});
module.exports = router;