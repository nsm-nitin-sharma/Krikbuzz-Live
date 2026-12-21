import { loadConfig } from './config/env.js';
import { createDb } from './db/client.js';
import { InMemoryUserRepository, PgUserRepository } from './repositories/userRepository.js';
import { buildApp } from './app.js';

async function main() {
  const config = loadConfig();

  let closeDb: (() => Promise<void>) | null = null;
  let userRepository;

  if (config.DATABASE_URL) {
    const { db, pool } = createDb(config.DATABASE_URL);
    userRepository = new PgUserRepository(db);
    closeDb = async () => {
      await pool.end();
    };
  } else {
    // Only allowed in development/test (loadConfig throws in production without DATABASE_URL)
    console.warn(
      '[krikbuzz-api] DATABASE_URL not set — running with in-memory user repository for local dev.',
    );
    userRepository = new InMemoryUserRepository();
  }

  const app = await buildApp(config, { userRepository });

  const shutdown = async (signal: string) => {
    app.log.info(`Received ${signal}, shutting down gracefully...`);
    await app.close();
    if (closeDb) await closeDb();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  await app.listen({ port: config.PORT, host: config.HOST });
  app.log.info(`Krikbuzz Live API listening on http://${config.HOST}:${config.PORT}`);
  app.log.info(`OpenAPI docs available at http://${config.HOST}:${config.PORT}/docs`);
}

main().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
