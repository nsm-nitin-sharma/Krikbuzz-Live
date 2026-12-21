/**
 * Krikbuzz Live — 50-Client Realtime WebSocket Load & Reconnect Replay Benchmark
 *
 * Matches the hackathon evaluation test (20 pts):
 *   "50 clients on your live link, every ball to every client within 1 s; reconnect replay"
 *
 * Usage:
 *   npm run test:load                                   (self-contained 50 clients x 5 balls)
 *   TARGET_URL=https://api.example.com \
 *     ADMIN_EMAIL=... ADMIN_PASSWORD=... \
 *     CLIENTS=50 ROUNDS=5 npm run test:load             (benchmark live deployed backend)
 */
import WebSocket from 'ws';
import { loadConfig } from '../../apps/api/dist/config/env.js';
import { InMemoryUserRepository } from '../../apps/api/dist/repositories/userRepository.js';
import { buildAppBundle } from '../../apps/api/dist/app.js';

const CLIENTS = Number(process.env.CLIENTS || 50);
const ROUNDS = Number(process.env.ROUNDS || 5);
const RECONNECT_DROP_COUNT = Math.min(10, Math.floor(CLIENTS / 5));
const EXTERNAL_URL = process.env.TARGET_URL?.replace(/\/$/, '') || null;
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@load.test';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'LoadTestAdmin#2026';

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, idx)];
}

function waitForOpen(ws) {
  return new Promise((resolve, reject) => {
    if (ws.readyState === WebSocket.OPEN) return resolve();
    ws.once('open', resolve);
    ws.once('error', reject);
  });
}

function closeWs(ws) {
  return new Promise((resolve) => {
    if (ws.readyState === WebSocket.CLOSED) return resolve();
    ws.once('close', resolve);
    ws.close();
  });
}

