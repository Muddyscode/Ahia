/** Creates or updates the tables in the real database. Run once before each release: npm run migrate */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { Client } from 'pg';

if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL first.');
const db = new Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
try {
  await db.query('create table if not exists migrations (name text primary key)');
  for (const name of readdirSync('db').filter((f) => f.endsWith('.sql')).sort()) {
    if ((await db.query('select 1 from migrations where name = $1', [name])).rows.length) continue;
    await db.query('begin');
    await db.query(readFileSync(path.join('db', name), 'utf8'));
    await db.query('insert into migrations values ($1)', [name]);
    await db.query('commit');
    console.log(`Ran ${name}`);
  }
  console.log('The database is up to date.');
} finally {
  await db.end();
}
