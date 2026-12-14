// Entry point: loads .env (if present), connects to the database, seeds it when empty, starts the server.
import fs from 'node:fs';
import { config } from './config.js';
import { initDb } from './db/index.js';
import { ensureCategoryOptions, ensureLocationOptions, seedIfEmpty } from './db/seed.js';
import { createApp } from './app.js';

try {
  process.loadEnvFile(); // built into Node.js: reads .env when "npm start" is used locally
} catch {
  // no .env file: fine on Render, where variables come from the dashboard
}

// Synchronous on purpose: runs once at startup, before any request is accepted.
for (const dir of [config.logDir, config.uploadDir, config.exportDir]) fs.mkdirSync(dir, { recursive: true });

const db = await initDb();
if (await seedIfEmpty()) console.log('Empty database: sample data loaded.');
await ensureCategoryOptions();
await ensureLocationOptions();

createApp().listen(config.port, () => {
  console.log(`Campus Lost-and-Found running at http://localhost:${config.port} (database: ${db.dialect === 'pg' ? 'PostgreSQL' : 'SQLite'})`);
});
