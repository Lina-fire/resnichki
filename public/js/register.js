document.addEventListener('DOMContentLoaded', () => {
    const form = document.getElementById('registerForm');
    const alertBox = document.getElementById('alertBox');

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

    function showAlert(type, message) {
        alertBox.innerHTML = `<div class="alert alert-${type} alert-dismissible fade show" role="alert">
            ${message}
            <button type="button" class="btn-close" data-bs-dismiss="alert"></button>
        </div>`;
    }

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        clearErrors();

        const formData = new FormData(form);
        const data = Object.fromEntries(formData.entries());
        data.rules = formData.get('rules') === 'on';

        try {
            const response = await fetch('/auth/register', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(data)
            });
            const result = await response.json();

            if (result.success) {
                showAlert('success', result.message);
                setTimeout(() => { window.location.href = result.redirect || '/'; }, 1000);
            } else {
                if (result.errors) showErrors(result.errors);
                if (result.message) showAlert('danger', result.message);
            }
        } catch (err) {
            console.error(err);
            showAlert('danger', 'Ошибка соединения с сервером');
        }
    });
});