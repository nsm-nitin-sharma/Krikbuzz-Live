import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { MatchService } from '../services/matchService.js';
import type { PushService } from '../services/pushService.js';

const subscribeSchema = z
  .object({
    endpoint: z.string().url().max(2048),
    keys: z.object({
      p256dh: z.string().min(10).max(512),
      auth: z.string().min(6).max(256),
    }),
  })
  .strict();

export interface PushRoutesOptions {
  pushService: PushService;
  matchService: MatchService;
}

export async function pushRoutes(
  fastify: FastifyInstance,
  opts: PushRoutesOptions,
): Promise<void> {
  const { pushService, matchService } = opts;

  fastify.get(
    '/api/push/vapid-public-key',
    {
      schema: {
        tags: ['Push'],
        summary: 'Get Web Push VAPID public key (Bonus: wicket alerts)',
      },
    },
    async () => ({
      enabled: pushService.enabled,
      publicKey: pushService.publicKey,
    }),
  );

  fastify.post<{ Params: { id: string } }>(
    '/api/matches/:id/push/subscribe',
    {
      preHandler: [fastify.authenticate],
      schema: {
        tags: ['Push'],
        summary: 'Subscribe authenticated device to wicket push alerts for a match',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const match = await matchService.getMatchSummary(request.params.id);
      if (!match) return reply.code(404).send({ error: 'Match not found' });

      const parsed = subscribeSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: parsed.error.issues[0]?.message ?? 'Invalid push subscription',
        });
      }

      const saved = await pushService.subscribe({
        userId: request.authUser!.id,
        matchId: request.params.id,
        endpoint: parsed.data.endpoint,
        p256dh: parsed.data.keys.p256dh,
        auth: parsed.data.keys.auth,
      });

      return reply.code(201).send({ subscribed: true, id: saved.id });
    },
  );
}
