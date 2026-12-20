// Sample data: 20+ users per role and 20+ records in every main table. Made-up names only.
// Run "npm run seed" to wipe and reload. The server also calls seedIfEmpty() on start-up,
// because free hosting may reset a SQLite file.
import bcrypt from 'bcryptjs';
import { pathToFileURL } from 'node:url';
import { initDb, query, queryOne, exec, closeDb } from './index.js';
import { TABLES_IN_DROP_ORDER, schemaFor } from './schema.js';
import { dialect } from './index.js';
import { scoreClaim } from '../services/claimMatching.js';
import { generateClaimCode } from '../services/claimCode.js';
import { daysAgoIso, isoDateOnly } from '../utils/dates.js';
import { LOCATIONS } from '../data/locations.js';

export const SAMPLE_PASSWORD = 'Password123';
const TIED_CLAIM_ITEM = {
  title: 'Blue tumbler - ownership review case',
  category: 'Bottles and Tumblers',
  description: 'A blue tumbler reported to the Security Office with two pending claims.',
  privateDetails: 'Blue tumbler, small white star sticker, and a dent near the bottom.',
  ownerAnswers: ['Blue, no brand', 'Small white star sticker and a dent near the bottom', 'About 30 oz']
};

const CATEGORIES = [
  ['Electronics', ['What brand and model is it?', 'Describe any case, stickers, scratches or marks.', 'What is on the lock screen, or what is special about it?']],
  ['IDs and Cards', ['What full name is printed on it?', 'What is the ID or card number?', 'Describe the lanyard, holder or any marks.']],
  ['Bags', ['What brand and color is the bag?', 'List three things that are inside.', 'Describe any keychains, patches or damage.']],
  ['Wallets and Purses', ['What color and brand is it?', 'What cards or IDs are inside?', 'About how much cash was inside?']],
  ['Keys', ['How many keys are on the ring?', 'Describe the keychain or tag.', 'What do the keys open?']],
  ['Clothing', ['What brand, size and color is it?', 'Describe any prints, names or marks.', 'Where exactly did you leave it?']],
  ['Books and Notes', ['What is the title or subject?', 'What name or notes are written inside?', 'Describe the cover or any stickers.']],
  ['Bottles and Tumblers', ['What brand and color is it?', 'Describe any stickers, dents or engravings.', 'What size is it?']],
  ['Accessories', ['What kind of item is it and what color?', 'Describe any engraving or unique detail.', 'Where and when did you lose it?']],
  ['Umbrellas', ['What color and pattern is it?', 'Is it folding or long? Any brand?', 'Describe any damage or marks.']],
  ['Other / not listed', ['What type, brand or model is the item?', 'What color, size or material is it?', 'What unique marks, attachments, contents or damage does it have?']]
];

