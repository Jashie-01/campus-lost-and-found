import { api, requireUser, escapeHtml, formatDate, badge, ITEM_STATUS, showMessage } from './common.js';

await requireUser(['staff']);
const message = document.getElementById('message');

try {
  const report = await api('/api/reports/aging');
  document.getElementById('buckets').innerHTML = Object.entries(report.buckets)
    .map(([label, n]) => `<div class="card p-4 ${label === 'Over 90 days' && n ? 'border-[#f2c48d] bg-[#fffaf3]' : ''}"><p class="text-sm text-muted">${label}</p><p class="font-display text-3xl font-bold">${n}</p></div>`)
    .join('');
  document.getElementById('stats').textContent = `${report.total} unclaimed items · average age ${report.average_age_days} days · ${report.eligible_for_donation} eligible for donation`;
  document.getElementById('list').innerHTML = report.items.length
    ? `<table class="data-table"><thead><tr><th>#</th><th>Item</th><th>Category</th><th>Found</th><th>Age</th><th>Status</th><th></th></tr></thead><tbody>
      ${report.items
        .map(
          (i) => `<tr><td>${i.id}</td><td class="font-medium">${escapeHtml(i.title)}</td><td>${escapeHtml(i.category)}</td><td>${formatDate(i.date_found)}<br><span class="text-muted">${escapeHtml(i.location)}</span></td>
          <td class="whitespace-nowrap ${i.eligible_for_donation ? 'font-semibold text-[#9a4a06]' : ''}">${i.age_days} days</td><td>${badge(ITEM_STATUS, i.status)}</td>
          <td><a class="link" href="/item?id=${i.id}">Manage</a></td></tr>`
        )
        .join('')}</tbody></table>`
    : '<p class="p-4 text-muted">No unclaimed items. Everything has been returned.</p>';
} catch (err) {
  showMessage(message, err.message);
}
