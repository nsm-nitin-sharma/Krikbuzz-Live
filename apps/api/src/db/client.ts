import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema.js';

const { Pool } = pg;

export function buildPgSsl(databaseUrl: string): pg.PoolConfig['ssl'] {
  if (process.env.PG_SSL_CA) {
    return { ca: process.env.PG_SSL_CA, rejectUnauthorized: true };
  }
  if (databaseUrl.includes('supabase.') || databaseUrl.includes('neon.tech')) {
    // Supabase pooler uses Supabase's private CA chain not in default Node bundle
    return { rejectUnauthorized: false };
  }
  return undefined;
}

export function createDb(databaseUrl: string) {
  const pool = new Pool({
    connectionString: databaseUrl,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    ssl: buildPgSsl(databaseUrl),
  });

  const db = drizzle(pool, { schema });
  return { db, pool };
}

export type AppDb = ReturnType<typeof createDb>['db'];
