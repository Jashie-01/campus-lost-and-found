import { api, requireUser, escapeHtml, formatDate, badge, ITEM_STATUS, showMessage } from './common.js';

await requireUser(['staff']);
const message = document.getElementById('message');

try {
  const report = await api('/api/reports/aging');
  document.getElementById('buckets').innerHTML = Object.entries(report.buckets)
    .map(([label, n]) => `<article class="card border-l-4 ${label === 'Over 90 days' && n ? 'border-[#f2c48d] bg-[#fffaf3]' : 'border-brand-400'} p-4 sm:p-5"><dl><dt class="text-sm font-medium text-muted">${label}</dt><dd class="mt-2 font-display text-3xl font-bold leading-none">${n}</dd></dl></article>`)
    .join('');
  document.getElementById('stats').textContent = `${report.total} unclaimed items · average age ${report.average_age_days} days · ${report.eligible_for_donation} eligible for donation`;
  document.getElementById('list').innerHTML = report.items.length
    ? `<table class="data-table"><thead><tr><th class="!text-center">#</th><th class="!text-center">Item</th><th class="!text-center">Category</th><th class="!text-center">Found</th><th class="!text-center">Age</th><th class="!text-center">Status</th><th class="!text-center">Action</th></tr></thead><tbody>
      ${report.items
        .map(
          (i) => `<tr><td class="!text-center">${i.id}</td><td class="!text-center font-medium">${escapeHtml(i.title)}</td><td class="!text-center">${escapeHtml(i.category)}</td><td class="!text-center">${formatDate(i.date_found)}<br><span class="text-muted">${escapeHtml(i.location)}</span></td>
          <td class="!text-center whitespace-nowrap ${i.eligible_for_donation ? 'font-semibold text-[#9a4a06]' : ''}">${i.age_days} days</td><td class="!text-center">${badge(ITEM_STATUS, i.status)}</td>
          <td class="!text-center"><a class="btn-primary min-h-9 px-3 py-1 text-sm" href="/item?id=${i.id}">Manage</a></td></tr>`
        )
        .join('')}</tbody></table>`
    : '<p class="p-4 text-muted">No unclaimed items. Everything has been returned.</p>';
} catch (err) {
  showMessage(message, err.message);
}
