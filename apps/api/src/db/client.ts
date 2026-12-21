import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema.js';

const { Pool } = pg;

export function createDb(databaseUrl: string) {
  const pool = new Pool({
    connectionString: databaseUrl,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    ssl: databaseUrl.includes('supabase.') || databaseUrl.includes('neon.tech')
      ? { rejectUnauthorized: true }
      : undefined,
  });

  const db = drizzle(pool, { schema });
  return { db, pool };
}

export type AppDb = ReturnType<typeof createDb>['db'];
