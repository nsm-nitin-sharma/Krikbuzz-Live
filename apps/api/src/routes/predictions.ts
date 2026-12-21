import type { FastifyInstance } from 'fastify';
import { createPredictionSchema } from '@krikbuzz/shared';
import { DuplicatePredictionError } from '../repositories/predictionRepository.js';
import type { MatchService } from '../services/matchService.js';
import {
  PredictionLockedError,
  type PredictionService,
} from '../services/predictionService.js';

export interface PredictionRoutesOptions {
  predictionService: PredictionService;
  matchService: MatchService;
}

export async function predictionRoutes(
  fastify: FastifyInstance,
  opts: PredictionRoutesOptions,
): Promise<void> {
  const { predictionService, matchService } = opts;

  fastify.post<{ Params: { id: string } }>(
    '/api/matches/:id/predictions',
    {
      preHandler: [fastify.authenticate],
      schema: {
        tags: ['Predictions'],
        summary: 'Lock a pre-over runs bucket prediction (0-5, 6-10, 11+)',
        security: [{ bearerAuth: [] }],
        body: {
          type: 'object',
          required: ['innings', 'over', 'bucket'],
          properties: {
            innings: { type: 'integer', enum: [1, 2] },
            over: { type: 'integer', minimum: 1 },
            bucket: { type: 'string', enum: ['0-5', '6-10', '11+'] },
          },
        },
      },
    },
    async (request, reply) => {
      const parsed = createPredictionSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: parsed.error.issues[0]?.message ?? 'Invalid prediction payload',
          issues: parsed.error.issues,
        });
      }

      try {
        const prediction = await predictionService.placePrediction({
          matchId: request.params.id,
          userId: request.authUser!.id,
          innings: parsed.data.innings,
          over: parsed.data.over,
          bucket: parsed.data.bucket,
        });
        return reply.code(201).send({ prediction });
      } catch (err) {
        if (err instanceof PredictionLockedError || err instanceof DuplicatePredictionError) {
          return reply.code(409).send({ error: err.message });
        }
        throw err;
      }
    },
  );

  fastify.get<{ Params: { id: string } }>(
    '/api/matches/:id/predictions/me',
    {
      preHandler: [fastify.authenticate],
      schema: {
        tags: ['Predictions'],
        summary: 'Get authenticated fan predictions for the active match cycle',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const match = await matchService.getMatchSummary(request.params.id);
      if (!match) return reply.code(404).send({ error: 'Match not found' });

      const predictions = await predictionService.listUserPredictions(
        request.params.id,
        request.authUser!.id,
      );
      return { predictions };
    },
  );

  fastify.get<{ Params: { id: string } }>(
    '/api/matches/:id/leaderboard',
    {
      schema: {
        tags: ['Predictions'],
        summary: 'Get live prediction leaderboard for a match',
      },
    },
    async (request, reply) => {
      const match = await matchService.getMatchSummary(request.params.id);
      if (!match) return reply.code(404).send({ error: 'Match not found' });

      const leaderboard = await predictionService.getLeaderboard(request.params.id);
      return { leaderboard };
    },
  );
}
