import { api, requireUser, escapeHtml, formatDate, badge, CLAIM_STATUS, ITEM_STATUS, showMessage, confirmDialog, completePageLoading } from './common.js';

await requireUser(['student', 'faculty']);
const claimsEl = document.getElementById('claims');
const reportsEl = document.getElementById('reports');
const message = document.getElementById('message');

function claimCard(c) {
  const approved = c.status === 'approved' && c.claim_code;
  return `<article class="card p-5 flex flex-wrap gap-5 justify-between">
    <div class="flex flex-col gap-2 min-w-[240px] flex-1">
      <div class="flex flex-wrap gap-2 items-center">${badge(CLAIM_STATUS, c.status)}<span class="text-sm text-muted">Claim #${c.id} · submitted ${formatDate(c.created_at)}</span></div>
      <h3 class="text-lg font-semibold"><a class="link text-ink" href="/item?id=${c.item_id}">${escapeHtml(c.item_title)}</a></h3>
      ${c.decision_notes && c.status === 'rejected' ? `<p class="text-sm">Reason: ${escapeHtml(c.decision_notes)}</p>` : ''}
      ${approved ? `<p class="text-sm">Claim code</p><p class="font-display text-2xl font-bold tracking-wider">${escapeHtml(c.claim_code)}</p>` : ''}
      ${c.status === 'pending' ? `<button class="btn-outline self-start" data-withdraw="${c.id}">Withdraw claim</button>` : ''}
    </div>
    ${approved ? `<figure class="flex flex-col items-center gap-1"><img class="qr w-40 h-40 border border-line rounded-lg" src="/api/claims/${c.id}/qr" alt="QR code for claim code ${escapeHtml(c.claim_code)}"><figcaption class="text-xs text-muted">Show this at the office</figcaption></figure>` : ''}
  </article>`;
}

async function load() {
  try {
    const [{ claims }, { items }] = await Promise.all([api('/api/claims'), api('/api/items/mine')]);
    claimsEl.innerHTML = claims.length
      ? claims.map(claimCard).join('')
      : '<p class="card p-5 text-muted">You have no claims yet. <a class="link" href="/">Browse found items</a>.</p>';
    // goQR may be down: fall back to the text code that is already on the card.
    claimsEl.querySelectorAll('img.qr').forEach((img) =>
      img.addEventListener('error', () => {
        img.replaceWith(Object.assign(document.createElement('p'), { className: 'text-sm text-muted max-w-40', textContent: 'QR code unavailable right now. Show the claim code instead.' }));
      })
    );
    reportsEl.innerHTML = items.length
      ? `<table class="data-table"><thead><tr><th class="!text-center">Item</th><th class="!text-center">Found</th><th class="!text-center">Location</th><th class="!text-center">Status</th></tr></thead><tbody>
          ${items.map((i) => `<tr><td class="!text-center">${escapeHtml(i.title)}</td><td class="!text-center">${formatDate(i.date_found)}</td><td class="!text-center">${escapeHtml(i.location)}</td><td class="!text-center">${badge(ITEM_STATUS, i.status)}</td></tr>`).join('')}
        </tbody></table>`
      : '<p class="p-4 text-muted">You have not reported any found items.</p>';
  } catch (err) {
    showMessage(message, err.message);
  }
}

claimsEl.addEventListener('click', async (e) => {
  const btn = e.target.closest('button[data-withdraw]');
  if (
    !btn ||
    !(await confirmDialog({
      title: 'Withdraw this claim?',
      message: 'You can no longer track this claim after withdrawing it.',
      confirmLabel: 'Withdraw',
      danger: true
    }))
  ) return;
  try {
    await api(`/api/claims/${btn.dataset.withdraw}`, { method: 'DELETE' });
    showMessage(message, 'Claim withdrawn.', 'success');
    load();
  } catch (err) {
    showMessage(message, err.message);
  }
});

await load();
completePageLoading();
