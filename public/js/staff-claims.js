import { api, requireUser, escapeHtml, formatDate, badge, CLAIM_STATUS, showMessage, completePageLoading } from './common.js';

await requireUser(['staff']);
const list = document.getElementById('list');
const tabs = document.getElementById('tabs');
const message = document.getElementById('message');
const releaseForm = document.getElementById('release-form');
let status = 'pending';

const scoreText = (s) => `<span class="${s >= 60 ? 'text-brand-700' : s >= 30 ? 'text-[#9a4a06]' : 'text-red-700'} font-semibold">${s}%</span>`;

async function loadSummary() {
  const { items, claims } = await api('/api/reports/summary');
  const tiles = [
    ['Pending claims', claims.pending || 0],
    ['Awaiting pickup', items.awaiting_pickup || 0],
    ['Held by staff', (items.in_custody || 0) + (items.claim_pending || 0)],
    ['Released', items.released || 0]
  ];
  document.getElementById('summary').innerHTML = tiles
    .map(([label, n]) => `<article class="card border-[#f2d470] flex min-h-28 items-center justify-center p-5 text-center">
      <dl><dt class="text-sm font-medium text-muted">${escapeHtml(label)}</dt><dd class="mt-2 font-display text-4xl font-bold leading-none">${n}</dd></dl>
    </article>`)
    .join('');
}

async function loadClaims() {
  tabs.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.status === status)));
  tabs.querySelectorAll('button').forEach((b) => b.classList.toggle('!bg-brand-900', b.dataset.status === status));
  tabs.querySelectorAll('button').forEach((b) => b.classList.toggle('!text-white', b.dataset.status === status));
  list.innerHTML = '<p class="p-4 text-muted">Loading…</p>';
  try {
    const { claims } = await api(`/api/claims${status ? `?status=${status}` : ''}`);
    list.innerHTML = claims.length
      ? `<table class="data-table"><thead><tr><th class="!text-center">Claim</th><th class="!text-center">Item</th><th class="!text-center">Claimant</th><th class="!text-center">Submitted</th><th class="!text-center">Match</th><th class="!text-center">Status</th><th class="!text-center">Action</th></tr></thead><tbody>
        ${claims
          .map(
            (c) => `<tr><td class="!text-center">#${c.id}</td><td class="!text-center">${escapeHtml(c.item_title)}</td><td class="!text-center">${escapeHtml(c.claimant_name)}<br><span class="text-muted">${escapeHtml(c.claimant_role)}</span></td>
            <td class="!text-center">${formatDate(c.created_at)}</td><td class="!text-center">${scoreText(c.match_score)}</td><td class="!text-center">${badge(CLAIM_STATUS, c.status)}</td>
            <td class="!text-center"><a class="btn-primary min-h-9 px-3 py-1 text-sm" href="/claim-review?id=${c.id}">${c.status === 'pending' ? 'Review' : 'View'}</a></td></tr>`
          )
          .join('')}</tbody></table>`
      : '<p class="p-4 text-muted">No claims with this status.</p>';
  } catch (err) {
    list.innerHTML = '';
    showMessage(message, err.message);
  }
}

tabs.addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (!btn) return;
  status = btn.dataset.status;
  loadClaims();
});

releaseForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const claimCode = releaseForm.claimCode.value.trim().toUpperCase();
  if (!/^LF-[0-9A-F]{8}$/.test(claimCode)) return showMessage(message, 'Enter a claim code like LF-1A2B3C4D.');
  try {
    const { claim } = await api('/api/claims/release', { method: 'POST', body: { claimCode } });
    showMessage(message, `Released "${claim.item_title}" to ${claim.claimant_name}. Check their ID before handing it over.`, 'success');
    releaseForm.reset();
    loadSummary();
    loadClaims();
  } catch (err) {
    showMessage(message, err.message);
  }
});

await Promise.all([
  loadSummary().catch((err) => showMessage(message, err.message)),
  loadClaims()
]);
completePageLoading();
