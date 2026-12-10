import { query } from '../db/index.js';
import { nowIso } from '../utils/dates.js';

export const logActivity = (itemId, actorId, action, details = null) =>
  query('INSERT INTO item_activity (item_id, actor_id, action, details, created_at) VALUES ($1, $2, $3, $4, $5)', [
    itemId,
    actorId,
    action,
    details,
    nowIso()
  ]);

export const listActivity = (itemId) =>
  query(
    `SELECT a.id, a.action, a.details, a.created_at, u.name AS actor_name, u.role AS actor_role
     FROM item_activity a LEFT JOIN users u ON u.id = a.actor_id
     WHERE a.item_id = $1 ORDER BY a.created_at DESC, a.id DESC`,
    [itemId]
  );
