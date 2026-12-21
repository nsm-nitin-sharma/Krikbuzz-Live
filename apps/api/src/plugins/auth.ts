import fp from 'fastify-plugin';
import fastifyJwt from '@fastify/jwt';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { PublicUser, UserRole } from '@krikbuzz/shared';
import type { AppConfig } from '../config/env.js';
import type { AuthService } from '../services/authService.js';

export interface JwtPayload {
  sub: string;
  email: string;
  role: UserRole;
  name: string;
}

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: JwtPayload;
    user: JwtPayload;
  }
}

declare module 'fastify' {
  interface FastifyInstance {
    authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
    requireAdmin: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
    signAuthToken: (user: PublicUser) => string;
  }
  interface FastifyRequest {
    authUser?: PublicUser;
  }
}

export interface AuthPluginOptions {
  config: AppConfig;
  authService: AuthService;
}

export const authPlugin = fp<AuthPluginOptions>(async (fastify, opts) => {
  await fastify.register(fastifyJwt, {
    secret: opts.config.JWT_SECRET,
    sign: {
      algorithm: 'HS256',
      expiresIn: opts.config.JWT_EXPIRES_IN,
    },
    verify: {
      algorithms: ['HS256'],
    },
  });

  fastify.decorate('signAuthToken', (user: PublicUser): string => {
    return fastify.jwt.sign({
      sub: user.id,
      email: user.email,
      role: user.role,
      name: user.name,
    });
  });

  fastify.decorate(
    'authenticate',
    async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
      try {
        await request.jwtVerify();
      } catch {
        reply.code(401).send({ error: 'Authentication required' });
        return;
      }

      const freshUser = await opts.authService.getById(request.user.sub);
      if (!freshUser) {
        reply.code(401).send({ error: 'Invalid or expired session' });
        return;
      }

      request.authUser = freshUser;
    },
  );

  fastify.decorate(
    'requireAdmin',
    async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
      await fastify.authenticate(request, reply);
      if (reply.sent) return;

      // Enforce server-side role from fresh DB record, never trusting client claims alone
      if (!request.authUser || request.authUser.role !== 'admin') {
        reply.code(403).send({ error: 'Admin access required' });
      }
    },
  );
});
