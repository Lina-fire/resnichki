document.addEventListener('DOMContentLoaded', () => {
    const alertBox = document.getElementById('alertBox');
    if (!alertBox) return;
    function showAlert(type, message) {
        alertBox.innerHTML = `
            <div class="alert alert-${type} alert-dismissible fade show" role="alert">
                ${message}
                <button type="button" class="btn-close" data-bs-dismiss="alert"></button>
            </div>`;
    }
    function clearErrors() {
        document.querySelectorAll('.is-invalid').forEach(el => el.classList.remove('is-invalid'));
        document.querySelectorAll('.invalid-feedback').forEach(el => el.textContent = '');
        alertBox.innerHTML = '';
    }
    function showErrors(errors) {
        for (const field in errors) {
            const input = document.getElementById(field);
            const errorEl = document.getElementById(`error-${field}`);
            if (input) input.classList.add('is-invalid');
            if (errorEl) errorEl.textContent = errors[field];
        }
    }
    document.querySelectorAll('.cart-inc, .cart-dec').forEach(btn => {
        btn.addEventListener('click', async () => {
            const card = btn.closest('[data-item-id]');
            const itemId = card.dataset.itemId;
            const action = btn.classList.contains('cart-inc') ? 'inc' : 'dec';
            try {
                const response = await fetch('/cart/update', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ item_id: itemId, action })
                });
                if (response.status === 401) {
                    if (window.showAuthRequired) {
                        window.showAuthRequired('Сессия истекла. Войдите снова.');
                    } else {
                        showAlert('warning', 'Требуется авторизация');
                    }
                    return;
                }
                const result = await response.json();
                if (result.success) {
                    if (result.quantity === 0) {
                        card.remove();
                    } else {
                        card.querySelector('.cart-qty').textContent = result.quantity;
                    }
                    window.location.reload();
                } else {
                    showAlert('danger', result.message || 'Ошибка');
                }
            } catch (err) {
                console.error(err);
                showAlert('danger', 'Ошибка соединения с сервером');
            }
        });
    });
    const form = document.getElementById('checkoutForm');
    if (form) {
        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            clearErrors();
            const formData = new FormData(form);
            const data = Object.fromEntries(formData.entries());
            if (!data.password) {
                showErrors({ password: 'Введите пароль' });
                return;
            }
            try {
                const response = await fetch('/cart/checkout', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(data)
                });
                if (response.status === 401) {
                    if (window.showAuthRequired) {
                        window.showAuthRequired('Сессия истекла. Войдите снова, чтобы оформить заказ.');
                    } else {
                        showAlert('warning', 'Требуется авторизация');
                    }
                    return;
                }
                const result = await response.json();
                if (result.success) {
                    showAlert('success', result.message);
                    setTimeout(() => { window.location.href = result.redirect || '/profile'; }, 1000);
                } else {
                    if (result.errors) showErrors(result.errors);
                    if (result.message) showAlert('danger', result.message);
                }
            } catch (err) {
                console.error(err);
                showAlert('danger', 'Ошибка соединения с сервером');
            }
        });
    }
});