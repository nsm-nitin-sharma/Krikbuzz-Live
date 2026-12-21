import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { loadConfig } from '../config/env.js';
import { InMemoryUserRepository } from '../repositories/userRepository.js';
import { InMemoryMatchRepository } from '../repositories/matchRepository.js';
import { InMemoryEventBus } from '../ws/pubsub.js';
import { buildAppBundle, type AppBundle } from '../app.js';

function testConfig() {
  return loadConfig({
    NODE_ENV: 'test',
    JWT_SECRET: 'test-only-super-strong-jwt-secret-key-min-32-chars',
    JWT_EXPIRES_IN: '24h',
    ADMIN_EMAIL: 'admin@krikbuzz.live',
    ADMIN_PASSWORD: 'AdminPassword#2026',
    ADMIN_NAME: 'Match Admin',
    CORS_ORIGIN: 'http://localhost:3000',
  });
}

function waitForOpen(ws: WebSocket): Promise<void> {
  return new Promise((resolve, reject) => {
    if (ws.readyState === WebSocket.OPEN) return resolve();
    ws.once('open', () => resolve());
    ws.once('error', reject);
  });
}

function closeSocket(ws: WebSocket): Promise<void> {
  return new Promise((resolve) => {
    if (ws.readyState === WebSocket.CLOSED) return resolve();
    ws.once('close', () => resolve());
    ws.close();
  });
}

