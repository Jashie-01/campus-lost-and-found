// Table definitions. Written once; the id column type differs between SQLite and PostgreSQL.
export const TABLES_IN_DROP_ORDER = ['lab_examinations', 'lab_fingerprints', 'forensic_referrals', 'forensic_results', 'item_activity', 'claims', 'items', 'locations', 'categories', 'users'];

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
  lab_touch_profile TEXT,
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
CREATE TABLE IF NOT EXISTS lab_fingerprints (
  id {{ID}},
  item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  template TEXT NOT NULL,
  template_id TEXT NOT NULL,
  captured_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  consent_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (item_id, user_id)
);
CREATE TABLE IF NOT EXISTS lab_examinations (
  id {{ID}},
  item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  performed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  seed TEXT NOT NULL,
  verdict TEXT NOT NULL,
  leader_claim_id INTEGER,
  summary TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_items_status ON items(status);
CREATE INDEX IF NOT EXISTS idx_claims_item ON claims(item_id);
CREATE INDEX IF NOT EXISTS idx_claims_claimant ON claims(claimant_id);
`;

export function schemaFor(dialect) {
  const idType = dialect === 'pg' ? 'SERIAL PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT';
  return SCHEMA.replaceAll('{{ID}}', idType);
}
