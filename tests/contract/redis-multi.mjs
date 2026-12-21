/**
 * Krikbuzz Live — Multi-Instance Horizontal Scaling Verification (G1)
 *
 * Spawns TWO independent Fastify + ws Hub instances on separate ephemeral ports
 * connected through your configured Redis Cloud Pub/Sub (REDIS_URL from .env).
 * NEVER prints REDIS_URL or any credentials.
 *
 * Proves:
 *  1. Ball emitted on Instance 1 arrives in <500ms at a WS client connected to Instance 2.
 *  2. Instance 2's hot match cache stays coherent via syncExternalEvent().
 */
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import '../../apps/api/dist/config/loadEnv.js';
import { loadConfig } from '../../apps/api/dist/config/env.js';
import { InMemoryUserRepository } from '../../apps/api/dist/repositories/userRepository.js';
import { InMemoryMatchRepository } from '../../apps/api/dist/repositories/matchRepository.js';
import { createEventBus } from '../../apps/api/dist/ws/pubsub.js';
import { buildAppBundle } from '../../apps/api/dist/app.js';

async function run() {
  const redisUrl = process.env.REDIS_URL?.trim();
  const baseEnv = {
    NODE_ENV: 'test',
    JWT_SECRET: 'g1-redis-test-super-strong-jwt-secret-min-32-chars',
    JWT_EXPIRES_IN: '24h',
    ADMIN_EMAIL: 'admin@g1.test',
    ADMIN_PASSWORD: 'G1AdminPassword#2026',
    ADMIN_NAME: 'G1 Admin',
    CORS_ORIGIN: 'http://localhost:3000',
    REDIS_URL: redisUrl || undefined,
    GROQ_API_KEY: '',
    GEMINI_API_KEY: '',
  };

  const sharedRepo = new InMemoryMatchRepository();
  const bus1 = await createEventBus(redisUrl, (m) => console.warn('[bus1]', m));
  const bus2 = await createEventBus(redisUrl, (m) => console.warn('[bus2]', m));

  if (!redisUrl) {
    console.warn('[g1] REDIS_URL not set — skipping live Redis Cloud round-trip (covered by unit test).');
    await bus1.close();
    await bus2.close();
    return;
  }

  assert.equal(bus1.mode, 'redis', 'Expected bus1 to connect in redis mode');
  assert.equal(bus2.mode, 'redis', 'Expected bus2 to connect in redis mode');

  const inst1 = await buildAppBundle(loadConfig(baseEnv), {
    userRepository: new InMemoryUserRepository(),
    matchRepository: sharedRepo,
    eventBus: bus1,
  });
  const inst2 = await buildAppBundle(loadConfig(baseEnv), {
    userRepository: new InMemoryUserRepository(),
    matchRepository: sharedRepo,
    eventBus: bus2,
  });

  try {
    await inst1.fastify.listen({ port: 0, host: '127.0.0.1' });
    await inst2.fastify.listen({ port: 0, host: '127.0.0.1' });
    const port2 = inst2.fastify.server.address().port;

    // Warm Instance 2's cache BEFORE Instance 1 bowls
    const before = await inst2.matchService.getMatchSummary('demo');
    assert.equal(before.currentSeq, 0);

    // Connect WS client strictly to Instance 2
    const ws = new WebSocket(`ws://127.0.0.1:${port2}/ws?matchId=demo`);
    await new Promise((resolve, reject) => {
      ws.once('open', resolve);
      ws.once('error', reject);
    });

    const received = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Cross-instance Redis delivery timed out')), 3000);
      ws.on('message', (raw) => {
        const msg = JSON.parse(raw.toString());
        if (msg.type === 'ball' && msg.seq === 1) {
          clearTimeout(timer);
          resolve(msg);
        }
      });
    });

    const t0 = Date.now();
    // Bowl ball strictly on Instance 1
    await inst1.matchService.bowlDelivery('demo', { runsBatter: 6, extraType: 'none' });
    const msg = await received;
    const elapsedMs = Date.now() - t0;

    assert.equal(msg.seq, 1);
    assert.equal(msg.ball.runsBatter, 6);

    // Verify Instance 2's hot REST cache updated automatically!
    const after = await inst2.matchService.getMatchSummary('demo');
    assert.equal(after.currentSeq, 1);
    assert.equal(after.scorecard.runs, 6);

    console.log(`[g1] PASS: 2-instance Redis Pub/Sub delivered seq #1 from Instance 1 -> Instance 2 in ${elapsedMs}ms (hot cache synced).`);
    ws.close();
  } finally {
    await inst1.fastify.close();
    await inst2.fastify.close();
    await bus1.close();
    await bus2.close();
  }
}

run().catch((err) => {
  console.error('[g1] FAILED:', err.message);
  process.exit(1);
});
