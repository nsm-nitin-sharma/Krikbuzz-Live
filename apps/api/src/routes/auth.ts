import type { FastifyInstance } from 'fastify';
import { loginSchema, signupSchema } from '@krikbuzz/shared';
import { DuplicateEmailError } from '../repositories/userRepository.js';
import type { AuthService } from '../services/authService.js';
import { InvalidCredentialsError } from '../services/authService.js';

export interface AuthRoutesOptions {
  authService: AuthService;
}

export async function authRoutes(
  fastify: FastifyInstance,
  opts: AuthRoutesOptions,
): Promise<void> {
  const { authService } = opts;

  fastify.post(
    '/api/auth/signup',
    {
      config: {
        rateLimit: { max: 15, timeWindow: '1 minute' },
      },
      schema: {
        tags: ['Auth'],
        summary: 'Create a fan account (server always enforces fan role)',
        body: {
          type: 'object',
          required: ['email', 'password', 'name'],
          properties: {
            email: { type: 'string', format: 'email' },
            password: { type: 'string', minLength: 8, maxLength: 128 },
            name: { type: 'string', minLength: 2, maxLength: 80 },
          },
        },
      },
    },
    async (request, reply) => {
      const parsed = signupSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: parsed.error.issues[0]?.message ?? 'Invalid signup payload',
          issues: parsed.error.issues,
        });
      }

      try {
        const user = await authService.signup(parsed.data);
        const token = fastify.signAuthToken(user);
        return reply.code(201).send({ token, user });
      } catch (err) {
        if (err instanceof DuplicateEmailError) {
          return reply.code(409).send({ error: err.message });
        }
        throw err;
      }
    },
  );

  fastify.post(
    '/api/auth/login',
    {
      config: {
        rateLimit: { max: 20, timeWindow: '1 minute' },
      },
      schema: {
        tags: ['Auth'],
        summary: 'Log in with email and password to receive a Bearer JWT',
        body: {
          type: 'object',
          required: ['email', 'password'],
          properties: {
            email: { type: 'string', format: 'email' },
            password: { type: 'string' },
          },
        },
      },
    },
    async (request, reply) => {
      const parsed = loginSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: parsed.error.issues[0]?.message ?? 'Invalid login payload',
          issues: parsed.error.issues,
        });
      }

      try {
        const user = await authService.login(parsed.data);
        const token = fastify.signAuthToken(user);
        return reply.code(200).send({ token, user });
      } catch (err) {
        if (err instanceof InvalidCredentialsError) {
          return reply.code(401).send({ error: err.message });
        }
        throw err;
      }
    },
  );

  fastify.get(
    '/api/auth/me',
    {
      preHandler: [fastify.authenticate],
      schema: {
        tags: ['Auth'],
        summary: 'Get current authenticated user profile',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request) => ({ user: request.authUser }),
  );
}
