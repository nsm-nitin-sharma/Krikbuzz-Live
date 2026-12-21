import type { FastifyInstance } from 'fastify';
import { simulateRequestSchema } from '@krikbuzz/shared';
import type { BallSimulator } from '../services/ballSimulator.js';
import type { MatchService } from '../services/matchService.js';

export interface MatchRoutesOptions {
  matchService: MatchService;
  ballSimulator: BallSimulator;
}

export async function matchRoutes(
  fastify: FastifyInstance,
  opts: MatchRoutesOptions,
): Promise<void> {
  const { matchService, ballSimulator } = opts;

  fastify.get(
    '/api/matches',
    {
      schema: {
        tags: ['Matches'],
        summary: 'List all matches with live derived scorecards',
      },
    },
    async () => {
      const matches = await matchService.listMatches();
      return { matches };
    },
  );

  fastify.get<{ Params: { id: string } }>(
    '/api/matches/:id',
    {
      schema: {
        tags: ['Matches'],
        summary: 'Get a single match summary and live scorecard',
      },
    },
    async (request, reply) => {
      const match = await matchService.getMatchSummary(request.params.id);
      if (!match) {
        return reply.code(404).send({ error: 'Match not found' });
      }
      return { match };
    },
  );

  fastify.get<{ Params: { id: string }; Querystring: { since?: string } }>(
    '/api/matches/:id/balls',
    {
      schema: {
        tags: ['Matches'],
        summary: 'Return every ball after seq in strict ascending order (replay endpoint)',
        querystring: {
          type: 'object',
          properties: {
            since: { type: 'string', description: 'Return deliveries with seq > since (default 0)' },
          },
        },
      },
    },
    async (request, reply) => {
      const match = await matchService.getMatchSummary(request.params.id);
      if (!match) {
        return reply.code(404).send({ error: 'Match not found' });
      }

      let since = 0;
      if (request.query.since !== undefined && request.query.since.trim() !== '') {
        const parsed = Number(request.query.since);
        if (!Number.isInteger(parsed) || parsed < 0) {
          return reply.code(400).send({ error: 'Query param "since" must be a non-negative integer' });
        }
        since = parsed;
      }

      const balls = await matchService.getBallsSince(request.params.id, since);
      return { balls };
    },
  );

  fastify.post<{ Params: { id: string } }>(
    '/api/matches/:id/simulate',
    {
      preHandler: [fastify.requireAdmin],
      schema: {
        tags: ['Admin'],
        summary: 'Admin-only simulation control (start, pause, step, reset, set_speed)',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const parsed = simulateRequestSchema.safeParse(request.body ?? {});
      if (!parsed.success) {
        return reply.code(400).send({
          error: parsed.error.issues[0]?.message ?? 'Invalid simulation payload',
          issues: parsed.error.issues,
        });
      }

      const matchId = request.params.id;
      const existing = await matchService.getMatchSummary(matchId);
      if (!existing) {
        return reply.code(404).send({ error: 'Match not found' });
      }

      const { action, intervalMs, customBall } = parsed.data;

      if (action === 'start') {
        ballSimulator.start(matchId, intervalMs ?? 2500);
        return {
          status: 'started',
          running: true,
          intervalMs: intervalMs ?? 2500,
          match: existing,
        };
      }

      if (action === 'pause') {
        ballSimulator.pause(matchId);
        return { status: 'paused', running: false, match: existing };
      }

      if (action === 'set_speed') {
        ballSimulator.setSpeed(matchId, intervalMs ?? 2500);
        return {
          status: 'speed_updated',
          running: ballSimulator.isRunning(matchId),
          intervalMs: intervalMs ?? 2500,
          match: existing,
        };
      }

      if (action === 'reset') {
        const nextMatch = await matchService.startNextCycle(matchId);
        return { status: 'reset', match: nextMatch };
      }

      // action === 'step'
      if (existing.status === 'innings_break') {
        const resumed = await matchService.startSecondInnings(matchId);
        const result = await matchService.bowlDelivery(matchId, customBall);
        return { status: 'stepped', ball: result?.ball ?? null, match: result?.match ?? resumed };
      }
      if (existing.status === 'completed') {
        await matchService.startNextCycle(matchId);
      }

      const result = await matchService.bowlDelivery(matchId, customBall);
      return {
        status: 'stepped',
        ball: result?.ball ?? null,
        match: result?.match ?? existing,
      };
    },
  );
}
