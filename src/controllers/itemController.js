import * as Items from '../models/itemModel.js';
import { findCategory, findLocation } from '../models/lookupModel.js';
import { listClaims, findActiveClaim } from '../models/claimModel.js';
import { logActivity, listActivity } from '../models/activityModel.js';
import { validateItemInput } from '../services/validation.js';
import { savePhoto } from '../services/photoStorage.js';
import { CLAIMABLE_STATUSES, ITEM_STATUSES, PUBLIC_STATUSES, canTransition, isValidStatus, manualNextStatuses } from '../services/itemStatus.js';
import { isStaff } from '../middleware/auth.js';
import { badRequest, conflict, notFound } from '../utils/httpError.js';
import { parseId, withoutKeys } from './helpers.js';
import { OTHER_LOCATION } from '../data/locations.js';

const PRIVATE = ['private_details', 'private_answers'];

async function validateItemRequest(body) {
  const categoryId = Number(body?.categoryId);
  const category = Number.isInteger(categoryId) && categoryId > 0 ? await findCategory(categoryId) : null;
  const locationId = Number(body?.locationId);
  const location = Number.isInteger(locationId) && locationId > 0 ? await findLocation(locationId) : null;
  const input = validateItemInput(body, new Date(), category?.questions ?? null, location?.name === OTHER_LOCATION);
  if (!category) throw badRequest('Choose a valid category.');
  if (!location) throw badRequest('Choose a valid location.');
  return input;
}

// GET /api/items?q=&category=&location=&status=&from=&to=&page=&limit=
export async function listItems(req, res) {
  const { q, category, location, status, from, to } = req.query;
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 12));

  let statuses;
  if (isStaff(req.user)) {
    statuses = status ? [status] : undefined;
  } else {
    statuses = status && PUBLIC_STATUSES.includes(status) ? [status] : PUBLIC_STATUSES;
  }
  if (statuses && !statuses.every(isValidStatus)) throw badRequest('Unknown status filter.');

  const filters = {
    q: typeof q === 'string' ? q.trim().slice(0, 80) : '',
    categoryId: Number(category) || null,
    locationId: Number(location) || null,
    statuses,
    from: /^\d{4}-\d{2}-\d{2}$/.test(from) ? from : null,
    to: /^\d{4}-\d{2}-\d{2}$/.test(to) ? to : null
  };
  const { total, rows } = await Items.listItems(filters, { limit, offset: (page - 1) * limit });
  res.json({
    items: rows.map((row) => withoutKeys(row, PRIVATE)),
    page,
    limit,
    total,
    pages: Math.max(1, Math.ceil(total / limit))
  });
}

// GET /api/items/mine: items the current user reported
export async function listMyItems(req, res) {
  const { rows } = await Items.listItems({ reportedBy: req.user.id }, { limit: 100, offset: 0 });
  res.json({ items: rows.map((row) => withoutKeys(row, PRIVATE)) });
}

// GET /api/items/:id
export async function getItem(req, res) {
  const id = parseId(req.params.id, 'item id');
  const item = await Items.findItemById(id);
  if (!item) throw notFound('Item not found.');
  const category = await findCategory(item.category_id);

  if (isStaff(req.user)) {
    const [claims, activity] = await Promise.all([listClaims({ itemId: id }), listActivity(id)]);
    return res.json({
      item,
      questions: category.questions,
      claims: claims.map((c) => withoutKeys(c, ['answers'])),
      activity,
      next_statuses: manualNextStatuses(item.status).map((value) => ({ value, label: ITEM_STATUSES[value] }))
    });
  }

  const myClaim = await findActiveClaim(id, req.user.id);
  const visible = PUBLIC_STATUSES.includes(item.status) || item.reported_by === req.user.id || Boolean(myClaim);
  if (!visible) throw notFound('Item not found.');
  res.json({
    item: withoutKeys(item, PRIVATE),
    questions: category.questions,
    my_claim: myClaim || null,
    can_claim: CLAIMABLE_STATUSES.includes(item.status) && !myClaim && item.reported_by !== req.user.id
  });
}

// POST /api/items (multipart/form-data, optional "photo")
export async function createItem(req, res) {
  const input = await validateItemRequest(req.body);
  const photoUrl = await savePhoto(req.file);
  const staff = isStaff(req.user);
  const item = await Items.createItem({
    ...input,
    photoUrl,
    status: staff ? 'in_custody' : 'reported',
    reportedBy: req.user.id
  });
  await logActivity(item.id, req.user.id, staff ? 'received' : 'reported', staff ? 'Logged directly into custody by staff' : 'Reported by finder');
  res.status(201).json({ item: staff ? item : withoutKeys(item, PRIVATE) });
}

// PUT /api/items/:id (staff)
export async function updateItem(req, res) {
  const id = parseId(req.params.id, 'item id');
  const existing = await Items.findItemById(id);
  if (!existing) throw notFound('Item not found.');
  const input = await validateItemRequest(req.body);
  const photoUrl = await savePhoto(req.file);
  const item = await Items.updateItem(id, { ...input, photoUrl });
  await logActivity(id, req.user.id, 'edited', 'Item details updated');
  res.json({ item });
}

// PATCH /api/items/:id/status (staff) body: { status }
export async function changeStatus(req, res) {
  const id = parseId(req.params.id, 'item id');
  const { status } = req.body || {};
  if (!isValidStatus(status)) throw badRequest('Unknown status.');
  const item = await Items.findItemById(id);
  if (!item) throw notFound('Item not found.');
  if (!canTransition(item.status, status) || !manualNextStatuses(item.status).includes(status)) {
    throw conflict(`Cannot change status from "${ITEM_STATUSES[item.status]}" to "${ITEM_STATUSES[status]}".`);
  }
  const updated = await Items.setItemStatus(id, status);
  await logActivity(id, req.user.id, 'status_changed', `${item.status} -> ${status}`);
  res.json({ item: updated });
}

// DELETE /api/items/:id (staff)
export async function deleteItem(req, res) {
  const id = parseId(req.params.id, 'item id');
  const item = await Items.findItemById(id);
  if (!item) throw notFound('Item not found.');
  await Items.deleteItem(id);
  res.status(204).end();
}
