// Node.js EventEmitter: controllers announce what happened; listeners send emails in the background
// so the HTTP response never waits for the email API.
import { EventEmitter } from 'node:events';
import { escapeHtml, sendEmail } from './email.js';
import { config } from '../config.js';

export const claimEvents = new EventEmitter();

function notify(message) {
  // Promise chain with .then / .catch / .finally (the rest of the app uses async/await).
  sendEmail(message)
    .then(() => console.log(`[email] accepted by Brevo: ${message.subject}`))
    .catch((err) => console.error(`[email] failed: ${err.message}`))
    .finally(() => claimEvents.emit('email:done', message));
}

// Listener callbacks
export function buildClaimApprovedEmail({ claim, item, claimant }, appUrl = config.appUrl) {
  const activitiesUrl = new URL('/my-claims', appUrl).toString();
  const text = `Hi ${claimant.name},\n\nYour claim was approved. Bring a valid ID to the Security Office and show this claim code: ${claim.claim_code}\n\nYou can also open My Activities to show the QR code:\n${activitiesUrl}\n\nCampus Lost and Found`;
  const html = `
    <div style="max-width:600px;margin:0 auto;font-family:Arial,sans-serif;color:#1a1d21;line-height:1.6">
      <p>Hi ${escapeHtml(claimant.name)},</p>
      <p>Your claim for <strong>${escapeHtml(item.title)}</strong> was approved. Bring a valid ID to the Security Office and show this claim code:</p>
      <p style="font-size:22px;font-weight:bold;letter-spacing:1px">${escapeHtml(claim.claim_code)}</p>
      <p>Open My Activities to view your QR code:</p>
      <p><a href="${escapeHtml(activitiesUrl)}" style="display:inline-block;padding:12px 18px;border-radius:6px;background-color:#fecd06;color:#163b62;text-decoration:none;font-weight:bold">Open My Activities</a></p>
      <p>If the button does not work, visit <a href="${escapeHtml(activitiesUrl)}">${escapeHtml(activitiesUrl)}</a>.</p>
      <p>Campus Lost and Found</p>
    </div>`;
  return {
    to: claimant.email,
    subject: `Your claim for "${item.title}" was approved`,
    text,
    html
  };
}

export function buildForensicReferralEmail({ claim, item, referral }) {
  const text = `Hi ${claim.claimant_name},\n\nStaff have opened an external review case concerning your claim on "${item.title}". This does not decide the claim. Staff will contact you about any appointment or information needed. The website does not send case materials to an examiner and cannot collect fingerprints; do not send fingerprint images or biometric data through the website.\n\nReferral case ID: FR-${String(referral.id).padStart(6, '0')}\n\nCampus Lost and Found`;
  return {
    to: claim.claimant_email,
    subject: `External review case opened for your claim on "${item.title}"`,
    text
  };
}

function formatAppointmentAt(value) {
  const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  if (!match) throw new Error('Appointment date and time must use YYYY-MM-DDTHH:mm.');
  const [, year, month, day, hour, minute] = match.map(Number);
  const wallTime = new Date(Date.UTC(year, month - 1, day, hour, minute));
  const formatted = new Intl.DateTimeFormat('en-PH', {
    dateStyle: 'full',
    timeStyle: 'short',
    timeZone: 'UTC'
  }).format(wallTime);
  return `${formatted} Philippine Time`;
}

export function buildForensicAppointmentEmail({ claim, item, referral }, appUrl = config.appUrl) {
  const activitiesUrl = new URL('/my-claims', appUrl).toString();
  const { name: officeName, location: officeLocation, contactEmail, contactPhone } = config.office;
  const officeContact = `${contactEmail} | ${contactPhone}`;
  const appointment = formatAppointmentAt(referral.appointment_at);
  const text = `Hi ${claim.claimant_name},\n\nAn appointment has been scheduled for the external review of your claim on "${item.title}". Please report to the ${officeName} at the scheduled time. A qualified external examiner will conduct the examination. Do not send fingerprint images or biometric data through the website.\n\nReferral case ID: FR-${String(referral.id).padStart(6, '0')}\nAppointment: ${appointment}\n\nView your claim in My Activities: ${activitiesUrl}\n\nRegards,\nCampus Lost and Found\n${officeName}\nLocation: ${officeLocation}\nContact: ${officeContact}`;
  const html = `
    <div style="max-width:600px;margin:0 auto;font-family:Arial,sans-serif;color:#1a1d21;line-height:1.6">
      <p>Hi ${escapeHtml(claim.claimant_name)},</p>
      <p>An appointment has been scheduled for the external review of your claim on <strong>${escapeHtml(item.title)}</strong>. Please report to the <strong>${escapeHtml(officeName)}</strong> at the scheduled time. A qualified external examiner will conduct the examination.</p>
      <p><strong>Referral case ID:</strong> FR-${String(referral.id).padStart(6, '0')}<br>
      <strong>Appointment:</strong> ${escapeHtml(appointment)}</p>
      <p>Do not send fingerprint images or biometric data through the website.</p>
      <p><a href="${escapeHtml(activitiesUrl)}" style="display:inline-block;padding:12px 18px;border-radius:6px;background-color:#fecd06;color:#163b62;text-decoration:none;font-weight:bold">Open My Activities</a></p>
      <p>If the button does not work, visit <a href="${escapeHtml(activitiesUrl)}">${escapeHtml(activitiesUrl)}</a>.</p>
      <p>Regards,<br>Campus Lost and Found<br>${escapeHtml(officeName)}<br>${escapeHtml(officeLocation)}<br>Contact: ${escapeHtml(officeContact)}</p>
    </div>`;
  return {
    to: claim.claimant_email,
    subject: `Appointment update for your claim on "${item.title}"`,
    text,
    html
  };
}

claimEvents.on('claim:approved', (details) => {
  notify(buildClaimApprovedEmail(details));
});

claimEvents.on('forensic:referral-created', (details) => {
  notify(buildForensicReferralEmail(details));
});

claimEvents.on('forensic:appointment-scheduled', (details) => {
  notify(buildForensicAppointmentEmail(details));
});

claimEvents.on('claim:rejected', ({ item, claimant, notes }) => {
  notify({
    to: claimant.email,
    subject: `Update on your claim for "${item.title}"`,
    text: `Hi ${claimant.name},\n\nYour claim could not be approved.\nReason: ${notes}\n\nIf you think this is a mistake, visit the Security Office with proof of ownership.\n\nCampus Lost and Found`
  });
});
