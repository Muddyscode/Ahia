import 'server-only';
import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { TEST_MODE } from './env';

export type Row = Record<string, unknown>;
export type Run = <T = Row>(sql: string, values?: unknown[]) => Promise<T[]>;
type Database = { run: Run; all: <T>(work: (run: Run) => Promise<T>) => Promise<T> };

async function connect(): Promise<Database> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { Pool } = await import('pg');
    const pool = new Pool({ connectionString: url, max: 5 });
    return {
      run: async (sql, values) => (await pool.query(sql, values)).rows,
      async all(work) {
        const client = await pool.connect();
        try {
          await client.query('begin');
          const result = await work(async (sql, values) => (await client.query(sql, values)).rows);
          await client.query('commit');
          return result;
        } catch (e) {
          await client.query('rollback');
          throw e;
        } finally {
          client.release();
        }
      },
    };
  }
  if (!TEST_MODE) throw new Error('No database. Set DATABASE_URL, or AHIA_TEST=1 to use the built-in test database.');

  const { PGlite } = await import('@electric-sql/pglite');
  const folder = process.env.AHIA_TEST_DATA ?? path.join(process.cwd(), '.data');
  mkdirSync(folder, { recursive: true });
  const lite = new PGlite(path.join(folder, 'pg'));
  await lite.exec('create table if not exists migrations (name text primary key)');
  const migrations = path.join(process.cwd(), 'db');
  for (const name of readdirSync(migrations).filter((f) => f.endsWith('.sql')).sort()) {
    const done = await lite.query('select 1 from migrations where name = $1', [name]);
    if (done.rows.length) continue;
    await lite.transaction(async (t) => {
      await t.exec(readFileSync(path.join(migrations, name), 'utf8'));
      await t.query('insert into migrations values ($1)', [name]);
    });
  }
  return {
    run: async <T,>(sql: string, values?: unknown[]) => (await lite.query<T>(sql, values)).rows,
    all: (work) => lite.transaction((t) => work(async <T,>(sql: string, values?: unknown[]) => (await t.query<T>(sql, values)).rows)),
  };
}

// Kept on globalThis so a code reload in development does not open the database twice.
const shared = globalThis as { ahiaDb?: Promise<Database> };
const database = () => (shared.ahiaDb ??= connect().catch((e) => { shared.ahiaDb = undefined; throw e; }));

export const run: Run = async (sql, values) => (await database()).run(sql, values);
/** Everything inside happens, or none of it does. */
export async function all<T>(work: (run: Run) => Promise<T>) { return (await database()).all(work); }
