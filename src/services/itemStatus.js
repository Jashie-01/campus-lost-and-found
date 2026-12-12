// The life cycle of a found item. canTransition() is the single source of truth for status changes.
export const ITEM_STATUSES = {
  reported: 'Reported (not yet turned in)',
  in_custody: 'Held by staff',
  claim_pending: 'Claim pending',
  awaiting_pickup: 'Awaiting pickup',
  released: 'Released to owner',
  donated: 'Donated',
  disposed: 'Disposed'
};

const TRANSITIONS = {
  reported: ['in_custody', 'disposed'],
  in_custody: ['claim_pending', 'donated', 'disposed'],
  claim_pending: ['in_custody', 'awaiting_pickup'],
  awaiting_pickup: ['released'],
  released: [],
  donated: [],
  disposed: []
};

// Statuses a student or faculty member can claim.
export const CLAIMABLE_STATUSES = ['in_custody', 'claim_pending'];
export const PUBLIC_STATUSES = ['reported', ...CLAIMABLE_STATUSES];
// Statuses counted as "still unclaimed" for the aging report.
export const UNCLAIMED_STATUSES = ['reported', 'in_custody', 'claim_pending'];

export const isValidStatus = (status) => Object.hasOwn(ITEM_STATUSES, status);

export function canTransition(from, to) {
  if (!isValidStatus(from) || !isValidStatus(to)) return false;
  return TRANSITIONS[from].includes(to);
}

// Statuses a staff member may set by hand from the Items page (the rest happen through claims).
// Claim-related statuses (claim_pending, awaiting_pickup, released) only change through the claims workflow.
export function manualNextStatuses(from) {
  if (!['reported', 'in_custody'].includes(from)) return [];
  return TRANSITIONS[from].filter((s) => s !== 'claim_pending');
}
