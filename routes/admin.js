const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const pool = require('../config/db');

/* ---------- multer: загрузка фото курса ---------- */
const uploadDir = path.join(__dirname, '..', 'public', 'uploads', 'courses');
if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, uploadDir),
    filename: (req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase();
        const safe = Date.now() + '-' + Math.round(Math.random() * 1e9) + ext;
        cb(null, safe);
    }
});

const upload = multer({
    storage,
    limits: { fileSize: 3 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        const ok = /^image\/(jpeg|png|webp|gif)$/.test(file.mimetype);
        cb(ok ? null : new Error('Допустимы только изображения'), ok);
    }
});

/* ---------- helpers ---------- */
function isAdmin(req, res, next) {
    if (!req.session.user) return res.status(401).json({ success: false, message: 'Нет авторизации' });
    if (req.session.user.role !== 'admin') {
        return res.status(403).json({ success: false, message: 'Доступ запрещён' });
    }
    next();
}

function backWithMsg(req, res, msg, type = 'success') {
    const url = req.get('referer') || '/admin/orders';
    const sep = url.includes('?') ? '&' : '?';
    res.redirect(`${url}${sep}msg=${encodeURIComponent(msg)}&type=${type}`);
}

function redirectWithMsg(res, url, msg, type = 'success') {
    const sep = url.includes('?') ? '&' : '?';
    res.redirect(`${url}${sep}msg=${encodeURIComponent(msg)}&type=${type}`);
}

function validateProduct(body) {
    const errors = {};
    const price = Number(body.price);
    const stock = body.stock_quantity === '' || body.stock_quantity == null ? 0 : Number(body.stock_quantity);
    const duration = body.duration_days === '' || body.duration_days == null ? null : Number(body.duration_days);

    if (!body.name || !body.name.trim()) errors.name = 'Название обязательно';
    if (!Number.isFinite(price) || price < 200) errors.price = 'Цена должна быть не меньше 200 ₽';
    if (!Number.isInteger(stock) || stock < 0) errors.stock_quantity = 'Мест — целое число ≥ 0';
    if (duration === null || !Number.isInteger(duration) || duration <= 0) errors.duration_days = 'Длительность больше 0';

    const format = (body.format || '').trim();
    if (format && !/^[А-Яа-яЁё\s\-]+$/.test(format)) errors.format = 'Только русские буквы';

    const level = (body.level || '').trim();
    if (level && !/^[А-Яа-яЁё\s\-]+$/.test(level) && !/^\d+(\.\d+)?$/.test(level)) errors.level = 'Буквы или число';

    return Object.keys(errors).length ? errors : null;
}

/* ================= ЗАКАЗЫ ================= */
router.get('/admin/orders', isAdmin, async (req, res) => {
    try {
        const { status } = req.query;
        const allowed = ['new', 'confirmed', 'cancelled'];
        let query = `
            SELECT o.id, o.status, o.total_sum, o.created_at, o.cancellation_reason,
                   u.name || ' ' || u.surname || ' ' || COALESCE(u.patronymic, '') AS customer_name,
                   u.email AS customer_email, COALESCE(SUM(oi.quantity), 0) AS items_count
            FROM orders o JOIN users u ON o.user_id = u.id
            LEFT JOIN order_items oi ON oi.order_id = o.id
        `;
        const params = [];
        if (status && allowed.includes(status)) {
            query += ` WHERE o.status = $1`;
            params.push(status);
        }
        query += ` GROUP BY o.id, u.name, u.surname, u.patronymic, u.email ORDER BY o.created_at DESC`;
        const result = await pool.query(query, params);
        res.render('admin/orders', {
            title: 'Заказы', orders: result.rows, currentStatus: status || '',
            msg: req.query.msg || null, msgType: req.query.type || 'success', user: req.session.user
        });
    } catch (err) { console.error(err); res.status(500).send('Ошибка сервера'); }
});

router.post('/admin/orders/:id/confirm', isAdmin, async (req, res) => {
    try {
        const r = await pool.query(`UPDATE orders SET status = 'confirmed' WHERE id = $1 AND status = 'new'`, [req.params.id]);
        if (r.rowCount === 0) return backWithMsg(req, res, 'Только новый заказ', 'danger');
        backWithMsg(req, res, 'Заказ подтверждён');
    } catch (err) { backWithMsg(req, res, 'Ошибка', 'danger'); }
});

