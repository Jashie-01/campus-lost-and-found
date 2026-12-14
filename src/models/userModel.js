import { query, queryOne } from '../db/index.js';
import { nowIso } from '../utils/dates.js';

const PUBLIC_FIELDS = 'id, name, email, role, id_number, created_at';

export const findUserByEmail = (email) => queryOne('SELECT * FROM users WHERE email = $1', [email]);
export const findUserById = (id) => queryOne(`SELECT ${PUBLIC_FIELDS} FROM users WHERE id = $1`, [id]);
export const findUserCredentialsById = (id) =>
  queryOne('SELECT id, password_hash FROM users WHERE id = $1', [id]);

export async function createUser({ name, email, passwordHash, role, idNumber }) {
  return queryOne(
    `INSERT INTO users (name, email, password_hash, role, id_number, created_at)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING ${PUBLIC_FIELDS}`,
    [name, email, passwordHash, role, idNumber, nowIso()]
  );
}

export const updateUserProfile = (id, { name, email, idNumber }) =>
  queryOne(
    `UPDATE users SET name = $1, email = $2, id_number = $3 WHERE id = $4 RETURNING ${PUBLIC_FIELDS}`,
    [name, email, idNumber, id]
  );

export const updateUserPassword = (id, passwordHash) =>
  queryOne('UPDATE users SET password_hash = $1 WHERE id = $2 RETURNING id', [passwordHash, id]);

export async function countUsersByRole() {
  const rows = await query('SELECT role, CAST(COUNT(*) AS INTEGER) AS total FROM users GROUP BY role');
  return Object.fromEntries(rows.map((r) => [r.role, Number(r.total)]));
}
