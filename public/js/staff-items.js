import { api, requireUser, escapeHtml, formatDate, badge, ITEM_STATUS, showMessage, hide } from './common.js';

await requireUser(['staff']);
const form = document.getElementById('filters');
const list = document.getElementById('list');
const pager = document.getElementById('pager');
const message = document.getElementById('message');
let page = 1;

const { statuses } = await api('/api/statuses');
form.status.innerHTML = '<option value="">All statuses</option>' + statuses.map((s) => `<option value="${s.value}">${escapeHtml(s.label)}</option>`).join('');

async function load() {
  hide(message);
  const params = new URLSearchParams({ page, limit: 15 });
  if (form.q.value.trim()) params.set('q', form.q.value.trim());
  if (form.status.value) params.set('status', form.status.value);
  try {
    const data = await api(`/api/items?${params}`);
    list.innerHTML = data.items.length
      ? `<table class="data-table"><thead><tr><th>#</th><th>Item</th><th>Category</th><th>Found</th><th>Location</th><th>Status</th><th></th></tr></thead><tbody>
        ${data.items
          .map(
            (i) => `<tr><td>${i.id}</td><td class="font-medium">${escapeHtml(i.title)}</td><td>${escapeHtml(i.category)}</td><td>${formatDate(i.date_found)}</td>
            <td>${escapeHtml(i.location)}</td><td>${badge(ITEM_STATUS, i.status)}</td>
            <td class="whitespace-nowrap"><a class="link" href="/item?id=${i.id}">Manage</a> · <a class="link" href="/item-edit?id=${i.id}">Edit</a></td></tr>`
          )
          .join('')}</tbody></table>`
      : '<p class="p-4 text-muted">No items match.</p>';
    pager.innerHTML =
      data.pages > 1
        ? `<button class="btn-outline" data-page="${page - 1}" ${page <= 1 ? 'disabled' : ''}>Previous</button><span class="text-sm text-muted">Page ${data.page} of ${data.pages} · ${data.total} items</span><button class="btn-outline" data-page="${page + 1}" ${page >= data.pages ? 'disabled' : ''}>Next</button>`
        : '';
  } catch (err) {
    showMessage(message, err.message);
  }
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  page = 1;
  load();
});
pager.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-page]');
  if (btn) {
    page = Number(btn.dataset.page);
    load();
  }
});
load();