router.post('/admin/orders/:id/cancel', isAdmin, async (req, res) => {
    try {
        const reason = (req.body.reason || '').trim();
        if (!reason) return backWithMsg(req, res, 'Укажите причину', 'danger');
        const r = await pool.query(`UPDATE orders SET status = 'cancelled', cancellation_reason = $1 WHERE id = $2 AND status = 'new'`, [reason, req.params.id]);
        if (r.rowCount === 0) return backWithMsg(req, res, 'Только новый заказ', 'danger');
        backWithMsg(req, res, 'Заказ отменён');
    } catch (err) { backWithMsg(req, res, 'Ошибка', 'danger'); }
});

/* ================= КУРСЫ ================= */
router.get('/admin/products', isAdmin, async (req, res) => {
    try {
        const result = await pool.query(`SELECT p.*, c.name AS category_name FROM products p LEFT JOIN categories c ON c.id = p.category_id ORDER BY p.id DESC`);
        res.render('admin/products', {
            title: 'Курсы', products: result.rows, msg: req.query.msg || null, msgType: req.query.type || 'success', user: req.session.user
        });
    } catch (err) { res.status(500).send('Ошибка сервера'); }
});

router.get('/admin/products/new', isAdmin, async (req, res) => {
    const categories = await pool.query('SELECT * FROM categories ORDER BY name');
    res.render('admin/product_form', {
        title: 'Новый курс', product: null, categories: categories.rows, errors: {}, msg: null, msgType: 'success', user: req.session.user
    });
});