// [title, category, public description, private details (staff only), the true owner's three answers]
const ITEM_TEMPLATES = [
  ['Wireless earbuds case', 'Electronics', 'White earbuds charging case found near the reading tables.', 'Soundcore earbuds. Blue silicone cover with a cat sticker. Left earbud missing.', ['Soundcore earbuds', 'Blue silicone cover with a cat sticker', 'The left earbud is missing']],
  ['Android phone', 'Electronics', 'Smartphone in a dark case, found on a bench.', 'Samsung Galaxy A15, black case with a cracked corner, lock screen shows a golden retriever.', ['Samsung Galaxy A15', 'Black case, the corner is cracked', 'Lock screen is my golden retriever']],
  ['Scientific calculator', 'Electronics', 'Calculator left on a desk after an exam.', 'Casio fx-991ES Plus, R. Bautista engraved on the back, battery cover missing.', ['Casio fx-991ES Plus', 'R. Bautista engraved on the back', 'The battery cover is missing']],
  ['School ID (BSIT)', 'IDs and Cards', 'Student ID card with a lanyard.', 'Ana Mae Reyes, ID number 21-UR-0457. Blue lanyard, cracked top corner.', ['Ana Mae Reyes', '21-UR-0457', 'Blue lanyard and the corner is cracked']],
  ['Beep card', 'IDs and Cards', 'Transit card found near the gate.', 'Beep card with a strawberry sticker, card number ends in 3392.', ['No name printed on it', 'Number ends in 3392', 'Strawberry sticker on the front']],
  ['Gray backpack', 'Bags', 'Gray backpack left beside the court.', 'JanSport backpack; inside: PE uniform, blue umbrella, Physics notebook. Small turtle keychain.', ['JanSport, gray', 'PE uniform, blue umbrella, Physics notebook', 'Small turtle keychain']],
  ['Black sling bag', 'Bags', 'Small black sling bag found on a chair.', 'Hawk sling bag with earphones and a red pen case inside; zipper pull is broken.', ['Hawk, black', 'Earphones and a red pen case', 'The zipper pull is broken']],
  ['Brown leather wallet', 'Wallets and Purses', 'Brown wallet found on the floor.', 'Bifold wallet with PhilHealth card and library card of Mark Villanueva, about 350 pesos cash.', ['Brown leather bifold, no brand', 'PhilHealth card and library card, Mark Villanueva', 'About 350 pesos']],
  ['Pink coin purse', 'Wallets and Purses', 'Small zip coin purse.', 'Pink purse with a strawberry charm; holds jeepney coins and a dormitory key.', ['Pink with a strawberry charm', 'Coins and my dormitory key', 'Around 60 pesos in coins']],
  ['Key ring with 3 keys', 'Keys', 'Three keys on a ring.', 'One silver and two brass keys; red plastic tag labeled Room 12; bottle opener keychain.', ['Three keys, one silver and two brass', 'Red tag labeled Room 12 and a bottle opener', 'Boarding house room and padlock']],
  ['Navy blue jacket', 'Clothing', 'Navy hoodie jacket left on a chair.', 'Size M hoodie, PSU CIT print on the back, ink stain on the right sleeve.', ['Navy hoodie, size M', 'PSU CIT print on the back, ink stain on the right sleeve', 'On a chair']],
  ['PE shirt', 'Clothing', 'White PE shirt found on the bleachers.', 'Size L white shirt, J. Soriano written on the tag.', ['White, size L', 'J. Soriano written on the tag', 'Gym bleachers']],
  ['Data Structures notebook', 'Books and Notes', 'Spiral notebook with class notes.', 'Green spiral notebook, Data Structures by Prof. Ramos on the first page, owner Kyla Domingo.', ['Data Structures', 'Kyla Domingo, Prof. Ramos class', 'Green spiral cover']],
  ['Java programming book', 'Books and Notes', 'Programming textbook found in the lab.', 'Java textbook with highlighted chapters 3 to 5, stamped Property of L. Mercado.', ['Java programming', 'Stamped Property of L. Mercado', 'Chapters 3 to 5 are highlighted']],
  ['Steel water bottle', 'Bottles and Tumblers', 'Insulated bottle left on a table.', 'Black Aquaflask 32 oz, dent near the bottom, mountain sticker.', ['Aquaflask, black', 'Dent at the bottom and a mountain sticker', '32 oz']],
  ['Blue tumbler', 'Bottles and Tumblers', 'Tumbler with a straw lid.', 'Blue tumbler, initials MCG scratched on the bottom.', ['Blue tumbler, no brand', 'Initials MCG scratched on the bottom', 'Medium, with a straw lid']],
  ['Silver bracelet', 'Accessories', 'Bracelet found in the walkway.', 'Silver chain bracelet with a heart charm engraved E and J.', ['Silver chain bracelet', 'Heart charm engraved E and J', 'Walkway, last week']],
  ['Eyeglasses in a case', 'Accessories', 'Pair of eyeglasses in a case.', 'Black rectangular frame, brown case from Ideal Vision, left temple slightly bent.', ['Black rectangular glasses', 'Brown Ideal Vision case, the temple is bent', 'In the library on Monday']],
  ['Black umbrella', 'Umbrellas', 'Folding umbrella left at the entrance.', 'Fibrella folding umbrella, one broken rib, white polka-dot inner lining.', ['Black outside, white polka dots inside', 'Folding, Fibrella', 'One rib is broken']],
  ['USB flash drive', 'Electronics', 'Flash drive left in a computer.', 'SanDisk 32GB red flash drive, folder named Capstone Final.', ['SanDisk 32GB', 'Red color', 'Has a folder named Capstone Final']]
];

