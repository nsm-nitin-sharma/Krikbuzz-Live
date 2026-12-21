import Fastify, { type FastifyInstance } from 'fastify';
import type { AppConfig } from './config/env.js';
import { AuthService } from './services/authService.js';
import { MatchService } from './services/matchService.js';
import { BallSimulator } from './services/ballSimulator.js';
import type { UserRepository } from './repositories/userRepository.js';
import { InMemoryMatchRepository, type MatchRepository } from './repositories/matchRepository.js';
import { InMemoryEventBus, type EventBus } from './ws/pubsub.js';
import { WsHub } from './ws/hub.js';
import { securityPlugin } from './plugins/security.js';
import { authPlugin } from './plugins/auth.js';
import { openApiPlugin } from './plugins/openapi.js';
import { healthRoutes } from './routes/health.js';
import { authRoutes } from './routes/auth.js';
import { matchRoutes } from './routes/matches.js';

export interface BuildAppDeps {
  userRepository: UserRepository;
  matchRepository?: MatchRepository;
  eventBus?: EventBus;
}

export interface AppBundle {
  fastify: FastifyInstance;
  authService: AuthService;
  matchService: MatchService;
  ballSimulator: BallSimulator;
  eventBus: EventBus;
  wsHub: WsHub;
}

export async function buildAppBundle(config: AppConfig, deps: BuildAppDeps): Promise<AppBundle> {
  const fastify = Fastify({
    logger: config.NODE_ENV === 'test' ? false : { level: config.LOG_LEVEL },
    trustProxy: true,
    bodyLimit: 64 * 1024, // 64 KB cap against payload DoS
  });

  const authService = new AuthService(deps.userRepository);
  const matchRepository = deps.matchRepository ?? new InMemoryMatchRepository();
  const eventBus = deps.eventBus ?? new InMemoryEventBus();
  const matchService = new MatchService(matchRepository, eventBus);
  const ballSimulator = new BallSimulator(matchService);
  const wsHub = new WsHub({
    eventBus,
    getBallsSince: (matchId, sinceSeq) => matchService.getBallsSince(matchId, sinceSeq),
    getMatchSummary: (matchId) => matchService.getMatchSummary(matchId),
  });

  // Centralized error handler — never leak internal stack traces to clients
  fastify.setErrorHandler((err: Error & { statusCode?: number }, _request, reply) => {
    const statusCode =
      err.statusCode && err.statusCode >= 400 && err.statusCode < 600 ? err.statusCode : 500;
    if (statusCode >= 500) {
      fastify.log.error(err);
      return reply.code(500).send({ error: 'Internal server error' });
    }
    return reply.code(statusCode).send({ error: err.message });
  });

  await fastify.register(securityPlugin, { config });
  await fastify.register(openApiPlugin);
  await fastify.register(authPlugin, { config, authService });

  await fastify.register(healthRoutes);
  await fastify.register(authRoutes, { authService });
  await fastify.register(matchRoutes, { matchService, ballSimulator });

  await matchService.ensureDefaultMatches();
  await authService.ensureSeededAdmin({
    email: config.ADMIN_EMAIL,
    password: config.ADMIN_PASSWORD,
    name: config.ADMIN_NAME,
  });

  // Attach native WebSocket server to Fastify's HTTP server
  wsHub.attach(fastify.server);

  fastify.addHook('onClose', async () => {
    ballSimulator.stopAll();
    await wsHub.close();
  });

  return { fastify, authService, matchService, ballSimulator, eventBus, wsHub };
}

/** Convenience builder kept for lightweight Phase 1 auth tests. */
export async function buildApp(config: AppConfig, deps: BuildAppDeps): Promise<FastifyInstance> {
  const bundle = await buildAppBundle(config, deps);
  return bundle.fastify;
}
