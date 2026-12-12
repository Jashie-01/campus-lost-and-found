import { api, showMessage, renderPublicHeader, setupPasswordToggle } from './common.js';

renderPublicHeader();

const form = document.getElementById('register-form');
const message = document.getElementById('message');
setupPasswordToggle(form);

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const password = form.elements.namedItem('password');
  const confirmPassword = form.elements.namedItem('confirmPassword');
  if (!confirmPassword.value) {
    showMessage(message, 'Please confirm your password.');
    confirmPassword.focus();
    return;
  }
  if (password.value !== confirmPassword.value) {
    showMessage(message, 'Passwords do not match.');
    confirmPassword.focus();
    return;
  }

  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    const body = Object.fromEntries(new FormData(form));
    delete body.confirmPassword;
    await api('/api/auth/register', { method: 'POST', body });
    location.href = '/';
  } catch (err) {
    showMessage(message, err.details ? err.details.join(' ') : err.message);
  } finally {
    button.disabled = false;
  }
});
