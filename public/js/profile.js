import { api, requireUser, showMessage, completePageLoading } from './common.js';

const user = await requireUser();
const profileForm = document.getElementById('profile-form');
const passwordForm = document.getElementById('password-form');
const profileMessage = document.getElementById('profile-message');
const passwordMessage = document.getElementById('password-message');
const ROLE_LABEL = { student: 'Student', faculty: 'Faculty', staff: 'Security staff' };

profileForm.elements.namedItem('name').value = user.name;
profileForm.elements.namedItem('email').value = user.email;
profileForm.elements.namedItem('idNumber').value = user.id_number || '';
profileForm.elements.namedItem('idNumber').required = user.role !== 'staff';
document.getElementById('profile-role').textContent = ROLE_LABEL[user.role];

profileForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = profileForm.querySelector('button[type="submit"]');
  button.disabled = true;
  button.textContent = 'Saving…';
  try {
    const body = Object.fromEntries(new FormData(profileForm));
    const { user: updatedUser } = await api('/api/auth/profile', { method: 'PATCH', body });
    profileForm.elements.namedItem('name').value = updatedUser.name;
    profileForm.elements.namedItem('email').value = updatedUser.email;
    profileForm.elements.namedItem('idNumber').value = updatedUser.id_number || '';
    document.querySelector('[data-user-summary]').textContent = `${updatedUser.name} · ${ROLE_LABEL[updatedUser.role]}`;
    showMessage(profileMessage, 'Your profile has been updated.', 'success');
  } catch (error) {
    showMessage(profileMessage, error.details ? error.details.join(' ') : error.message);
  } finally {
    button.disabled = false;
    button.textContent = 'Save changes';
  }
});

passwordForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const currentPassword = passwordForm.elements.namedItem('currentPassword');
  const newPassword = passwordForm.elements.namedItem('newPassword');
  const confirmPassword = passwordForm.elements.namedItem('confirmPassword');
  if (newPassword.value !== confirmPassword.value) {
    showMessage(passwordMessage, 'New passwords do not match.');
    confirmPassword.focus();
    return;
  }

  const button = passwordForm.querySelector('button[type="submit"]');
  button.disabled = true;
  button.textContent = 'Updating…';
  try {
    await api('/api/auth/password', {
      method: 'PATCH',
      body: { currentPassword: currentPassword.value, newPassword: newPassword.value }
    });
    passwordForm.reset();
    showMessage(passwordMessage, 'Your password has been changed.', 'success');
  } catch (error) {
    showMessage(passwordMessage, error.details ? error.details.join(' ') : error.message);
  } finally {
    button.disabled = false;
    button.textContent = 'Change password';
  }
});

completePageLoading();
