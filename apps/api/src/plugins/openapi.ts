import fp from 'fastify-plugin';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';

export const openApiPlugin = fp(async (fastify) => {
  await fastify.register(swagger, {
    openapi: {
      openapi: '3.1.0',
      info: {
        title: 'Krikbuzz Live API',
        description:
          'Real-time cricket match centre API with sub-500ms WebSocket fan-out, replay-before-live catch-up, locked over predictions, moderated fan chat, and grounded AI Q&A.',
        version: '0.1.0',
      },
      components: {
        securitySchemes: {
          bearerAuth: {
            type: 'http',
            scheme: 'bearer',
            bearerFormat: 'JWT',
          },
        },
      },
      tags: [
        { name: 'Health', description: 'Service liveness & readiness' },
        { name: 'Auth', description: 'Signup, login, and session hydration (M1)' },
        { name: 'Matches', description: 'Live match list, scorecards, and replay balls (M2, M3)' },
        { name: 'Predictions', description: 'Over predictions and live leaderboard (M4)' },
        { name: 'Chat', description: 'Realtime fan chat with rate limit and AI moderation (M5)' },
        { name: 'AI', description: 'Grounded Ask the Match and innings summaries (M6, G2)' },
        { name: 'Admin', description: 'Server-enforced admin simulator controls' },
      ],
    },
  });

  await fastify.register(swaggerUi, {
    routePrefix: '/docs',
    uiConfig: {
      docExpansion: 'list',
      deepLinking: true,
    },
  });
});
