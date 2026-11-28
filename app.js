const express = require('express');
const session = require('express-session');
const path = require('path');
require('dotenv').config();
const app = express();
const PORT = process.env.PORT || 3000;
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(session({
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: { maxAge: 1000 * 60 * 60 * 24 } 
}));
app.use(express.static(path.join(__dirname, 'public')));
const indexRouter = require('./routes/index');
const authRouter = require('./routes/auth');
const catalogRouter = require('./routes/catalog'); 
const cartRouter = require('./routes/cart');
const profileRouter = require('./routes/profile');
const adminRouter = require('./routes/admin');
app.use('/', adminRouter);
app.use('/', profileRouter);
app.use('/', cartRouter);
app.use('/', indexRouter);
app.use('/auth', authRouter);
app.use('/', catalogRouter); 
app.listen(PORT, () => {
    console.log(`Сайт "Реснички" запущен: http://localhost:${PORT}`);
});