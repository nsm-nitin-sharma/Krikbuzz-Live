import type { FastifyInstance } from 'fastify';
import { createChatSchema } from '@krikbuzz/shared';
import type { ChatRepository } from '../repositories/chatRepository.js';
import type { MatchService } from '../services/matchService.js';
import type { ModerationService } from '../services/moderationService.js';
import { SlidingWindowLimiter } from '../services/slidingWindowLimiter.js';
import type { EventBus } from '../ws/pubsub.js';

export interface ChatRoutesOptions {
  chatRepo: ChatRepository;
  matchService: MatchService;
  moderationService: ModerationService;
  eventBus: EventBus;
}

export async function chatRoutes(
  fastify: FastifyInstance,
  opts: ChatRoutesOptions,
): Promise<void> {
  const { chatRepo, matchService, moderationService, eventBus } = opts;
  // Exact hackathon requirement: 5 messages per 10 seconds
  const limiter = new SlidingWindowLimiter(5, 10_000);

  fastify.get<{ Params: { id: string } }>(
    '/api/matches/:id/chat',
    {
      schema: {
        tags: ['Chat'],
        summary: 'Fetch the last 50 moderated fan chat messages for a match',
      },
    },
    async (request, reply) => {
      const match = await matchService.getMatchSummary(request.params.id);
      if (!match) return reply.code(404).send({ error: 'Match not found' });

      const messages = await chatRepo.listRecent(request.params.id, 50);
      return { messages };
    },
  );

  fastify.post<{ Params: { id: string } }>(
    '/api/matches/:id/chat',
    {
      preHandler: [fastify.authenticate],
      schema: {
        tags: ['Chat'],
        summary: 'Post a realtime fan chat message (5/10s rate limit, AI moderation -> 422)',
        security: [{ bearerAuth: [] }],
        body: {
          type: 'object',
          required: ['text'],
          properties: {
            text: { type: 'string', minLength: 1, maxLength: 300 },
          },
        },
      },
    },
    async (request, reply) => {
      const match = await matchService.getMatchSummary(request.params.id);
      if (!match) return reply.code(404).send({ error: 'Match not found' });

      const parsed = createChatSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: parsed.error.issues[0]?.message ?? 'Invalid chat message',
          issues: parsed.error.issues,
        });
      }

      const user = request.authUser!;
      const limit = limiter.consume(`${user.id}:${request.params.id}`);
      if (!limit.allowed) {
        reply.header('Retry-After', String(limit.retryAfterSeconds));
        return reply.code(429).send({
          error: `Rate limit reached (5 messages per 10 seconds). Wait ${limit.retryAfterSeconds}s.`,
          retryAfterSeconds: limit.retryAfterSeconds,
        });
      }

      const mod = await moderationService.check(parsed.data.text);
      if (mod.blocked) {
        return reply.code(422).send({
          error: mod.reason ?? 'Message blocked by moderation',
          blocked: true,
        });
      }

      const saved = await chatRepo.save({
        matchId: request.params.id,
        userId: user.id,
        userName: user.name,
        text: parsed.data.text,
      });

      await eventBus.publish({
        type: 'chat',
        matchId: request.params.id,
        message: saved,
      });

      return reply.code(201).send({ message: saved });
    },
  );
}
