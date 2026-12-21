import type { FastifyInstance } from 'fastify';

export interface ReadinessSnapshot {
  status: 'ready';
  pubsub: 'redis' | 'memory';
  aiEnabled: boolean;
  wsConnections: number;
  uptimeSeconds: number;
}

export interface HealthRoutesOptions {
  getReadiness?: () => ReadinessSnapshot;
}

export async function healthRoutes(
  fastify: FastifyInstance,
  opts: HealthRoutesOptions = {},
): Promise<void> {
  // Exact hackathon contract — never add extra fields here.
  fastify.get(
    '/api/health',
    {
      schema: {
        tags: ['Health'],
        summary: 'Health check endpoint',
        response: {
          200: {
            type: 'object',
            required: ['status'],
            properties: {
              status: { type: 'string', enum: ['ok'] },
            },
          },
        },
      },
    },
    async () => ({ status: 'ok' }),
  );

  // Operational readiness endpoint (exposes zero secrets or internal URLs).
  fastify.get(
    '/api/ready',
    {
      schema: {
        tags: ['Health'],
        summary: 'Service readiness and runtime telemetry (no secrets)',
      },
    },
    async () =>
      opts.getReadiness?.() ?? {
        status: 'ready',
        pubsub: 'memory',
        aiEnabled: false,
        wsConnections: 0,
        uptimeSeconds: Math.floor(process.uptime()),
      },
  );
}
