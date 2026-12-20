import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { closeDb, initDb, query, queryOne } from '../src/db/index.js';
import { schemaFor } from '../src/db/schema.js';

describe('database migrations', () => {
  test('adds lab storage to an existing database without losing item details or archived referrals', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'campus-lost-found-migration-'));
    const file = path.join(directory, 'legacy.sqlite');
    let legacyDb;
    try {
      legacyDb = new DatabaseSync(file);
      const legacySchema = schemaFor('sqlite')
        .replace('  private_answers TEXT,\n', '  private_answers TEXT,\n  sim_touch_profile TEXT,\n')
        .replace('  lab_touch_profile TEXT,\n', '')
        .replace('  claim_code TEXT UNIQUE,\n', '  claim_code TEXT UNIQUE,\n  sim_scan_requested_at TEXT,\n  sim_scan_at TEXT,\n');
      legacyDb.exec(legacySchema);
      legacyDb.exec(`CREATE TABLE forensic_results (id INTEGER PRIMARY KEY, summary TEXT NOT NULL);`);
      legacyDb.exec(`CREATE TABLE forensic_referrals (id INTEGER PRIMARY KEY, summary TEXT NOT NULL);`);
      legacyDb.exec(`INSERT INTO forensic_referrals (summary) VALUES ('Archived review record');`);
      legacyDb.exec(`
        INSERT INTO categories (name, questions) VALUES ('Bags', '[]');
        INSERT INTO locations (name, building) VALUES ('Library', 'Main');
      `);
      legacyDb
        .prepare(
          `INSERT INTO items (title, description, category_id, location_id, date_found, private_details, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run('Old backpack', 'A bag found on campus', 1, 1, '2026-01-01', 'Legacy private clue', 'reported', '2026-01-01', '2026-01-01');
      legacyDb.close();
      legacyDb = null;

      await initDb({ file });
      const columns = await query('PRAGMA table_info(items)');
      assert.ok(columns.some((column) => column.name === 'private_answers'));
      assert.ok(columns.some((column) => column.name === 'location_details'));
      assert.ok(columns.some((column) => column.name === 'lab_touch_profile'));
      assert.equal(columns.some((column) => column.name === 'sim_touch_profile'), false);
      const claimColumns = await query('PRAGMA table_info(claims)');
      assert.equal(claimColumns.some((column) => column.name === 'sim_scan_requested_at'), false);
      assert.equal(claimColumns.some((column) => column.name === 'sim_scan_at'), false);
      const referralTable = await queryOne("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'forensic_referrals'");
      assert.equal(referralTable.name, 'forensic_referrals');
      assert.equal((await queryOne('SELECT summary FROM forensic_referrals')).summary, 'Archived review record');
      const resultsTable = await queryOne("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'forensic_results'");
      assert.equal(resultsTable, undefined);
      assert.ok(await queryOne("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'lab_fingerprints'"));
      assert.ok(await queryOne("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'lab_examinations'"));
      const item = await queryOne('SELECT title, private_details, private_answers, location_details FROM items WHERE title = $1', ['Old backpack']);
      assert.equal(item.private_details, 'Legacy private clue');
      assert.equal(item.private_answers, null);
      assert.equal(item.location_details, null);
    } finally {
      if (legacyDb) legacyDb.close();
      await closeDb();
      await rm(directory, { recursive: true, force: true });
    }
  });
});
