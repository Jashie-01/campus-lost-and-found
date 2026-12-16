// Database access layer. Two drivers share one async API:
//   - PostgreSQL (pg) when DATABASE_URL is set: used on Render with a free Neon/Supabase database.
//   - SQLite (built-in node:sqlite) otherwise: zero setup for local development and tests.
// All SQL in the models uses $1, $2 ... placeholders; the SQLite driver converts them to "?".
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.js';
import { schemaFor } from './schema.js';

let driver = null;

// Convert "$1 ... $2 ... $1" into "? ... ? ... ?" and order the values to match.
export function toSqlite(sql, params = []) {
  const values = [];
  const text = sql.replace(/\$(\d+)/g, (_, n) => {
    const value = params[Number(n) - 1];
    values.push(value === undefined ? null : typeof value === 'boolean' ? Number(value) : value);
    return '?';
  });
  return { text, values };
}

async function createSqliteDriver(file) {
  const { DatabaseSync } = await import('node:sqlite');
  if (file !== ':memory:') await fs.mkdir(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON;');
  return {
    dialect: 'sqlite',
    async query(sql, params) {
      const { text, values } = toSqlite(sql, params);
      return db.prepare(text).all(...values);
    },
    async exec(sql) {
      db.exec(sql);
    },
    async close() {
      db.close();
    }
  };
}

async function createPgDriver(url) {
  const { default: pg } = await import('pg');
  const local = /localhost|127\.0\.0\.1/.test(url);
  const pool = new pg.Pool({ connectionString: url, ssl: local ? false : { rejectUnauthorized: false }, max: 5 });
  return {
    dialect: 'pg',
    async query(sql, params = []) {
      const result = await pool.query(sql, params.map((v) => (v === undefined ? null : v)));
      return result.rows;
    },
    async exec(sql) {
      await pool.query(sql);
    },
    async close() {
      await pool.end();
    }
  };
}

// options.file forces SQLite (tests pass ':memory:').
export async function initDb(options = {}) {
  if (driver) return driver;
  driver = options.file || !config.databaseUrl
    ? await createSqliteDriver(options.file || config.sqliteFile)
    : await createPgDriver(config.databaseUrl);
  await driver.exec(schemaFor(driver.dialect));
  const newColumns = [
    ['items', 'private_answers', 'TEXT'],
    ['items', 'location_details', 'TEXT'],
    ['forensic_referrals', 'handoff_recipient', 'TEXT'],
    ['forensic_referrals', 'item_handoff_by', 'INTEGER REFERENCES users(id) ON DELETE SET NULL'],
    ['forensic_referrals', 'google_calendar_event_id', 'TEXT'],
    ['forensic_referrals', 'calendar_sync_status', "TEXT NOT NULL DEFAULT 'not_configured'"],
    ['forensic_referrals', 'calendar_sync_error', 'TEXT'],
    ['forensic_referrals', 'calendar_synced_at', 'TEXT']
  ];
  for (const [table, column, type] of newColumns) {
    if (driver.dialect === 'sqlite') {
      const columns = await driver.query(`PRAGMA table_info(${table})`);
      if (!columns.some((entry) => entry.name === column)) await driver.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
    } else {
      await driver.exec(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS ${column} ${type}`);
    }
  }
  await driver.exec('DROP TABLE IF EXISTS forensic_results');
  for (const [table, column] of [
    ['items', 'sim_touch_profile'],
    ['claims', 'sim_scan_requested_at'],
    ['claims', 'sim_scan_at']
  ]) {
    if (driver.dialect === 'sqlite') {
      const columns = await driver.query(`PRAGMA table_info(${table})`);
      if (columns.some((entry) => entry.name === column)) await driver.exec(`ALTER TABLE ${table} DROP COLUMN ${column}`);
    } else {
      await driver.exec(`ALTER TABLE ${table} DROP COLUMN IF EXISTS ${column}`);
    }
  }
  return driver;
}

function current() {
  if (!driver) throw new Error('Database not initialised. Call initDb() first.');
  return driver;
}

export const query = (sql, params) => current().query(sql, params);
export const queryOne = async (sql, params) => (await current().query(sql, params))[0];
export const exec = (sql) => current().exec(sql);
export const dialect = () => current().dialect;

export async function closeDb() {
  if (driver) await driver.close();
  driver = null;
}
