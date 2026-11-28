router.get('/contacts', (req, res) => {
    res.render('contacts', {
        title: 'Контакты',
        user: req.session.user || null
    });
});