describe('Live Feed, Simulator, WS Hub & G1 Pub/Sub (M2, M3, G1)', () => {
  const bundles: AppBundle[] = [];

  afterEach(async () => {
    while (bundles.length > 0) {
      const b = bundles.pop()!;
      await b.fastify.close();
      await b.eventBus.close();
    }
  });

  async function spawnInstance(shared?: {
    eventBus: InMemoryEventBus;
    matchRepository: InMemoryMatchRepository;
  }) {
    const bundle = await buildAppBundle(testConfig(), {
      userRepository: new InMemoryUserRepository(),
      matchRepository: shared?.matchRepository ?? new InMemoryMatchRepository(),
      eventBus: shared?.eventBus ?? new InMemoryEventBus(),
    });
    bundles.push(bundle);
    await bundle.fastify.listen({ port: 0, host: '127.0.0.1' });
    const addr = bundle.fastify.server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    return { bundle, port };
  }

  async function getTokens(bundle: AppBundle) {
    const adminRes = await bundle.fastify.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'admin@krikbuzz.live', password: 'AdminPassword#2026' },
    });
    const fanRes = await bundle.fastify.inject({
      method: 'POST',
      url: '/api/auth/signup',
      payload: { email: 'fan@example.com', password: 'FanPassword#123', name: 'Fan One' },
    });
    return {
      adminToken: adminRes.json().token as string,
      fanToken: fanRes.json().token as string,
    };
  }

  it('lists 3 seeded matches, protects /simulate (admin-only), and tracks exact legal-ball math', async () => {
    const { bundle } = await spawnInstance();
    const { adminToken, fanToken } = await getTokens(bundle);

    const listRes = await bundle.fastify.inject({ method: 'GET', url: '/api/matches' });
    expect(listRes.statusCode).toBe(200);
    const ids = (listRes.json().matches as Array<{ id: string }>).map((m) => m.id);
    expect(ids).toEqual(expect.arrayContaining(['demo', 'eng-sa-sim', 'pak-nz-classic']));

    // Unauth & Fan blocked
    expect(
      (await bundle.fastify.inject({ method: 'POST', url: '/api/matches/demo/simulate', payload: { action: 'step' } })).statusCode,
    ).toBe(401);
    expect(
      (
        await bundle.fastify.inject({
          method: 'POST',
          url: '/api/matches/demo/simulate',
          headers: { authorization: `Bearer ${fanToken}` },
          payload: { action: 'step' },
        })
      ).statusCode,
    ).toBe(403);

    // Admin bowls wide, no_ball+4, 6, wicket
    await bundle.fastify.inject({
      method: 'POST',
      url: '/api/matches/demo/simulate',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { action: 'step', customBall: { extraType: 'wide', runsExtras: 1 } },
    });
    await bundle.fastify.inject({
      method: 'POST',
      url: '/api/matches/demo/simulate',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { action: 'step', customBall: { extraType: 'no_ball', runsExtras: 1, runsBatter: 4 } },
    });
    await bundle.fastify.inject({
      method: 'POST',
      url: '/api/matches/demo/simulate',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { action: 'step', customBall: { runsBatter: 6 } },
    });
    const last = await bundle.fastify.inject({
      method: 'POST',
      url: '/api/matches/demo/simulate',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { action: 'step', customBall: { isWicket: true, wicketType: 'bowled' } },
    });

    expect(last.statusCode).toBe(200);
    const sc = last.json().match.scorecard;
    expect(sc.runs).toBe(12); // 1 wd + 5 nb+4 + 6 + 0 W
    expect(sc.wickets).toBe(1);
    expect(sc.overs).toBe('0.2'); // only 2 legal deliveries!
    expect(sc.runRate).toBe(36); // 12 runs in 0.333 overs

    // Replay REST endpoint
    const sinceRes = await bundle.fastify.inject({
      method: 'GET',
      url: '/api/matches/demo/balls?since=2',
    });
    expect(sinceRes.statusCode).toBe(200);
    const replaySeqs = (sinceRes.json().balls as Array<{ seq: number }>).map((b) => b.seq);
    expect(replaySeqs).toEqual([3, 4]);

    // Invalid since -> 400; unknown match -> 404
    expect(
      (await bundle.fastify.inject({ method: 'GET', url: '/api/matches/demo/balls?since=-1' })).statusCode,
    ).toBe(400);
    expect(
      (await bundle.fastify.inject({ method: 'GET', url: '/api/matches/nope/balls?since=0' })).statusCode,
    ).toBe(404);
  });

  it('keeps seq strictly monotonic across full match loops', async () => {
    const { bundle } = await spawnInstance();

    // Bowl 30 legal dots -> finishes Innings 1 (5 overs)
    for (let i = 0; i < 30; i += 1) {
      await bundle.matchService.bowlDelivery('demo', { runsBatter: 0, extraType: 'none', isWicket: false });
    }
    const mid = await bundle.matchService.getMatchSummary('demo');
    expect(mid?.status).toBe('innings_break');
    expect(mid?.target).toBe(1);
    expect(mid?.currentSeq).toBe(30);

    // Start Innings 2 and chase immediately with 4
    await bundle.matchService.startSecondInnings('demo');
    await bundle.matchService.bowlDelivery('demo', { runsBatter: 4, extraType: 'none', isWicket: false });
    const done = await bundle.matchService.getMatchSummary('demo');
    expect(done?.status).toBe('completed');
    expect(done?.resultText).toContain('AUS won');
    expect(done?.currentSeq).toBe(31);

    // Loop to cycle 2 -> seq MUST continue at 32 (never reset!)
    await bundle.matchService.startNextCycle('demo');
    const firstOfNewCycle = await bundle.matchService.bowlDelivery('demo', {
      runsBatter: 1,
      extraType: 'none',
      isWicket: false,
    });
    expect(firstOfNewCycle?.ball.matchCycle).toBe(2);
    expect(firstOfNewCycle?.ball.seq).toBe(32);
    expect(firstOfNewCycle?.ball.over).toBe(1);
  });

  it('fans out every ball to 50 concurrent WS clients in under 500ms', async () => {
    const { bundle, port } = await spawnInstance();
    const clients: WebSocket[] = [];
    const latencies: number[] = [];

    const received = new Array<Promise<number>>(50);
    for (let i = 0; i < 50; i += 1) {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo`);
      clients.push(ws);
      received[i] = new Promise<number>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error(`Client ${i} timed out`)), 2000);
        ws.on('message', (raw) => {
          const msg = JSON.parse(raw.toString()) as { type: string; seq?: number; sentAt?: number };
          if (msg.type === 'ball' && msg.seq === 1) {
            clearTimeout(timeout);
            if (typeof msg.sentAt === 'number') latencies.push(Date.now() - msg.sentAt);
            resolve(msg.seq);
          }
        });
      });
    }

    await Promise.all(clients.map(waitForOpen));
    const t0 = Date.now();
    await bundle.matchService.bowlDelivery('demo', { runsBatter: 4, extraType: 'none', isWicket: false });
    const seqs = await Promise.all(received);
    const totalFanoutMs = Date.now() - t0;

    expect(seqs.every((s) => s === 1)).toBe(true);
    expect(totalFanoutMs).toBeLessThan(500);
    if (latencies.length > 0) {
      expect(Math.max(...latencies)).toBeLessThan(500);
    }

    await Promise.all(clients.map(closeSocket));
  });

  it('replays missed balls in strict order before live ones with zero gaps or duplicates', async () => {
    const { bundle, port } = await spawnInstance();

    // Bowl balls 1..6 before client reconnects
    for (let i = 0; i < 6; i += 1) {
      await bundle.matchService.bowlDelivery('demo', { runsBatter: 1, extraType: 'none', isWicket: false });
    }

    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=3`);
    const gotSeqs: number[] = [];

    const done = new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error(`Got only ${gotSeqs.join(',')}`)), 3000);
      ws.on('message', (raw) => {
        const msg = JSON.parse(raw.toString()) as { type: string; seq?: number };
        if (msg.type === 'ball' && typeof msg.seq === 'number') {
          gotSeqs.push(msg.seq);
          if (gotSeqs.length === 5) {
            clearTimeout(timeout);
            resolve();
          }
        }
      });
    });

    await waitForOpen(ws);
    // Fire live balls 7 and 8 while replay may still be flushing
    await bundle.matchService.bowlDelivery('demo', { runsBatter: 2, extraType: 'none', isWicket: false });
    await bundle.matchService.bowlDelivery('demo', { runsBatter: 4, extraType: 'none', isWicket: false });

    await done;
    expect(gotSeqs).toEqual([4, 5, 6, 7, 8]);
    await closeSocket(ws);
  });

  it('scales across 2 hub instances sharing a Pub/Sub bus (G1)', async () => {
    const sharedBus = new InMemoryEventBus();
    const sharedRepo = new InMemoryMatchRepository();
    const inst1 = await spawnInstance({ eventBus: sharedBus, matchRepository: sharedRepo });
    const inst2 = await spawnInstance({ eventBus: sharedBus, matchRepository: sharedRepo });

    // Client connects to Instance 2
    const ws = new WebSocket(`ws://127.0.0.1:${inst2.port}/ws?matchId=demo`);
    const received = new Promise<number>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Cross-instance delivery timed out')), 2000);
      ws.on('message', (raw) => {
        const msg = JSON.parse(raw.toString()) as { type: string; seq?: number };
        if (msg.type === 'ball' && typeof msg.seq === 'number') {
          clearTimeout(timeout);
          resolve(msg.seq);
        }
      });
    });

    await waitForOpen(ws);
    // Ball is bowled on Instance 1
    await inst1.bundle.matchService.bowlDelivery('demo', { runsBatter: 6, extraType: 'none', isWicket: false });

    expect(await received).toBe(1);
    await closeSocket(ws);
  });
});
