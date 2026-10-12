const express = require('express');
const router = express.Router();
const { isAuthenticated } = require('../middleware/auth');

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

router.get('/profile', isAuthenticated, (req, res) => {
  res.render('profile', {
    title: 'Личный кабинет',
    user: req.session.user
  });
});

module.exports = router;