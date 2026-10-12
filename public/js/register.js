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
    alertBox.innerHTML = `
      <div class="alert alert-${type} alert-dismissible fade show" role="alert">
        ${message}
        <button type="button" class="btn-close" data-bs-dismiss="alert"></button>
      </div>`;
  }

  function validateClient(data) {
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

    if (!data.rules) errors.rules = 'Необходимо согласие';

    return errors;
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearErrors();

    const formData = new FormData(form);
    const data = Object.fromEntries(formData.entries());
    data.rules = formData.get('rules') === 'on';

    const clientErrors = validateClient(data);
    if (Object.keys(clientErrors).length > 0) {
      showErrors(clientErrors);
      showAlert('danger', 'Пожалуйста, исправьте ошибки в форме');
      return;
    }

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