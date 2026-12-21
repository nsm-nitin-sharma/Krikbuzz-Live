import fp from 'fastify-plugin';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import type { AppConfig } from '../config/env.js';

export interface SecurityPluginOptions {
  config: AppConfig;
}

export const securityPlugin = fp<SecurityPluginOptions>(async (fastify, opts) => {
  const allowedOrigins = opts.config.CORS_ORIGIN.split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  await fastify.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'"], // needed for Swagger UI /docs
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:'],
      },
    },
    frameguard: { action: 'deny' },
    noSniff: true,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  });

  await fastify.register(cors, {
    origin: (origin, cb) => {
      // Allow server-to-server / curl / automated tests with no Origin header
      if (!origin) return cb(null, true);
      if (allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
        return cb(null, true);
      }
      const err = new Error('Origin not allowed by CORS') as Error & { statusCode?: number };
      err.statusCode = 403;
      return cb(err, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });

  await fastify.register(rateLimit, {
    global: true,
    max: 180,
    timeWindow: '1 minute',
    errorResponseBuilder: (_request, context) => ({
      error: `Rate limit exceeded. Try again in ${Math.ceil(context.ttl / 1000)} seconds.`,
    }),
  });
});
