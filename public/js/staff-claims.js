import { api, requireUser, escapeHtml, formatDate, badge, CLAIM_STATUS, showMessage } from './common.js';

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
    ['In custody', (items.in_custody || 0) + (items.claim_pending || 0)],
    ['Released', items.released || 0]
  ];
  document.getElementById('summary').innerHTML = tiles
    .map(([label, n]) => `<div class="card p-4"><p class="text-sm text-muted">${label}</p><p class="font-display text-3xl font-bold">${n}</p></div>`)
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
      ? `<table class="data-table"><thead><tr><th>Claim</th><th>Item</th><th>Claimant</th><th>Submitted</th><th>Match</th><th>Status</th><th></th></tr></thead><tbody>
        ${claims
          .map(
            (c) => `<tr><td>#${c.id}</td><td>${escapeHtml(c.item_title)}</td><td>${escapeHtml(c.claimant_name)}<br><span class="text-muted">${escapeHtml(c.claimant_role)}</span></td>
            <td>${formatDate(c.created_at)}</td><td>${scoreText(c.match_score)}</td><td>${badge(CLAIM_STATUS, c.status)}</td>
            <td><a class="link font-medium" href="/claim-review?id=${c.id}">${c.status === 'pending' ? 'Review' : 'View'}</a></td></tr>`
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

loadSummary().catch((err) => showMessage(message, err.message));
loadClaims();
