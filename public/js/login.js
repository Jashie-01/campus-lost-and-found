import { api, showMessage, param, renderPublicHeader, setupPasswordToggle, cacheHeaderUser } from './common.js';

renderPublicHeader();

const form = document.getElementById('login-form');
const message = document.getElementById('message');
setupPasswordToggle(form);

const emailInput = form.elements.namedItem('email');
const passwordInput = form.elements.namedItem('password');
const sampleAccounts = document.querySelector('[data-sample-password]');

sampleAccounts.querySelectorAll('[data-sample-email]').forEach((button) => {
  button.addEventListener('click', () => {
    emailInput.value = button.dataset.sampleEmail;
    passwordInput.value = sampleAccounts.dataset.samplePassword;
  });
});

// Already logged in? Go straight in.
api('/api/auth/me')
  .then(({ user }) => goHome(user))
  .catch(() => {});

function goHome(user) {
  cacheHeaderUser(user);
  const next = param('next');
  location.href = next && next.startsWith('/') ? next : user.role === 'staff' ? '/staff-claims' : '/';
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  button.textContent = 'Logging in…';
  try {
    const { user } = await api('/api/auth/login', { method: 'POST', body: Object.fromEntries(new FormData(form)) });
    goHome(user);
  } catch (err) {
    showMessage(message, err.message);
  } finally {
    button.disabled = false;
    button.textContent = 'Log in';
  }
});