async function run() {
  let bundle = null;
  let baseUrl = EXTERNAL_URL;
  let wsBase = EXTERNAL_URL ? EXTERNAL_URL.replace(/^http/, 'ws') + '/ws' : '';

  if (!EXTERNAL_URL) {
    const config = loadConfig({
      NODE_ENV: 'test',
      JWT_SECRET: 'load-test-super-strong-jwt-secret-key-min-32-chars',
      JWT_EXPIRES_IN: '24h',
      ADMIN_EMAIL,
      ADMIN_PASSWORD,
      ADMIN_NAME: 'Load Admin',
      CORS_ORIGIN: 'http://localhost:3000',
      GROQ_API_KEY: '',
      GEMINI_API_KEY: '',
    });
    bundle = await buildAppBundle(config, {
      userRepository: new InMemoryUserRepository(),
    });
    await bundle.fastify.listen({ port: 0, host: '127.0.0.1' });
    const addr = bundle.fastify.server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    baseUrl = `http://127.0.0.1:${port}`;
    wsBase = `ws://127.0.0.1:${port}/ws`;
  }

  const clients = [];
  try {
    // Login as admin to trigger deterministic deliveries
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
    });
    if (!loginRes.ok) throw new Error(`Admin login failed: ${loginRes.status}`);
    const { token: adminToken } = await loginRes.json();

    console.log(`[load] Connecting ${CLIENTS} concurrent WebSocket clients to ${wsBase}?matchId=demo ...`);
    const latencies = [];
    const perClientSeqs = Array.from({ length: CLIENTS }, () => []);
    const pendingWaiters = new Map();

    for (let i = 0; i < CLIENTS; i += 1) {
      const ws = new WebSocket(`${wsBase}?matchId=demo`);
      ws.on('message', (raw) => {
        const msg = JSON.parse(raw.toString());
        if (msg.type === 'ball' && typeof msg.seq === 'number') {
          perClientSeqs[i].push(msg.seq);
          const waiter = pendingWaiters.get(`${i}:${msg.seq}`);
          if (waiter) {
            pendingWaiters.delete(`${i}:${msg.seq}`);
            if (typeof msg.sentAt === 'number') {
              latencies.push(Date.now() - msg.sentAt);
            }
            waiter(Date.now());
          }
        }
      });
      clients.push(ws);
    }

    await Promise.all(clients.map(waitForOpen));
    console.log(`[load] All ${CLIENTS} clients connected.`);

    const expectedSeqs = [];
    for (let round = 1; round <= ROUNDS; round += 1) {
      const t0 = Date.now();
      const res = await fetch(`${baseUrl}/api/matches/demo/simulate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          action: 'step',
          customBall: { runsBatter: round % 2 === 0 ? 4 : 1, extraType: 'none' },
        }),
      });
      if (!res.ok) throw new Error(`Simulate step failed: ${res.status}`);
      const { ball } = await res.json();
      const targetSeq = ball.seq;
      expectedSeqs.push(targetSeq);

      await Promise.all(
        clients.map((_, i) =>
          perClientSeqs[i].includes(targetSeq)
            ? Promise.resolve(Date.now())
            : new Promise((resolve, reject) => {
                const timer = setTimeout(
                  () => reject(new Error(`Client ${i} missed seq ${targetSeq}`)),
                  1500,
                );
                pendingWaiters.set(`${i}:${targetSeq}`, (ts) => {
                  clearTimeout(timer);
                  resolve(ts);
                });
              }),
        ),
      );
      const fanoutMs = Date.now() - t0;
      console.log(`[load] Round ${round}/${ROUNDS} (seq #${targetSeq}) delivered to ${CLIENTS}/${CLIENTS} in ${fanoutMs}ms`);
    }

    // Reconnect replay test: drop first N clients, fire 3 balls, reconnect with since=<lastSeq>
    const lastBeforeDrop = expectedSeqs[expectedSeqs.length - 1];
    console.log(`[load] Disconnecting ${RECONNECT_DROP_COUNT} clients at seq #${lastBeforeDrop} for replay test...`);
    await Promise.all(clients.slice(0, RECONNECT_DROP_COUNT).map(closeWs));

    const missedSeqs = [];
    for (let k = 0; k < 3; k += 1) {
      const res = await fetch(`${baseUrl}/api/matches/demo/simulate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ action: 'step', customBall: { runsBatter: 2, extraType: 'none' } }),
      });
      const { ball } = await res.json();
      missedSeqs.push(ball.seq);
    }

    // Reconnect those clients with ?since=<lastBeforeDrop> and assert exact ordered replay
    await Promise.all(
      Array.from({ length: RECONNECT_DROP_COUNT }, (_, idx) => {
        return new Promise((resolve, reject) => {
          const got = [];
          const ws = new WebSocket(`${wsBase}?matchId=demo&since=${lastBeforeDrop}`);
          const timer = setTimeout(
            () => reject(new Error(`Reconnect client ${idx} only got: ${got.join(',')}`)),
            3000,
          );
          ws.on('message', (raw) => {
            const msg = JSON.parse(raw.toString());
            if (msg.type === 'ball' && typeof msg.seq === 'number') {
              got.push(msg.seq);
              if (got.length === missedSeqs.length) {
                clearTimeout(timer);
                const matches = missedSeqs.every((s, j) => got[j] === s);
                void closeWs(ws).then(() =>
                  matches
                    ? resolve()
                    : reject(new Error(`Order/gap mismatch: expected ${missedSeqs}, got ${got}`)),
                );
              }
            }
          });
          ws.on('error', reject);
        });
      }),
    );

    const sortedLat = [...latencies].sort((a, b) => a - b);
    const p50 = percentile(sortedLat, 50);
    const p95 = percentile(sortedLat, 95);
    const max = sortedLat[sortedLat.length - 1] ?? 0;

    console.log('\n[load] Benchmark Summary:');
    console.log(`  Clients:        ${CLIENTS}`);
    console.log(`  Rounds:         ${ROUNDS}`);
    console.log(`  Latency p50:    ${p50} ms`);
    console.log(`  Latency p95:    ${p95} ms`);
    console.log(`  Latency max:    ${max} ms`);
    console.log(`  Reconnect test: ${RECONNECT_DROP_COUNT}/${RECONNECT_DROP_COUNT} replayed [${missedSeqs.join(', ')}] in strict order (0 gaps, 0 dupes)`);

    if (max >= 1000) {
      throw new Error(`Contract violation: max WS fan-out latency ${max}ms >= 1000ms`);
    }
    console.log('  Status:         PASS (< 1000ms contract verified!)');
  } finally {
    await Promise.allSettled(clients.map(closeWs));
    if (bundle) {
      await bundle.fastify.close();
      await bundle.eventBus.close();
    }
  }
}

run().catch((err) => {
  console.error('[load] FAILED:', err.message);
  process.exit(1);
});