const WRONG_ANSWERS = ['Not sure of the brand, it is black', 'No special marks I think', 'Somewhere on campus last week'];

const FIRST = ['Juan', 'Maria', 'Jose', 'Ana', 'Mark', 'Kyla', 'Paolo', 'Jasmine', 'Carlo', 'Bea', 'Miguel', 'Rica', 'Joshua', 'Trisha', 'Angelo', 'Nicole', 'Rafael', 'Camille', 'Daniel', 'Patricia', 'Gabriel', 'Erika'];
const LAST = ['Dela Cruz', 'Santos', 'Reyes', 'Bautista', 'Villanueva', 'Domingo', 'Soriano', 'Mercado', 'Garcia', 'Ramos', 'Castillo', 'Aquino', 'Navarro', 'Fernandez', 'Torres', 'Flores', 'Gonzales', 'Mendoza', 'Rivera', 'Salazar', 'Pascual', 'Manalo'];

// Item statuses in a repeating pattern: 15 in custody, 6 claim pending, 6 released, 3 each of the rest.
const STATUS_PATTERN = ['in_custody', 'claim_pending', 'in_custody', 'released', 'awaiting_pickup', 'in_custody', 'claim_pending', 'reported', 'in_custody', 'released', 'in_custody', 'donated'];
const ITEM_COUNT = 36;

function buildUsers(role, count, offset) {
  const prefix = { student: '21-UR-', faculty: 'FAC-', staff: 'SEC-' }[role];
  return Array.from({ length: count }, (_, i) => {
    const first = FIRST[(i + offset) % FIRST.length];
    const last = LAST[(i * 3 + offset) % LAST.length];
    if (role === 'student' && i === 1) return { name: 'Allen Reyes', email: 'allen@example.com', role, idNumber: `${prefix}${String(1000 + i + offset)}` };
    if (role === 'student' && i === 2) return { name: 'Mark Villanueva', email: 'mark@example.com', role, idNumber: `${prefix}${String(1000 + i + offset)}` };
    const email = i === 0 ? `${role}@example.com` : `${first}.${last}.${role}${i}`.toLowerCase().replace(/\s+/g, '') + '@example.com';
    return { name: `${first} ${last}`, email, role, idNumber: `${prefix}${String(1000 + i + offset)}` };
  });
}

async function insert(sql, params) {
  return (await queryOne(`${sql} RETURNING id`, params)).id;
}

export async function resetDatabase() {
  for (const table of TABLES_IN_DROP_ORDER) await exec(`DROP TABLE IF EXISTS ${table}${dialect() === 'pg' ? ' CASCADE' : ''}`);
  await exec(schemaFor(dialect()));
}

