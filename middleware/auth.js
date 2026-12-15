function isAuthenticated(req, res, next) {
    if (req.session.user) return next();
    const wantsJson =
        req.xhr ||
        (req.headers.accept || '').includes('application/json') ||
        req.is('application/json');
    if (wantsJson) {
        return res.status(401).json({ success: false, message: 'Требуется авторизация' });
    }
    return res.redirect('/auth/login?next=' + encodeURIComponent(req.originalUrl));
}
module.exports = { isAuthenticated };