import { config } from '../config.js';
import * as Claims from '../models/claimModel.js';
import * as Referrals from '../models/forensicReferralModel.js';
import { findItemById } from '../models/itemModel.js';
import { nowIso } from '../utils/dates.js';
import { badRequest, notFound } from '../utils/httpError.js';
import { deleteGoogleCalendarEvent, googleCalendarConfigStatus, upsertGoogleCalendarEvent } from './googleCalendar.js';

const TERMINAL_STATUSES = ['closed', 'cancelled'];
const EVENT_DURATION_MINUTES = 60;
const singleLine = (value) => (typeof value === 'string' ? value.replace(/[\r\n]+/g, ' ').trim() : '');

function formatWallTime(date) {
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}T${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:00`;
}

function appointmentTimes(value) {
  const match = typeof value === 'string' && value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  if (!match) throw badRequest('Appointment date and time must use YYYY-MM-DDTHH:mm.');
  const [, year, month, day, hour, minute] = match.map(Number);
  const start = new Date(Date.UTC(year, month - 1, day, hour, minute));
  if (
    start.getUTCFullYear() !== year ||
    start.getUTCMonth() !== month - 1 ||
    start.getUTCDate() !== day ||
    hour > 23 ||
    minute > 59
  ) {
    throw badRequest('Appointment date and time must be a valid calendar date.');
  }
  const end = new Date(start.getTime() + EVENT_DURATION_MINUTES * 60_000);
  return { start: formatWallTime(start), end: formatWallTime(end) };
}

async function buildEvent(referral) {
  const { timeZone } = config.googleCalendar;
  const { start, end } = appointmentTimes(referral.appointment_at);
  const caseNumber = `FR-${String(referral.id).padStart(6, '0')}`;
  const [item, claims] = await Promise.all([
    findItemById(referral.item_id),
    Claims.listClaimantNamesByItem(referral.item_id)
  ]);
  if (!item) throw notFound('Item not found for referral calendar event.');
  const claimants = referral.claim_ids.map((claimId) =>
    singleLine(claims.find((claim) => claim.id === claimId)?.claimant_name) || `Claim #${claimId}`
  );
  const externalReference = singleLine(referral.external_case_id || referral.report_reference) || 'Not assigned';
  const appointmentsUrl = new URL('/appointments', config.appUrl).toString();
  return {
    summary: `${caseNumber} - External review appointment`,
    description: [
      'Staff-managed external review.',
      `Item: ${singleLine(item.title)}`,
      `Claimants: ${claimants.join(', ') || 'Not available'}`,
      `Examiner/lab: ${singleLine(referral.handoff_recipient) || 'Not assigned'}`,
      `Examiner/lab reference: ${externalReference}`,
      `Staff appointments: ${appointmentsUrl}`
    ].join('\n'),
    location: `${config.office.name}, ${config.office.location}`,
    start: { dateTime: start, timeZone },
    end: { dateTime: end, timeZone }
  };
}

async function saveSyncState(referralId, { eventId, status, error = null, syncedAt = null }) {
  const referral = await Referrals.updateCalendarSync(referralId, { eventId, status, error, syncedAt });
  return { referral, status, message: error };
}

export async function syncReferralCalendar(referralId) {
  const referral = await Referrals.findReferralById(referralId);
  if (!referral) throw notFound('Referral not found.');
  if (!referral.appointment_at) throw badRequest('Set an appointment date before syncing to Google Calendar.');
  if (TERMINAL_STATUSES.includes(referral.status)) return cancelReferralCalendar(referralId);

  const setup = googleCalendarConfigStatus();
  if (!setup.configured) {
    const status = referral.google_calendar_event_id ? 'failed' : 'not_configured';
    const error = referral.google_calendar_event_id
      ? 'Google Calendar credentials are missing; the existing event could not be updated.'
      : null;
    const result = await saveSyncState(referralId, {
      eventId: referral.google_calendar_event_id,
      status,
      error
    });
    return { ...result, message: error || setup.message };
  }

  let eventId;
  try {
    eventId = await upsertGoogleCalendarEvent(referral.google_calendar_event_id, await buildEvent(referral));
  } catch (error) {
    console.error(`[calendar] sync failed for referral ${referralId}: ${error.message}`);
    return saveSyncState(referralId, {
      eventId: referral.google_calendar_event_id,
      status: 'failed',
      error: error.message.slice(0, 500)
    });
  }
  return saveSyncState(referralId, {
    eventId,
    status: 'synced',
    syncedAt: nowIso()
  });
}

export async function syncAllReferralCalendars() {
  const setup = googleCalendarConfigStatus();
  if (!setup.configured) {
    return { total: 0, synced: 0, removed: 0, failed: 0, message: setup.message };
  }

  const referrals = await Referrals.listAllReferrals();
  const targets = referrals.filter((referral) => (
    TERMINAL_STATUSES.includes(referral.status)
      ? Boolean(referral.google_calendar_event_id)
      : Boolean(referral.appointment_at)
  ));
  const summary = { total: targets.length, synced: 0, removed: 0, failed: 0 };

  for (const referral of targets) {
    const result = TERMINAL_STATUSES.includes(referral.status)
      ? await cancelReferralCalendar(referral.id)
      : await syncReferralCalendar(referral.id);
    if (result.status === 'synced') summary.synced += 1;
    else if (result.status === 'cancelled') summary.removed += 1;
    else if (result.status === 'failed') summary.failed += 1;
  }

  return summary;
}

export async function cancelReferralCalendar(referralId) {
  const referral = await Referrals.findReferralById(referralId);
  if (!referral) throw notFound('Referral not found.');
  if (!referral.google_calendar_event_id) {
    return saveSyncState(referralId, { eventId: null, status: 'cancelled' });
  }

  const setup = googleCalendarConfigStatus();
  if (!setup.configured) {
    const message = 'Google Calendar credentials are missing; the existing event could not be removed.';
    console.error(`[calendar] cleanup failed for referral ${referralId}: ${message}`);
    return saveSyncState(referralId, {
      eventId: referral.google_calendar_event_id,
      status: 'failed',
      error: message
    });
  }

  try {
    await deleteGoogleCalendarEvent(referral.google_calendar_event_id);
  } catch (error) {
    console.error(`[calendar] cleanup failed for referral ${referralId}: ${error.message}`);
    return saveSyncState(referralId, {
      eventId: referral.google_calendar_event_id,
      status: 'failed',
      error: error.message.slice(0, 500)
    });
  }
  return saveSyncState(referralId, {
    eventId: null,
    status: 'cancelled',
    syncedAt: nowIso()
  });
}
