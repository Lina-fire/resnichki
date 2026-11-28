const express = require('express');
const router = express.Router();
const pool = require('../config/db');
function isAdmin(req, res, next) {
    if (!req.session.user) return res.redirect('/auth/login');
    if (req.session.user.role !== 'admin') {
        return res.status(403).send('Доступ запрещён. Вы не администратор.');
    }
    next();
}
function backWithMsg(req, res, msg, type = 'success') {
    const url = req.get('referer') || '/admin/orders';
    const sep = url.includes('?') ? '&' : '?';
    res.redirect(`${url}${sep}msg=${encodeURIComponent(msg)}&type=${type}`);
}
router.get('/admin/orders', isAdmin, async (req, res) => {
    try {
        const { status } = req.query;
        const allowed = ['new', 'confirmed', 'cancelled'];

        let query = `
            SELECT o.id, o.status, o.total_sum, o.created_at, o.cancellation_reason,
                   u.name || ' ' || u.surname || ' ' || COALESCE(u.patronymic, '') AS customer_name,
                   u.email AS customer_email,
                   COALESCE(SUM(oi.quantity), 0) AS items_count
            FROM orders o
            JOIN users u ON o.user_id = u.id
            LEFT JOIN order_items oi ON oi.order_id = o.id
        `;
        const params = [];

        if (status && allowed.includes(status)) {
            query += ` WHERE o.status = $1`;
            params.push(status);
        }
        query += ` GROUP BY o.id, u.name, u.surname, u.patronymic, u.email
                   ORDER BY o.created_at DESC`;

        const result = await pool.query(query, params);
        res.render('admin/orders', {
            title: 'Управление заказами',
            orders: result.rows,
            currentStatus: status || '',
            msg: req.query.msg || null,
            msgType: req.query.type || 'success',
            user: req.session.user
        });
    } catch (err) {
        console.error(err);
        res.status(500).send('Ошибка сервера');
    }
});
router.post('/admin/orders/:id/confirm', isAdmin, async (req, res) => {
    try {
        const r = await pool.query(
            `UPDATE orders SET status = 'confirmed'
             WHERE id = $1 AND status = 'new'`,
            [req.params.id]
        );
        if (r.rowCount === 0) {
            return backWithMsg(req, res, 'Подтвердить можно только новый заказ', 'danger');
        }
        backWithMsg(req, res, 'Заказ подтверждён');
    } catch (err) {
        console.error(err);
        backWithMsg(req, res, 'Ошибка сервера', 'danger');
    }
});
router.post('/admin/orders/:id/cancel', isAdmin, async (req, res) => {
    try {
        const reason = (req.body.reason || '').trim();
        if (!reason) {
            return backWithMsg(req, res, 'Укажите причину отмены', 'danger');
        }
        const r = await pool.query(
            `UPDATE orders SET status = 'cancelled', cancellation_reason = $1
             WHERE id = $2 AND status IN ('new', 'confirmed')`,
            [reason, req.params.id]
        );
        if (r.rowCount === 0) {
            return backWithMsg(req, res, 'Заказ уже отменён или не существует', 'danger');
        }
        backWithMsg(req, res, 'Заказ отменён');
    } catch (err) {
        console.error(err);
        backWithMsg(req, res, 'Ошибка сервера', 'danger');
    }
});
router.get('/admin/products', isAdmin, async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT p.*, c.name AS category_name
            FROM products p
            LEFT JOIN categories c ON c.id = p.category_id
            ORDER BY p.id DESC
        `);
        res.render('admin/products', {
            title: 'Управление курсами',
            products: result.rows,
            msg: req.query.msg || null,
            msgType: req.query.type || 'success',
            user: req.session.user
        });
    } catch (err) {
        console.error(err);
        res.status(500).send('Ошибка сервера');
    }
});
router.get('/admin/products/new', isAdmin, async (req, res) => {
    const categories = await pool.query('SELECT * FROM categories ORDER BY name');
    res.render('admin/product_form', {
        title: 'Добавить курс',
        product: null,
        categories: categories.rows,
        user: req.session.user
    });
});
router.post('/admin/products', isAdmin, async (req, res) => {
    try {
        const { name, price, category_id, description, image_url,
                stock_quantity, level, format, duration_days } = req.body;
        await pool.query(
            `INSERT INTO products
             (name, price, category_id, description, image_url,
              stock_quantity, level, format, duration_days)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
            [name, price, category_id || null, description, image_url || null,
             stock_quantity || 0, level || null, format || null, duration_days || null]
        );
        backWithMsg(req, res, 'Курс добавлен');
    } catch (err) {
        console.error(err);
        backWithMsg(req, res, 'Ошибка при добавлении', 'danger');
    }
});
router.get('/admin/products/:id/edit', isAdmin, async (req, res) => {
    const productRes = await pool.query('SELECT * FROM products WHERE id = $1', [req.params.id]);
    if (productRes.rows.length === 0) return res.status(404).send('Не найдено');
    const categories = await pool.query('SELECT * FROM categories ORDER BY name');
    res.render('admin/product_form', {
        title: 'Редактировать курс',
        product: productRes.rows[0],
        categories: categories.rows,
        user: req.session.user
    });
});
router.post('/admin/products/:id', isAdmin, async (req, res) => {
    try {
        const { name, price, category_id, description, image_url,
                stock_quantity, level, format, duration_days } = req.body;
        await pool.query(
            `UPDATE products SET name=$1, price=$2, category_id=$3, description=$4,
             image_url=$5, stock_quantity=$6, level=$7, format=$8, duration_days=$9
             WHERE id=$10`,
            [name, price, category_id || null, description, image_url || null,
             stock_quantity || 0, level || null, format || null, duration_days || null,
             req.params.id]
        );
        backWithMsg(req, res, 'Курс обновлён');
    } catch (err) {
        console.error(err);
        backWithMsg(req, res, 'Ошибка при обновлении', 'danger');
    }
});
router.post('/admin/products/:id/delete', isAdmin, async (req, res) => {
    try {
        const used = await pool.query(
            'SELECT 1 FROM order_items WHERE product_id = $1 LIMIT 1',
            [req.params.id]
        );
        if (used.rows.length > 0) {
            return backWithMsg(req, res,
                'Нельзя удалить курс: он уже есть в заказах. Снимите с продажи (stock_quantity = 0).',
                'danger');
        }
        await pool.query('DELETE FROM products WHERE id = $1', [req.params.id]);
        backWithMsg(req, res, 'Курс удалён');
    } catch (err) {
        console.error(err);
        backWithMsg(req, res, 'Ошибка удаления', 'danger');
    }
});
router.get('/admin/categories', isAdmin, async (req, res) => {
    const result = await pool.query(`
        SELECT c.*, COUNT(p.id) AS products_count
        FROM categories c
        LEFT JOIN products p ON p.category_id = c.id
        GROUP BY c.id
        ORDER BY c.name
    `);
    res.render('admin/categories', {
        title: 'Управление категориями',
        categories: result.rows,
        msg: req.query.msg || null,
        msgType: req.query.type || 'success',
        user: req.session.user
    });
});
router.post('/admin/categories', isAdmin, async (req, res) => {
    try {
        const name = (req.body.name || '').trim();
        if (!name) return backWithMsg(req, res, 'Название обязательно', 'danger');
        await pool.query('INSERT INTO categories (name) VALUES ($1)', [name]);
        backWithMsg(req, res, 'Категория добавлена');
    } catch (err) {
        if (err.code === '23505') {
            return backWithMsg(req, res, 'Такая категория уже существует', 'danger');
        }
        console.error(err);
        backWithMsg(req, res, 'Ошибка сервера', 'danger');
    }
});
router.post('/admin/categories/:id/delete', isAdmin, async (req, res) => {
    try {
        await pool.query('DELETE FROM categories WHERE id = $1', [req.params.id]);
        backWithMsg(req, res, 'Категория удалена');
    } catch (err) {
        if (err.code === '23503') {
            return backWithMsg(req, res,
                'Нельзя удалить категорию: к ней привязаны курсы', 'danger');
        }
        console.error(err);
        backWithMsg(req, res, 'Ошибка удаления', 'danger');
    }
});
module.exports = router;