router.post('/admin/products', isAdmin, upload.single('image_file'), async (req, res) => {
    try {
        const errors = validateProduct(req.body);
        if (errors) {
            const categories = await pool.query('SELECT * FROM categories ORDER BY name');
            return res.status(400).render('admin/product_form', {
                title: 'Новый курс', product: req.body, categories: categories.rows, errors, msg: null, msgType: 'success', user: req.session.user
            });
        }
        const { name, price, category_id, description, stock_quantity, level, format, duration_days } = req.body;
        let imageUrl = req.file ? '/uploads/courses/' + req.file.filename : null;
        await pool.query(`INSERT INTO products (name, price, category_id, description, image_url, stock_quantity, level, format, duration_days) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
            [name.trim(), price, category_id || null, description, imageUrl, stock_quantity || 0, level || null, format || null, duration_days || null]);
        return redirectWithMsg(res, '/admin/products', 'Курс успешно создан');
    } catch (err) {
        const categories = await pool.query('SELECT * FROM categories ORDER BY name');
        return res.status(500).render('admin/product_form', {
            title: 'Новый курс', product: req.body, categories: categories.rows, errors: { general: 'Ошибка: ' + err.message }, msg: null, msgType: 'success', user: req.session.user
        });
    }
});

router.get('/admin/products/:id/edit', isAdmin, async (req, res) => {
    const productRes = await pool.query('SELECT * FROM products WHERE id = $1', [req.params.id]);
    if (productRes.rows.length === 0) return res.status(404).send('Не найдено');
    const categories = await pool.query('SELECT * FROM categories ORDER BY name');
    res.render('admin/product_form', {
        title: 'Редактирование', product: productRes.rows[0], categories: categories.rows, errors: {}, msg: null, msgType: 'success', user: req.session.user
    });
});

router.post('/admin/products/:id', isAdmin, upload.single('image_file'), async (req, res) => {
    try {
        const errors = validateProduct(req.body);
        const productRes = await pool.query('SELECT * FROM products WHERE id = $1', [req.params.id]);
        if (productRes.rows.length === 0) return res.status(404).send('Не найдено');

        if (errors) {
            const categories = await pool.query('SELECT * FROM categories ORDER BY name');
            return res.status(400).render('admin/product_form', {
                title: 'Редактирование', product: { ...productRes.rows[0], ...req.body }, categories: categories.rows, errors, msg: null, msgType: 'success', user: req.session.user
            });
        }
        const { name, price, category_id, description, stock_quantity, level, format, duration_days } = req.body;
        
        let imageUrl = productRes.rows[0].image_url;
        if (req.file) {
            imageUrl = '/uploads/courses/' + req.file.filename;
            // Удаляем старый файл с диска (если это был локальный файл)
            if (productRes.rows[0].image_url && productRes.rows[0].image_url.startsWith('/uploads/')) {
                const oldPath = path.join(__dirname, '..', 'public', productRes.rows[0].image_url);
                if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
            }
        }

        await pool.query(`UPDATE products SET name=$1, price=$2, category_id=$3, description=$4, image_url=$5, stock_quantity=$6, level=$7, format=$8, duration_days=$9 WHERE id=$10`,
            [name.trim(), price, category_id || null, description, imageUrl, stock_quantity || 0, level || null, format || null, duration_days || null, req.params.id]);
        
        return redirectWithMsg(res, '/admin/products', 'Курс обновлён');
    } catch (err) {
        const categories = await pool.query('SELECT * FROM categories ORDER BY name');
        const productRes = await pool.query('SELECT * FROM products WHERE id = $1', [req.params.id]);
        return res.status(500).render('admin/product_form', {
            title: 'Редактирование', product: productRes.rows[0] || req.body, categories: categories.rows, errors: { general: 'Ошибка: ' + err.message }, msg: null, msgType: 'success', user: req.session.user
        });
    }
});

// Удаление фото
router.post('/admin/products/:id/delete-image', isAdmin, async (req, res) => {
    try {
        const productRes = await pool.query('SELECT image_url FROM products WHERE id = $1', [req.params.id]);
        if (productRes.rows.length > 0 && productRes.rows[0].image_url && productRes.rows[0].image_url.startsWith('/uploads/')) {
            const filePath = path.join(__dirname, '..', 'public', productRes.rows[0].image_url);
            if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
        }
        await pool.query('UPDATE products SET image_url = NULL WHERE id = $1', [req.params.id]);
        return res.json({ success: true });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: false, message: 'Ошибка сервера' });
    }
});

router.post('/admin/products/:id/delete', isAdmin, async (req, res) => {
    try {
        const used = await pool.query('SELECT 1 FROM order_items WHERE product_id = $1 LIMIT 1', [req.params.id]);
        if (used.rows.length > 0) return backWithMsg(req, res, 'Курс есть в заказах', 'danger');
        await pool.query('DELETE FROM products WHERE id = $1', [req.params.id]);
        backWithMsg(req, res, 'Курс удалён');
    } catch (err) { backWithMsg(req, res, 'Ошибка', 'danger'); }
});

/* ================= КАТЕГОРИИ ================= */
router.get('/admin/categories', isAdmin, async (req, res) => {
    const result = await pool.query(`SELECT c.*, COUNT(p.id) AS products_count FROM categories c LEFT JOIN products p ON p.category_id = c.id GROUP BY c.id ORDER BY c.name`);
    res.render('admin/categories', {
        title: 'Категории', categories: result.rows, msg: req.query.msg || null, msgType: req.query.type || 'success', user: req.session.user
    });
});

router.post('/admin/categories', isAdmin, async (req, res) => {
    try {
        const name = (req.body.name || '').trim();
        if (!name) return backWithMsg(req, res, 'Название обязательно', 'danger');
        await pool.query('INSERT INTO categories (name) VALUES ($1)', [name]);
        backWithMsg(req, res, 'Категория добавлена');
    } catch (err) {
        if (err.code === '23505') return backWithMsg(req, res, 'Уже есть', 'danger');
        backWithMsg(req, res, 'Ошибка', 'danger');
    }
});

router.post('/admin/categories/:id/delete', isAdmin, async (req, res) => {
    try {
        await pool.query('DELETE FROM categories WHERE id = $1', [req.params.id]);
        backWithMsg(req, res, 'Удалена');
    } catch (err) {
        if (err.code === '23503') return backWithMsg(req, res, 'Есть курсы', 'danger');
        backWithMsg(req, res, 'Ошибка', 'danger');
    }
});

module.exports = router;