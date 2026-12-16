// Table definitions. Written once; the id column type differs between SQLite and PostgreSQL.
export const TABLES_IN_DROP_ORDER = ['forensic_referrals', 'forensic_results', 'item_activity', 'claims', 'items', 'locations', 'categories', 'users'];

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id {{ID}},
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('student', 'faculty', 'staff')),
  id_number TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS categories (
  id {{ID}},
  name TEXT NOT NULL UNIQUE,
  questions TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS locations (
  id {{ID}},
  name TEXT NOT NULL UNIQUE,
  building TEXT
);
CREATE TABLE IF NOT EXISTS items (
  id {{ID}},
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  category_id INTEGER NOT NULL REFERENCES categories(id),
  location_id INTEGER NOT NULL REFERENCES locations(id),
  location_details TEXT,
  date_found TEXT NOT NULL,
  photo_url TEXT,
  private_details TEXT,
  private_answers TEXT,
  status TEXT NOT NULL,
  reported_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  released_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS claims (
  id {{ID}},
  item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  claimant_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  answers TEXT NOT NULL,
  lost_details TEXT,
  match_score INTEGER NOT NULL,
  status TEXT NOT NULL,
  claim_code TEXT UNIQUE,
  decided_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  decided_at TEXT,
  decision_notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS item_activity (
  id {{ID}},
  item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  details TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS forensic_referrals (
  id {{ID}},
  item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  claim_ids TEXT NOT NULL,
  reason TEXT NOT NULL,
  external_case_id TEXT,
  appointment_at TEXT,
  item_handoff_at TEXT,
  handoff_recipient TEXT,
  item_handoff_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  finding TEXT CHECK (finding IN ('associated', 'excluded', 'inconclusive', 'not_suitable', 'no_usable_prints')),
  finding_claim_id INTEGER REFERENCES claims(id) ON DELETE SET NULL,
  report_reference TEXT,
  examiner_notes TEXT,
  google_calendar_event_id TEXT,
  calendar_sync_status TEXT NOT NULL DEFAULT 'not_configured' CHECK (calendar_sync_status IN ('not_configured', 'synced', 'failed', 'cancelled')),
  calendar_sync_error TEXT,
  calendar_synced_at TEXT,
  status TEXT NOT NULL CHECK (status IN ('referred', 'appointment_scheduled', 'item_handed_off', 'finding_recorded', 'closed', 'cancelled')),
  cancel_reason TEXT,
  requested_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_forensic_referrals_active_item ON forensic_referrals(item_id)
  WHERE status NOT IN ('closed', 'cancelled');
CREATE INDEX IF NOT EXISTS idx_items_status ON items(status);
CREATE INDEX IF NOT EXISTS idx_claims_item ON claims(item_id);
CREATE INDEX IF NOT EXISTS idx_claims_claimant ON claims(claimant_id);
`;

export function schemaFor(dialect) {
  const idType = dialect === 'pg' ? 'SERIAL PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT';
  return SCHEMA.replaceAll('{{ID}}', idType);
}
