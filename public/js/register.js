import { api, showMessage, renderPublicHeader } from './common.js';

renderPublicHeader();

const form = document.getElementById('register-form');
const message = document.getElementById('message');

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const button = form.querySelector('button');
  button.disabled = true;
  try {
    await api('/api/auth/register', { method: 'POST', body: Object.fromEntries(new FormData(form)) });
    location.href = '/';
  } catch (err) {
    showMessage(message, err.details ? err.details.join(' ') : err.message);
  } finally {
    button.disabled = false;
  }
});
