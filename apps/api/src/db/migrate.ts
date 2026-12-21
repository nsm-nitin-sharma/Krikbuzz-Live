import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import 'dotenv/config';
import pg from 'pg';

const __dirname = dirname(fileURLToPath(import.meta.url));

async function migrate() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required to run migrations.');
  }

  const sqlPath = join(__dirname, '..', '..', 'drizzle', '0000_init.sql');
  const sql = await readFile(sqlPath, 'utf8');

  const client = new pg.Client({
    connectionString: databaseUrl,
    ssl:
      databaseUrl.includes('supabase.') || databaseUrl.includes('neon.tech')
        ? { rejectUnauthorized: true }
        : undefined,
  });

  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query(sql);
    await client.query('COMMIT');
    console.log('[db:migrate] Applied 0000_init.sql successfully.');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    await client.end();
  }
}

migrate().catch((err) => {
  console.error('[db:migrate] Failed:', err);
  process.exit(1);
});
