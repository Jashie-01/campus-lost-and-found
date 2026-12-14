import { requireUser, showMessage, completePageLoading } from './common.js';
import { setupItemForm, submitItemForm } from './itemForm.js';

const form = document.getElementById('item-form');
const user = await requireUser();
if (user.role === 'staff') {
  document.getElementById('heading').textContent = 'Log a found item';
  const intro = document.getElementById('intro');
  intro.textContent = 'Items you log go straight into custody and appear in the public list.';
  intro.hidden = false;
}
try {
  await setupItemForm(form);
} catch (err) {
  showMessage(form.querySelector('#message'), err.message);
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const result = await submitItemForm(form, { method: 'POST', url: '/api/items' });
  if (!result) return;
  if (user.role === 'staff') {
    location.href = `/item?id=${result.item.id}`;
    return;
  }
  form.reset();
  await setupItemForm(form);
  showMessage(
    form.querySelector('#message'),
    `Thank you! Item #${result.item.id} was reported and is now listed in Found Items. Please bring it to the Security Office so staff can receive it.`,
    'success'
  );
});

completePageLoading();
