import { api, requireUser, escapeHtml, formatDate, formatAppointmentDateTime, showMessage, completePageLoading } from './common.js';

await requireUser(['staff']);

const list = document.getElementById('list');
const filters = document.getElementById('filters');
const message = document.getElementById('message');
const statuses = {
  referred: 'Referred',
  appointment_scheduled: 'Appointment scheduled',
  item_handed_off: 'Item handed to examiner',
  finding_recorded: 'Examiner finding recorded',
  closed: 'Closed',
  cancelled: 'Cancelled'
};
let filter = 'active';
let referrals = [];

function visibleReferrals() {
  if (filter === 'active') return referrals.filter((entry) => !['closed', 'cancelled'].includes(entry.status));
  if (filter === 'closed' || filter === 'cancelled') return referrals.filter((entry) => entry.status === filter);
  return referrals;
}

function render() {
  const rows = visibleReferrals();
  list.innerHTML = rows.length
    ? `<table class="data-table">
        <thead><tr><th>App referral ID</th><th>Item</th><th>Claimants</th><th>Status</th><th>Appointment</th><th>Examiner/lab reference</th><th>Last updated</th></tr></thead>
        <tbody>${rows.map((entry) => `<tr>
          <td><strong>FR-${String(entry.id).padStart(6, '0')}</strong></td>
          <td>${escapeHtml(entry.item_title)}</td>
          <td>${entry.claimants.map((claimant) => `<a class="text-brand-700 underline" href="/claim-review?id=${claimant.claim_id}">${escapeHtml(claimant.claimant_name)} <span class="text-muted">(Claim #${claimant.claim_id})</span></a>`).join('<br>')}</td>
          <td>${escapeHtml(statuses[entry.status] || entry.status)}</td>
          <td>${escapeHtml(formatAppointmentDateTime(entry.appointment_at) || 'Not scheduled')}</td>
          <td>${escapeHtml(entry.external_case_id || entry.report_reference || 'Not assigned')}</td>
          <td>${escapeHtml(formatDate(entry.updated_at))}</td>
        </tr>`).join('')}</tbody>
      </table>`
    : `<p class="p-4 text-muted">${filter === 'active' ? 'No active referral cases.' : 'No referral cases in this filter.'}</p>`;
}

async function loadReferrals() {
  list.innerHTML = '<p class="p-4 text-muted">Loading referral cases…</p>';
  try {
    ({ referrals } = await api('/api/forensics/referrals'));
    render();
  } catch (err) {
    list.innerHTML = '';
    showMessage(message, err.message);
  }
}

filters.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-filter]');
  if (!button) return;
  filter = button.dataset.filter;
  filters.querySelectorAll('button').forEach((entry) => {
    const active = entry.dataset.filter === filter;
    entry.setAttribute('aria-pressed', String(active));
    entry.classList.toggle('!bg-brand-900', active);
    entry.classList.toggle('!text-white', active);
  });
  render();
});

await loadReferrals();
completePageLoading();
