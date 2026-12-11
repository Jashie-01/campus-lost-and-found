import { requireUser, showMessage } from './common.js';
import { setupItemForm, submitItemForm } from './itemForm.js';

const form = document.getElementById('item-form');
const user = await requireUser();
if (user.role === 'staff') {
  document.getElementById('heading').textContent = 'Log a found item';
  document.getElementById('intro').textContent = 'Items you log go straight into custody and appear in the public list.';
}
await setupItemForm(form);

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
