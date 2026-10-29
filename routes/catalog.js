const express = require('express');
const router = express.Router();
const pool = require('../config/db');
router.get('/catalog', async (req, res) => {
    try {
        const { sort, category } = req.query;
        let query = `
            SELECT p.*, c.name as category_name 
            FROM products p
            LEFT JOIN categories c ON p.category_id = c.id
            WHERE p.stock_quantity > 0
        `;
        const params = [];
        let paramIndex = 1;
        if (category) {
            query += ` AND p.category_id = $${paramIndex}`;
            params.push(category);
            paramIndex++;
        }
        let orderBy = 'ORDER BY p.created_at DESC'; // По умолчанию - новые
        if (sort === 'price_asc') orderBy = 'ORDER BY p.price ASC';
        else if (sort === 'price_desc') orderBy = 'ORDER BY p.price DESC';
        else if (sort === 'name') orderBy = 'ORDER BY p.name ASC';
        else if (sort === 'year') orderBy = 'ORDER BY p.year DESC';
        query += ` ${orderBy}`;
        const result = await pool.query(query, params);
        const categories = await pool.query('SELECT * FROM categories ORDER BY name');
        res.render('catalog', {
            title: 'Каталог курсов',
            products: result.rows,
            categories: categories.rows,
            user: req.session.user || null,
            currentSort: sort || 'new',
            currentCategory: category || ''
        });
    } catch (err) {
        console.error(err);
        res.status(500).send('Ошибка сервера');
    }
});
router.get('/product/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const result = await pool.query(`
            SELECT p.*, c.name as category_name 
            FROM products p
            LEFT JOIN categories c ON p.category_id = c.id
            WHERE p.id = $1 AND p.stock_quantity > 0
        `, [id]);
        if (result.rows.length === 0) {
            return res.status(404).send('Курс не найден или набор закрыт');
        }
        res.render('product', {
            title: result.rows[0].name,
            product: result.rows[0],
            user: req.session.user || null
        });
    } catch (err) {
        console.error(err);
        res.status(500).send('Ошибка сервера');
    }
});
module.exports = router;