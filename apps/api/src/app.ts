import Fastify, { type FastifyInstance } from 'fastify';
import type { AppConfig } from './config/env.js';
import { AuthService } from './services/authService.js';
import { type UserRepository } from './repositories/userRepository.js';
import { securityPlugin } from './plugins/security.js';
import { authPlugin } from './plugins/auth.js';
import { openApiPlugin } from './plugins/openapi.js';
import { healthRoutes } from './routes/health.js';
import { authRoutes } from './routes/auth.js';

export interface BuildAppDeps {
  userRepository: UserRepository;
}

export async function buildApp(config: AppConfig, deps: BuildAppDeps): Promise<FastifyInstance> {
  const fastify = Fastify({
    logger: config.NODE_ENV === 'test' ? false : { level: config.LOG_LEVEL },
    trustProxy: true,
    bodyLimit: 64 * 1024, // 64 KB cap against payload DoS
  });

  const authService = new AuthService(deps.userRepository);

  // Centralized error handler — never leak internal stack traces to clients
  fastify.setErrorHandler((err: Error & { statusCode?: number }, _request, reply) => {
    const statusCode = err.statusCode && err.statusCode >= 400 && err.statusCode < 600
      ? err.statusCode
      : 500;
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

  // Seed admin user idempotently when credentials are provided via env
  await authService.ensureSeededAdmin({
    email: config.ADMIN_EMAIL,
    password: config.ADMIN_PASSWORD,
    name: config.ADMIN_NAME,
  });

  return fastify;
}
