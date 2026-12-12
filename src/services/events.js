// Node.js EventEmitter: controllers announce what happened; listeners send emails in the background
// so the HTTP response never waits for the email API.
import { EventEmitter } from 'node:events';
import { sendEmail } from './email.js';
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
claimEvents.on('claim:approved', ({ claim, item, claimant }) => {
  notify({
    to: claimant.email,
    subject: `Your claim for "${item.title}" was approved`,
    text: `Hi ${claimant.name},\n\nYour claim was approved. Bring a valid ID to the Security Office and show this claim code: ${claim.claim_code}\n\nYou can also open My Activities at ${config.appUrl}/my-claims to show the QR code.\n\nCampus Lost and Found`
  });
});

claimEvents.on('claim:rejected', ({ item, claimant, notes }) => {
  notify({
    to: claimant.email,
    subject: `Update on your claim for "${item.title}"`,
    text: `Hi ${claimant.name},\n\nYour claim could not be approved.\nReason: ${notes}\n\nIf you think this is a mistake, visit the Security Office with proof of ownership.\n\nCampus Lost and Found`
  });
});
