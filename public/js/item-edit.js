import { api, requireUser, param, showMessage, completePageLoading } from './common.js';
import { setupItemForm, submitItemForm } from './itemForm.js';

const form = document.getElementById('item-form');
await requireUser(['staff']);
const id = param('id');
document.getElementById('back-link').href = `/item?id=${encodeURIComponent(id)}`;

try {
  const { item } = await api(`/api/items/${encodeURIComponent(id)}`);
  await setupItemForm(form, item);
} catch (err) {
  showMessage(form.querySelector('#message'), err.message);
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const result = await submitItemForm(form, { method: 'PUT', url: `/api/items/${encodeURIComponent(id)}` });
  if (result) location.href = `/item?id=${result.item.id}`;
});

completePageLoading();
