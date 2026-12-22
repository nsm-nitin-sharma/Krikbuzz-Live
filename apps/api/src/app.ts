import Fastify, { type FastifyInstance } from 'fastify';
import type { AppConfig } from './config/env.js';
import { AuthService } from './services/authService.js';
import { MatchService, rollRandomBall } from './services/matchService.js';
import { OverPlanner } from './services/overPlanner.js';
import { BallSimulator } from './services/ballSimulator.js';
import { AiRouter } from './services/aiRouter.js';
import { ModerationService } from './services/moderationService.js';
import { CommentaryService } from './services/commentaryService.js';
import { AskService } from './services/askService.js';
import { SummaryService } from './services/summaryService.js';
import { PredictionService } from './services/predictionService.js';
import { PushService } from './services/pushService.js';
import type { UserRepository } from './repositories/userRepository.js';
import { InMemoryMatchRepository, type MatchRepository } from './repositories/matchRepository.js';
import {
  InMemoryPredictionRepository,
  type PredictionRepository,
} from './repositories/predictionRepository.js';
import { InMemoryChatRepository, type ChatRepository } from './repositories/chatRepository.js';
import {
  InMemorySummaryRepository,
  type SummaryRepository,
} from './repositories/summaryRepository.js';
import { InMemoryPushRepository, type PushRepository } from './repositories/pushRepository.js';
import { InMemoryEventBus, type EventBus } from './ws/pubsub.js';
import { WsHub } from './ws/hub.js';
import { securityPlugin } from './plugins/security.js';
import { authPlugin } from './plugins/auth.js';
import { openApiPlugin } from './plugins/openapi.js';
import { healthRoutes } from './routes/health.js';
import { authRoutes } from './routes/auth.js';
import { matchRoutes } from './routes/matches.js';
import { predictionRoutes } from './routes/predictions.js';
import { chatRoutes } from './routes/chat.js';
import { askRoutes } from './routes/ask.js';
import { pushRoutes } from './routes/push.js';

export interface BuildAppDeps {
  userRepository: UserRepository;
  matchRepository?: MatchRepository;
  predictionRepository?: PredictionRepository;
  chatRepository?: ChatRepository;
  summaryRepository?: SummaryRepository;
  pushRepository?: PushRepository;
  eventBus?: EventBus;
}

export interface AppBundle {
  fastify: FastifyInstance;
  authService: AuthService;
  matchService: MatchService;
  ballSimulator: BallSimulator;
  predictionService: PredictionService;
  moderationService: ModerationService;
  askService: AskService;
  summaryService: SummaryService;
  aiRouter: AiRouter;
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
  const predictionRepository =
    deps.predictionRepository ??
    new InMemoryPredictionRepository(async (userId) => {
      const u = await deps.userRepository.findById(userId);
      return u?.name ?? 'Fan';
    });
  const chatRepository = deps.chatRepository ?? new InMemoryChatRepository();
  const summaryRepository = deps.summaryRepository ?? new InMemorySummaryRepository();
  const pushRepository = deps.pushRepository ?? new InMemoryPushRepository();
  const eventBus = deps.eventBus ?? new InMemoryEventBus();

  const aiRouter = new AiRouter(config);
  const matchService = new MatchService(matchRepository, eventBus);
  if (config.NODE_ENV !== 'test') {
    matchService.setPlanner(new OverPlanner(aiRouter, rollRandomBall));
  }
  const ballSimulator = new BallSimulator(matchService);
  const predictionService = new PredictionService(predictionRepository, matchService, eventBus);
  const moderationService = new ModerationService(aiRouter);
  const commentaryService = new CommentaryService(aiRouter, matchService);
  const askService = new AskService(aiRouter);
  const summaryService = new SummaryService(summaryRepository, aiRouter, eventBus);
  const pushService = new PushService(pushRepository, config);

  // Wire non-blocking lifecycle hooks (NEVER delay live WS ball broadcast!)
  matchService.setHooks({
    onBallPersisted: (ball, scorecard) => {
      commentaryService.scheduleUpgrade(ball, scorecard);
    },
    onOverComplete: async (ev) => {
      await predictionService.scoreCompletedOver(ev);
    },
    onInningsComplete: async (ev) => {
      await summaryService.generateAndSave(ev);
    },
    onWicket: async (ev) => {
      await pushService.notifyWicket(ev);
    },
  });

  // Keep hot match cache synchronized across multi-instance Pub/Sub hubs (G1)
  eventBus.subscribe((event) => {
    matchService.syncExternalEvent(event);
  });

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

  await fastify.register(healthRoutes, {
    getReadiness: () => ({
      status: 'ready',
      pubsub: eventBus.mode,
      aiEnabled: aiRouter.hasAnyProvider(),
      wsConnections: wsHub.getConnectionCount(),
      uptimeSeconds: Math.floor(process.uptime()),
    }),
  });
  await fastify.register(authRoutes, { authService });
  await fastify.register(matchRoutes, { matchService, ballSimulator });
  await fastify.register(predictionRoutes, { predictionService, matchService });
  await fastify.register(chatRoutes, {
    chatRepo: chatRepository,
    matchService,
    moderationService,
    eventBus,
  });
  await fastify.register(askRoutes, {
    askService,
    summaryService,
    matchService,
    matchRepository,
  });
  await fastify.register(pushRoutes, { pushService, matchService });

  await matchService.ensureDefaultMatches();
  await authService.ensureSeededAdmin({
    email: config.ADMIN_EMAIL,
    password: config.ADMIN_PASSWORD,
    name: config.ADMIN_NAME,
  });

  wsHub.attach(fastify.server);

  fastify.addHook('onClose', async () => {
    ballSimulator.stopAll();
    await wsHub.close();
  });

  return {
    fastify,
    authService,
    matchService,
    ballSimulator,
    predictionService,
    moderationService,
    askService,
    summaryService,
    aiRouter,
    eventBus,
    wsHub,
  };
}

/** Convenience builder kept for lightweight Phase 1 auth tests. */
export async function buildApp(config: AppConfig, deps: BuildAppDeps): Promise<FastifyInstance> {
  const bundle = await buildAppBundle(config, deps);
  return bundle.fastify;
}
