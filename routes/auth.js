const express = require('express');
const bcrypt = require('bcrypt');
const router = express.Router();
const pool = require('../config/db');
function validateRegistration(data) {
    const errors = {};
    if (!data.name || !data.name.trim()) errors.name = 'Имя обязательно';
    else if (!/^[А-Яа-яЁё\s\-]+$/.test(data.name)) errors.name = 'Только кириллица, пробел и тире';
    if (!data.surname || !data.surname.trim()) errors.surname = 'Фамилия обязательна';
    else if (!/^[А-Яа-яЁё\s\-]+$/.test(data.surname)) errors.surname = 'Только кириллица, пробел и тире';
    if (data.patronymic && data.patronymic.trim()) {
        if (!/^[А-Яа-яЁё\s\-]+$/.test(data.patronymic)) errors.patronymic = 'Только кириллица, пробел и тире';
    }
    if (!data.login || !data.login.trim()) errors.login = 'Логин обязателен';
    else if (!/^[A-Za-z0-9\-]+$/.test(data.login)) errors.login = 'Только латиница, цифры и тире';
    else if (data.login.length < 3) errors.login = 'Минимум 3 символа';
    if (!data.email || !data.email.trim()) errors.email = 'Email обязателен';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) errors.email = 'Некорректный email';
    if (!data.password) errors.password = 'Пароль обязателен';
    else if (data.password.length < 6) errors.password = 'Минимум 6 символов';
    if (!data.password_repeat) errors.password_repeat = 'Повторите пароль';
    else if (data.password !== data.password_repeat) errors.password_repeat = 'Пароли не совпадают';
    if (!data.rules) errors.rules = 'Необходимо согласие с правилами';
    return errors;
}
router.get('/register', (req, res) => {
    res.render('register', { title: 'Регистрация', user: req.session.user || null });
});
router.post('/register', async (req, res) => {
    try {
        const errors = validateRegistration(req.body);
        if (Object.keys(errors).length > 0) {
            return res.status(400).json({ success: false, errors });
        }
        const { name, surname, patronymic, login, email, password } = req.body;
        const loginCheck = await pool.query('SELECT id FROM users WHERE login = $1', [login]);
        if (loginCheck.rows.length > 0) {
            return res.status(400).json({ success: false, errors: { login: 'Такой логин уже занят' } });
        }
        const emailCheck = await pool.query('SELECT id FROM users WHERE email = $1', [email]);
        if (emailCheck.rows.length > 0) {
            return res.status(400).json({ success: false, errors: { email: 'Этот email уже зарегистрирован' } });
        }
        const passwordHash = await bcrypt.hash(password, 10);
        await pool.query(
            'INSERT INTO users (name, surname, patronymic, login, email, password_hash) VALUES ($1, $2, $3, $4, $5, $6)',
            [name.trim(), surname.trim(), patronymic?.trim() || null, login.trim(), email.trim(), passwordHash]
        );
        // После регистрации — на каталог
        return res.json({
            success: true,
            message: 'Регистрация прошла успешно!',
            redirect: '/catalog'
        });
    } catch (err) {
        console.error('Ошибка регистрации:', err);
        return res.status(500).json({ success: false, message: 'Ошибка сервера' });
    }
});
router.get('/login', (req, res) => {
    res.render('login', { title: 'Вход', user: req.session.user || null });
});
router.post('/login', async (req, res) => {
    try {
        const { login, password } = req.body;
        const errors = {};
        if (!login || !login.trim()) errors.login = 'Введите логин';
        if (!password) errors.password = 'Введите пароль';

        if (Object.keys(errors).length > 0) {
            return res.status(400).json({ success: false, errors });
        }
        const result = await pool.query('SELECT * FROM users WHERE login = $1 OR email = $1', [login.trim()]);

        if (result.rows.length === 0) {
            return res.status(400).json({ success: false, errors: { login: 'Пользователь не найден' } });
        }
        const user = result.rows[0];
        const isMatch = await bcrypt.compare(password, user.password_hash);
        if (!isMatch) {
            return res.status(400).json({ success: false, errors: { password: 'Неверный пароль' } });
        }
        req.session.user = {
            id: user.id,
            name: user.name,
            login: user.login,
            email: user.email,
            role: user.role
        };
        return res.json({ success: true, message: 'Вы успешно вошли!', redirect: '/' });
    } catch (err) {
        console.error('Ошибка авторизации:', err);
        return res.status(500).json({ success: false, message: 'Ошибка сервера' });
    }
});
router.get('/logout', (req, res) => {
    req.session.destroy(() => res.redirect('/'));
});
module.exports = router;