import { api, requireUser, escapeHtml, formatDate, badge, ITEM_STATUS, showMessage, hide, completePageLoading } from './common.js';

await requireUser(['staff']);
const form = document.getElementById('filters');
const list = document.getElementById('list');
const pager = document.getElementById('pager');
const message = document.getElementById('message');
let page = 1;

let statusesError;
try {
  const { statuses } = await api('/api/statuses');
  form.status.innerHTML = '<option value="">All status</option>' + statuses.map((s) => {
    const label = s.value === 'in_custody' ? ITEM_STATUS.in_custody[0] : s.label;
    return `<option value="${s.value}">${escapeHtml(label)}</option>`;
  }).join('');
} catch (err) {
  statusesError = err;
}

async function load() {
  hide(message);
  const params = new URLSearchParams({ page, limit: 15 });
  if (form.q.value.trim()) params.set('q', form.q.value.trim());
  if (form.status.value) params.set('status', form.status.value);
  try {
    const data = await api(`/api/items?${params}`);
    list.innerHTML = data.items.length
      ? `<table class="data-table"><thead><tr><th class="!text-center">#</th><th class="!text-center">Item</th><th class="!text-center">Category</th><th class="!text-center">Found</th><th class="!text-center">Location</th><th class="!text-center">Status</th><th class="!text-center">Action</th></tr></thead><tbody>
        ${data.items
          .map(
            (i) => `<tr><td class="!text-center">${i.id}</td><td class="!text-center font-medium">${escapeHtml(i.title)}</td><td class="!text-center">${escapeHtml(i.category)}</td><td class="!text-center">${formatDate(i.date_found)}</td>
            <td class="!text-center">${escapeHtml(i.location)}</td><td class="!text-center">${badge(ITEM_STATUS, i.status)}</td>
            <td class="!text-center whitespace-nowrap"><div class="flex flex-nowrap items-center justify-center gap-2"><a class="btn-primary min-h-9 px-3 py-1 text-sm" href="/item?id=${i.id}">Manage</a><a class="btn-outline min-h-9 px-3 py-1 text-sm" href="/item-edit?id=${i.id}">Edit</a></div></td></tr>`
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
await load();
if (statusesError) showMessage(message, statusesError.message);
completePageLoading();
