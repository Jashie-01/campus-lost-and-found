import { parseId } from './helpers.js';
import { claimEvents } from '../services/events.js';
import * as Claims from '../models/claimModel.js';
import { findItemById } from '../models/itemModel.js';
import * as Referrals from '../models/forensicReferralModel.js';
import { createForensicReferral, getForensicsOverview, updateForensicReferral } from '../services/forensicReferral.js';
import { cancelReferralCalendar, syncAllReferralCalendars, syncReferralCalendar } from '../services/referralCalendarSync.js';
import { googleCalendarConfigStatus, googleCalendarPageUrl } from '../services/googleCalendar.js';

export async function list(req, res) {
  const referrals = await Referrals.listAllReferrals();
  const itemIds = [...new Set(referrals.map((referral) => referral.item_id))];
  const claimsByItem = new Map(
    await Promise.all(
      itemIds.map(async (itemId) => [itemId, await Claims.listClaims({ itemId })])
    )
  );

  res.json({
    referrals: referrals.map((referral) => {
      const claims = claimsByItem.get(referral.item_id) || [];
      return {
        id: referral.id,
        item_id: referral.item_id,
        item_title: referral.item_title,
        claim_ids: referral.claim_ids,
        claimants: referral.claim_ids
          .map((claimId) => claims.find((claim) => claim.id === claimId))
          .filter(Boolean)
          .map((claim) => ({
            claim_id: claim.id,
            claimant_name: claim.claimant_name,
            status: claim.status,
            match_score: claim.match_score
          })),
        reason: referral.reason,
        external_case_id: referral.external_case_id || referral.report_reference,
        appointment_at: referral.appointment_at,
        finding: referral.finding,
        calendar_sync_status: referral.calendar_sync_status,
        calendar_sync_error: referral.calendar_sync_error,
        status: referral.status,
        created_at: referral.created_at,
        updated_at: referral.updated_at
      };
    })
  });
}

export function calendarStatus(req, res) {
  const calendar = googleCalendarConfigStatus();
  res.json({
    calendar: {
      ...calendar,
      calendarUrl: calendar.configured ? googleCalendarPageUrl() : null
    }
  });
}

export async function syncCalendar(req, res) {
  const result = await syncReferralCalendar(parseId(req.params.referralId, 'referral id'));
  res.json({
    referral: result.referral,
    calendarSync: { status: result.status, message: result.message }
  });
}

export async function syncAllCalendar(req, res) {
  res.json({ calendarSync: await syncAllReferralCalendars() });
}

export async function overview(req, res) {
  res.json(await getForensicsOverview(parseId(req.params.id, 'item id')));
}

export async function create(req, res) {
  const result = await createForensicReferral(parseId(req.params.id, 'item id'), req.user.id, req.body);
  for (const claim of result.claimants) {
    claimEvents.emit('forensic:referral-created', {
      claim,
      item: { title: claim.item_title },
      referral: result.referral
    });
  }
  res.status(201).json({ referral: result.referral });
}

export async function update(req, res) {
  const itemId = parseId(req.params.id, 'item id');
  const referralId = parseId(req.params.referralId, 'referral id');
  const previous = await Referrals.findReferralById(referralId);
  const referral = await updateForensicReferral(
    itemId,
    referralId,
    req.user.id,
    req.body
  );
  let calendarSync;
  const appointmentChanged = referral.appointment_at !== previous?.appointment_at;
  const examinerReferenceChanged = referral.external_case_id !== previous?.external_case_id;
  const examinerChanged = referral.handoff_recipient !== previous?.handoff_recipient;
  if (req.body?.cancel === true) {
    calendarSync = await cancelReferralCalendar(referralId);
  } else if (
    (appointmentChanged || examinerReferenceChanged || examinerChanged)
    && (previous?.appointment_at || referral.appointment_at)
  ) {
    calendarSync = await syncReferralCalendar(referralId);
    if (appointmentChanged) {
      const [item, claims] = await Promise.all([findItemById(itemId), Claims.listClaims({ itemId })]);
      for (const claim of claims.filter((entry) => referral.claim_ids.includes(entry.id))) {
        claimEvents.emit('forensic:appointment-scheduled', { claim, item, referral });
      }
    }
  }
  res.json({
    referral: calendarSync?.referral || referral,
    ...(calendarSync ? { calendarSync: { status: calendarSync.status, message: calendarSync.message } } : {})
  });
}
