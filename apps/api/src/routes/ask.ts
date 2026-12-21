import type { FastifyInstance } from 'fastify';
import { askQuestionSchema } from '@krikbuzz/shared';
import type { MatchRepository } from '../repositories/matchRepository.js';
import type { AskService } from '../services/askService.js';
import type { MatchService } from '../services/matchService.js';
import { SlidingWindowLimiter } from '../services/slidingWindowLimiter.js';
import type { SummaryService } from '../services/summaryService.js';

export interface AskRoutesOptions {
  askService: AskService;
  summaryService: SummaryService;
  matchService: MatchService;
  matchRepository: MatchRepository;
}

export async function askRoutes(
  fastify: FastifyInstance,
  opts: AskRoutesOptions,
): Promise<void> {
  const { askService, summaryService, matchService, matchRepository } = opts;
  // Locked decision: 6 Ask requests per 60s per user to protect Groq/Gemini free-tier quotas
  const askLimiter = new SlidingWindowLimiter(6, 60_000);

  fastify.post<{ Params: { id: string } }>(
    '/api/matches/:id/ask',
    {
      preHandler: [fastify.authenticate],
      schema: {
        tags: ['AI'],
        summary: 'Ask a data-grounded question about the match (login required, 6 req/60s)',
        security: [{ bearerAuth: [] }],
        body: {
          type: 'object',
          required: ['question'],
          properties: {
            question: { type: 'string', minLength: 2, maxLength: 300 },
          },
        },
      },
    },
    async (request, reply) => {
      const match = await matchService.getMatchSummary(request.params.id);
      if (!match) return reply.code(404).send({ error: 'Match not found' });

      const parsed = askQuestionSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: parsed.error.issues[0]?.message ?? 'Invalid question',
          issues: parsed.error.issues,
        });
      }

      const limit = askLimiter.consume(request.authUser!.id);
      if (!limit.allowed) {
        reply.header('Retry-After', String(limit.retryAfterSeconds));
        return reply.code(429).send({
          error: `Ask limit reached (6 questions per minute). Wait ${limit.retryAfterSeconds}s.`,
          retryAfterSeconds: limit.retryAfterSeconds,
        });
      }

      const cycleBalls = await matchRepository.getCycleBalls(match.id, match.matchCycle);
      const result = await askService.ask(parsed.data.question, match, cycleBalls);
      return reply.code(200).send(result);
    },
  );

  fastify.get<{ Params: { id: string } }>(
    '/api/matches/:id/summaries',
    {
      schema: {
        tags: ['AI'],
        summary: 'Get generated AI innings summaries (3 grounded highlights per innings, G2)',
      },
    },
    async (request, reply) => {
      const match = await matchService.getMatchSummary(request.params.id);
      if (!match) return reply.code(404).send({ error: 'Match not found' });

      const summaries = await summaryService.listForMatch(match.id, match.matchCycle);
      return { summaries };
    },
  );
}