export async function seedDatabase() {
  const now = new Date();
  const created = (days) => daysAgoIso(days, now);

  // Users: hash every password (bcrypt), 20 per role
  const passwordHash = await bcrypt.hash(SAMPLE_PASSWORD, 10);
  const people = [...buildUsers('student', 20, 0), ...buildUsers('faculty', 20, 7), ...buildUsers('staff', 20, 13)];
  const ids = { student: [], faculty: [], staff: [] };
  for (const [i, p] of people.entries()) {
    const id = await insert('INSERT INTO users (name, email, password_hash, role, id_number, created_at) VALUES ($1, $2, $3, $4, $5, $6)', [p.name, p.email, passwordHash, p.role, p.idNumber, created(150 - i)]);
    ids[p.role].push(id);
  }

  const categoryIds = {};
  for (const [name, questions] of CATEGORIES) categoryIds[name] = await insert('INSERT INTO categories (name, questions) VALUES ($1, $2)', [name, JSON.stringify(questions)]);
  const locationIds = [];
  for (const name of LOCATIONS) locationIds.push(await insert('INSERT INTO locations (name, building) VALUES ($1, $2)', [name, null]));

  const claimants = ids.student.flatMap((id, i) => [id, ids.faculty[i]]); // alternate students and faculty
  let claimantIndex = 0;
  const nextClaimant = (exclude) => {
    let id;
    do id = claimants[claimantIndex++ % claimants.length];
    while (id === exclude);
    return id;
  };
  const counts = { items: 0, claims: 0, activity: 0 };
  const activity = async (itemId, actorId, action, details, when) => {
    await query('INSERT INTO item_activity (item_id, actor_id, action, details, created_at) VALUES ($1, $2, $3, $4, $5)', [itemId, actorId, action, details, when]);
    counts.activity += 1;
  };
  const addClaim = async (itemId, claimantId, answers, privateAnswers, privateDetails, status, staffId, when) => {
    const { score } = scoreClaim(answers, privateAnswers, privateDetails);
    const decided = status !== 'pending' && status !== 'withdrawn';
    const code = status === 'approved' || status === 'completed' ? generateClaimCode() : null;
    const notes = status === 'rejected' ? 'Answers did not match the item details.' : null;
    const id = await insert(
      `INSERT INTO claims (item_id, claimant_id, answers, lost_details, match_score, status, claim_code, decided_by, decided_at, decision_notes, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
      [itemId, claimantId, JSON.stringify(answers), 'Lost it on campus during class hours', score, status, code, decided ? staffId : null, decided ? when : null, notes, when, when]
    );
    counts.claims += 1;
    await activity(itemId, claimantId, 'claim_submitted', `Claim #${id}`, when);
    if (decided) await activity(itemId, staffId, status === 'rejected' ? 'claim_rejected' : 'claim_approved', `Claim #${id}`, when);
  };

  for (let i = 0; i < ITEM_COUNT; i++) {
    const [title, category, description, privateDetails, ownerAnswers] = ITEM_TEMPLATES[i % ITEM_TEMPLATES.length];
    const status = STATUS_PATTERN[i % STATUS_PATTERN.length];
    const daysAgo = status === 'donated' ? 100 + i : (i * 7 + 3) % 125;
    const staffId = ids.staff[i % ids.staff.length];
    const reporter = status === 'reported' ? ids.student[(i + 5) % 20] : i % 3 === 0 ? ids.faculty[i % 20] : staffId;
    const foundAt = created(daysAgo);
    const questions = CATEGORIES.find(([name]) => name === category)[1];
    const privateAnswers = questions.map((question, index) => ({ question, answer: ownerAnswers[index] }));
    const owner = questions.map((q, k) => ({ question: q, answer: ownerAnswers[k] }));
    const wrong = questions.map((q, k) => ({ question: q, answer: WRONG_ANSWERS[k] }));

    const itemId = await insert(
      `INSERT INTO items (title, description, category_id, location_id, date_found, photo_url, private_details, private_answers, status, reported_by, released_at, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
      [title, description, categoryIds[category], locationIds[i % locationIds.length], isoDateOnly(foundAt), null, privateDetails, JSON.stringify(privateAnswers), status, reporter, status === 'released' ? created(Math.max(0, daysAgo - 2)) : null, foundAt, foundAt]
    );
    counts.items += 1;
    await activity(itemId, reporter, reporter === staffId ? 'received' : 'reported', 'Sample data', foundAt);
    if (status !== 'reported' && reporter !== staffId) await activity(itemId, staffId, 'received', 'Turned in at the Security Office', foundAt);

    const later = created(Math.max(0, daysAgo - 1));
    if (status === 'claim_pending') {
      await addClaim(itemId, nextClaimant(reporter), owner, privateAnswers, privateDetails, 'pending', staffId, later);
      if (i % 2 === 0) await addClaim(itemId, nextClaimant(reporter), wrong, privateAnswers, privateDetails, 'pending', staffId, later);
    } else if (status === 'awaiting_pickup') {
      await addClaim(itemId, nextClaimant(reporter), owner, privateAnswers, privateDetails, 'approved', staffId, later);
      await addClaim(itemId, nextClaimant(reporter), wrong, privateAnswers, privateDetails, 'rejected', staffId, later);
    } else if (status === 'released') {
      await addClaim(itemId, nextClaimant(reporter), owner, privateAnswers, privateDetails, 'completed', staffId, later);
      await activity(itemId, staffId, 'released', 'Released to owner', later);
    } else if (status === 'in_custody' && i % 3 === 0) {
      await addClaim(itemId, nextClaimant(reporter), wrong, privateAnswers, privateDetails, i % 2 === 0 ? 'rejected' : 'withdrawn', staffId, later);
    } else if (status === 'donated') {
      await activity(itemId, staffId, 'status_changed', 'in_custody -> donated', created(5));
    }
  }

  const tieQuestions = CATEGORIES.find(([name]) => name === TIED_CLAIM_ITEM.category)[1];
  const tieAnswers = tieQuestions.map((question, index) => ({ question, answer: TIED_CLAIM_ITEM.ownerAnswers[index] }));
  const tieFoundAt = created(2);
  const finderId = ids.student[6];
  const allenId = ids.student[1];
  const markId = ids.student[2];
  const tieCaseItemId = await insert(
    `INSERT INTO items (title, description, category_id, location_id, date_found, private_details, private_answers, lab_touch_profile, status, reported_by, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'claim_pending', $9, $10, $10)`,
    [
      TIED_CLAIM_ITEM.title,
      TIED_CLAIM_ITEM.description,
      categoryIds[TIED_CLAIM_ITEM.category],
      locationIds[0],
      isoDateOnly(tieFoundAt),
      TIED_CLAIM_ITEM.privateDetails,
      JSON.stringify(tieAnswers),
      JSON.stringify([
        { type: 'user', userId: allenId, weight: 70 },
        { type: 'finder', weight: 10 },
        { type: 'staff', weight: 5 },
        { type: 'user', userId: markId, weight: 5 },
        { type: 'unknown', weight: 10 }
      ]),
      finderId,
      tieFoundAt
    ]
  );
  counts.items += 1;
  await activity(tieCaseItemId, finderId, 'received', 'Found item received by the Security Office', tieFoundAt);
  await addClaim(tieCaseItemId, allenId, tieAnswers, tieAnswers, TIED_CLAIM_ITEM.privateDetails, 'pending', ids.staff[0], tieFoundAt);
  await addClaim(tieCaseItemId, markId, tieAnswers, tieAnswers, TIED_CLAIM_ITEM.privateDetails, 'pending', ids.staff[0], tieFoundAt);

  return { users: people.length, categories: CATEGORIES.length, locations: LOCATIONS.length, ...counts };
}

export async function ensureLocationOptions() {
  for (const name of LOCATIONS) {
    await query('INSERT INTO locations (name, building) VALUES ($1, $2) ON CONFLICT(name) DO NOTHING', [name, null]);
  }
}

export async function ensureCategoryOptions() {
  for (const [name, questions] of CATEGORIES) {
    await query('INSERT INTO categories (name, questions) VALUES ($1, $2) ON CONFLICT(name) DO NOTHING', [name, JSON.stringify(questions)]);
  }
}

export async function seedIfEmpty() {
  const row = await queryOne('SELECT CAST(COUNT(*) AS INTEGER) AS total FROM users');
  if (Number(row.total) > 0) return false;
  await seedDatabase();
  return true;
}

// "npm run seed": wipe everything and load fresh sample data.
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.loadEnvFile();
  } catch {
    // no .env file
  }
  await initDb();
  await resetDatabase();
  const result = await seedDatabase();
  console.table(result);
  console.log(`Every sample account uses the password: ${SAMPLE_PASSWORD}`);
  await closeDb();
}
