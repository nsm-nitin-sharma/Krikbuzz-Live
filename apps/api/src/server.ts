import { loadConfig } from './config/env.js';
import { createDb } from './db/client.js';
import { InMemoryUserRepository, PgUserRepository } from './repositories/userRepository.js';
import { InMemoryMatchRepository, PgMatchRepository } from './repositories/matchRepository.js';
import {
  InMemoryPredictionRepository,
  PgPredictionRepository,
} from './repositories/predictionRepository.js';
import { InMemoryChatRepository, PgChatRepository } from './repositories/chatRepository.js';
import {
  InMemorySummaryRepository,
  PgSummaryRepository,
} from './repositories/summaryRepository.js';
import { InMemoryPushRepository, PgPushRepository } from './repositories/pushRepository.js';
import { createEventBus } from './ws/pubsub.js';
import { buildAppBundle } from './app.js';

async function main() {
  const config = loadConfig();

  let closeDb: (() => Promise<void>) | null = null;
  let userRepository;
  let matchRepository;
  let predictionRepository;
  let chatRepository;
  let summaryRepository;
  let pushRepository;

  if (config.DATABASE_URL) {
    const { db, pool } = createDb(config.DATABASE_URL);
    userRepository = new PgUserRepository(db);
    matchRepository = new PgMatchRepository(db);
    predictionRepository = new PgPredictionRepository(db);
    chatRepository = new PgChatRepository(db);
    summaryRepository = new PgSummaryRepository(db);
    pushRepository = new PgPushRepository(db);
    closeDb = async () => {
      await pool.end();
    };
  } else {
    console.warn(
      '[krikbuzz-api] DATABASE_URL not set — running with in-memory repositories for local dev.',
    );
    const memUsers = new InMemoryUserRepository();
    userRepository = memUsers;
    matchRepository = new InMemoryMatchRepository();
    predictionRepository = new InMemoryPredictionRepository(async (id) => {
      const u = await memUsers.findById(id);
      return u?.name ?? 'Fan';
    });
    chatRepository = new InMemoryChatRepository();
    summaryRepository = new InMemorySummaryRepository();
    pushRepository = new InMemoryPushRepository();
  }

  const eventBus = await createEventBus(config.REDIS_URL, (msg) => console.warn(`[pubsub] ${msg}`));

  const bundle = await buildAppBundle(config, {
    userRepository,
    matchRepository,
    predictionRepository,
    chatRepository,
    summaryRepository,
    pushRepository,
    eventBus,
  });

  const { fastify, ballSimulator, aiRouter } = bundle;

  const shutdown = async (signal: string) => {
    fastify.log.info(`Received ${signal}, shutting down gracefully...`);
    ballSimulator.stopAll();
    await fastify.close();
    await eventBus.close();
    if (closeDb) await closeDb();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  await fastify.listen({ port: config.PORT, host: config.HOST });

  // Start the always-live `demo` match simulator (2.5s/ball < 3s contract)
  if (config.NODE_ENV !== 'test') {
    ballSimulator.start('demo', 2500);
  }

  fastify.log.info(`Krikbuzz Live API listening on http://${config.HOST}:${config.PORT}`);
  fastify.log.info(`WebSocket hub listening on ws://${config.HOST}:${config.PORT}/ws`);
  fastify.log.info(`OpenAPI docs available at http://${config.HOST}:${config.PORT}/docs`);
  fastify.log.info(`Pub/Sub mode: ${eventBus.mode} | AI providers active: ${aiRouter.hasAnyProvider()}`);
}

main().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
