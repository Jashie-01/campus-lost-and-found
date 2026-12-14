// Node.js EventEmitter: controllers announce what happened; listeners send emails in the background
// so the HTTP response never waits for the email API.
import { EventEmitter } from 'node:events';
import { escapeHtml, sendEmail } from './email.js';
import { config } from '../config.js';

export const claimEvents = new EventEmitter();

function notify(message) {
  // Promise chain with .then / .catch / .finally (the rest of the app uses async/await).
  sendEmail(message)
    .then((result) => console.log(`[email] ${result?.simulated ? 'simulated' : 'sent'}: ${message.subject}`))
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

claimEvents.on('claim:approved', (details) => {
  notify(buildClaimApprovedEmail(details));
});

claimEvents.on('claim:rejected', ({ item, claimant, notes }) => {
  notify({
    to: claimant.email,
    subject: `Update on your claim for "${item.title}"`,
    text: `Hi ${claimant.name},\n\nYour claim could not be approved.\nReason: ${notes}\n\nIf you think this is a mistake, visit the Security Office with proof of ownership.\n\nCampus Lost and Found`
  });
});
