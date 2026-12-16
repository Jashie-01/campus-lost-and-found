import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { closeDb, initDb, query, queryOne } from '../src/db/index.js';
import { schemaFor } from '../src/db/schema.js';

describe('database migrations', () => {
  test('adds private answer storage to an existing database without losing item details', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'campus-lost-found-migration-'));
    const file = path.join(directory, 'legacy.sqlite');
    let legacyDb;
    try {
      legacyDb = new DatabaseSync(file);
      const legacySchema = schemaFor('sqlite')
        .replace('  private_answers TEXT,\n', '  private_answers TEXT,\n  sim_touch_profile TEXT,\n')
        .replace('  claim_code TEXT UNIQUE,\n', '  claim_code TEXT UNIQUE,\n  sim_scan_requested_at TEXT,\n  sim_scan_at TEXT,\n')
        .replace('  handoff_recipient TEXT,\n', '')
        .replace('  item_handoff_by INTEGER REFERENCES users(id) ON DELETE SET NULL,\n', '')
        .replace(
          '  google_calendar_event_id TEXT,\n  calendar_sync_status TEXT NOT NULL DEFAULT \'not_configured\' CHECK (calendar_sync_status IN (\'not_configured\', \'synced\', \'failed\', \'cancelled\')),\n  calendar_sync_error TEXT,\n  calendar_synced_at TEXT,\n',
          ''
        );
      legacyDb.exec(legacySchema);
      legacyDb.exec(`CREATE TABLE forensic_results (id INTEGER PRIMARY KEY, summary TEXT NOT NULL);`);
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
      assert.equal(columns.some((column) => column.name === 'sim_touch_profile'), false);
      const claimColumns = await query('PRAGMA table_info(claims)');
      assert.equal(claimColumns.some((column) => column.name === 'sim_scan_requested_at'), false);
      assert.equal(claimColumns.some((column) => column.name === 'sim_scan_at'), false);
      const referralTable = await queryOne("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'forensic_referrals'");
      assert.equal(referralTable.name, 'forensic_referrals');
      const referralColumns = await query('PRAGMA table_info(forensic_referrals)');
      assert.ok(referralColumns.some((column) => column.name === 'handoff_recipient'));
      assert.ok(referralColumns.some((column) => column.name === 'item_handoff_by'));
      assert.ok(referralColumns.some((column) => column.name === 'google_calendar_event_id'));
      assert.equal(
        referralColumns.find((column) => column.name === 'calendar_sync_status').dflt_value,
        "'not_configured'"
      );
      assert.ok(referralColumns.some((column) => column.name === 'calendar_sync_error'));
      assert.ok(referralColumns.some((column) => column.name === 'calendar_synced_at'));
      const resultsTable = await queryOne("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'forensic_results'");
      assert.equal(resultsTable, undefined);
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
