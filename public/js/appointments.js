import { api, requireUser, escapeHtml, formatAppointmentDateTime, showMessage, completePageLoading } from './common.js';

await requireUser(['staff']);

const list = document.getElementById('list');
const filters = document.getElementById('filters');
const message = document.getElementById('message');
const syncCalendarButton = document.getElementById('sync-calendar');
const openGoogleCalendar = document.getElementById('open-google-calendar');
const googleCalendarFrame = document.getElementById('google-calendar-frame');
const calendarUnavailable = document.getElementById('calendar-unavailable');
let filter = 'upcoming';
let calendar = { configured: false, status: 'not_configured', message: 'Google Calendar status is unavailable.' };
let appointments = [];

function isUpcoming(value) {
  const appointment = formatAppointmentDateTime(value);
  if (!appointment) return false;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(new Date());
  const nowParts = Object.fromEntries(parts.map(({ type, value: partValue }) => [type, partValue]));
  const now = `${nowParts.year}-${nowParts.month}-${nowParts.day}T${nowParts.hour}:${nowParts.minute}`;
  return value >= now;
}

function filteredAppointments() {
  if (filter === 'upcoming') {
    return appointments.filter((entry) => (
      isUpcoming(entry.appointment_at) &&
      (!['closed', 'cancelled'].includes(entry.status) || entry.calendar_sync_status === 'failed')
    ));
  }
  if (filter === 'past') return appointments.filter((entry) => !isUpcoming(entry.appointment_at));
  return appointments;
}

function render() {
  const rows = filteredAppointments().slice().sort((left, right) => left.appointment_at.localeCompare(right.appointment_at));
  list.innerHTML = rows.length
    ? `<table class="data-table">
        <thead><tr><th>Appointment</th><th>Referral case</th><th>Item</th><th>Claimants</th><th>Case status</th><th>Calendar sync</th><th>Action</th></tr></thead>
        <tbody>${rows.map((entry) => {
          const syncState = entry.calendar_sync_status || 'not_configured';
          const syncLabel = {
            synced: 'Synced',
            failed: 'Sync failed',
            cancelled: 'Calendar event removed',
            not_configured: 'Not configured'
          }[syncState] || syncState;
          return `<tr>
            <td>${escapeHtml(formatAppointmentDateTime(entry.appointment_at) || 'Invalid appointment time')}</td>
            <td>FR-${String(entry.id).padStart(6, '0')}</td>
            <td>${escapeHtml(entry.item_title)}</td>
            <td>${entry.claimants.map((claimant) => escapeHtml(claimant.claimant_name)).join(', ')}</td>
            <td>${escapeHtml(entry.status.replaceAll('_', ' '))}</td>
            <td><span>${escapeHtml(syncLabel)}</span>${entry.calendar_sync_error ? `<p class="mt-1 text-xs text-red-700">${escapeHtml(entry.calendar_sync_error)}</p>` : ''}</td>
            <td class="flex flex-wrap gap-2">
              <a class="btn-primary min-h-9 px-3 py-1 text-sm whitespace-nowrap" href="/claim-review?id=${entry.claimants[0]?.claim_id || ''}">Open case</a>
            </td>
          </tr>`;
        }).join('')}</tbody>
      </table>`
    : `<p class="p-4 text-muted">${filter === 'upcoming' ? 'No upcoming appointments.' : filter === 'past' ? 'No past appointments.' : 'No appointments have been scheduled.'}</p>`;
}

async function load() {
  list.innerHTML = '<p class="p-4 text-muted">Loading appointments…</p>';
  try {
    const [statusResponse, referralResponse] = await Promise.all([
      api('/api/forensics/calendar-status'),
      api('/api/forensics/referrals')
    ]);
    calendar = statusResponse.calendar;
    appointments = referralResponse.referrals.filter((entry) => entry.appointment_at);
    syncCalendarButton.disabled = false;
    openGoogleCalendar.hidden = !calendar.calendarUrl;
    googleCalendarFrame.hidden = !calendar.calendarUrl;
    calendarUnavailable.hidden = Boolean(calendar.calendarUrl);
    if (calendar.calendarUrl) {
      openGoogleCalendar.href = calendar.calendarUrl;
      googleCalendarFrame.src = calendar.calendarUrl;
    }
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

syncCalendarButton.addEventListener('click', async () => {
  syncCalendarButton.disabled = true;
  syncCalendarButton.textContent = 'Syncing calendar…';
  try {
    const { calendarSync } = await api('/api/forensics/calendar-sync', { method: 'POST' });
    const { total, synced, removed, failed } = calendarSync;
    if (calendarSync.message && !calendar.configured) {
      showMessage(message, calendarSync.message);
    } else if (total === 0) {
      showMessage(message, 'There are no app-managed referral appointments to sync.', 'info');
    } else {
      showMessage(
        message,
        `Calendar sync finished: ${synced} appointment(s) synced, ${removed} closed/cancelled event(s) removed, ${failed} failed. Check the table for errors.`,
        failed ? 'error' : 'success'
      );
    }
    await load();
  } catch (err) {
    showMessage(message, err.message);
  } finally {
    syncCalendarButton.textContent = 'Sync calendar';
    syncCalendarButton.disabled = false;
  }
});

await load();
completePageLoading();
