const express = require('express');
const router = express.Router();

router.get('/', (req, res) => {
    res.render('index', {
        title: 'Главная',
        slogan: 'Курсы по наращиванию ресниц',
        user: req.session.user || null
    });
});

router.get('/catalog', (req, res) => {
    res.render('catalog', {
        title: 'Каталог курсов',
        user: req.session.user || null
    });
});

router.get('/contacts', (req, res) => {
    res.render('contacts', {
        title: 'Контакты',
        user: req.session.user || null
    });
});

module.exports = router;