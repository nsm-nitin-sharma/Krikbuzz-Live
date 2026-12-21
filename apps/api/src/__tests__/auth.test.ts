import { describe, expect, it } from 'vitest';
import { loadConfig } from '../config/env.js';
import { InMemoryUserRepository } from '../repositories/userRepository.js';
import { buildApp } from '../app.js';

async function createTestApp() {
  const config = loadConfig({
    NODE_ENV: 'test',
    JWT_SECRET: 'test-only-super-strong-jwt-secret-key-min-32-chars',
    JWT_EXPIRES_IN: '24h',
    ADMIN_EMAIL: 'admin@krikbuzz.live',
    ADMIN_PASSWORD: 'AdminPassword#2026',
    ADMIN_NAME: 'Match Admin',
    CORS_ORIGIN: 'http://localhost:3000',
  });
  const userRepository = new InMemoryUserRepository();
  const app = await buildApp(config, { userRepository });

  // Register a test-only admin-protected route to prove server-side RBAC enforcement
  app.post('/api/_test/admin-only', { preHandler: [app.requireAdmin] }, async () => ({
    ok: true,
  }));

  await app.ready();
  return app;
}

describe('Health & Auth API (M1)', () => {
  it('GET /api/health returns exact contract { status: "ok" }', async () => {
    const app = await createTestApp();
    const res = await app.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok' });
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    await app.close();
  });

  it('signs up a fan, enforces fan role, hides password hash, and rejects duplicates', async () => {
    const app = await createTestApp();

    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/signup',
      payload: {
        email: 'Virat@Example.com',
        password: 'StrongPassword123',
        name: 'Virat Fan',
      },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(typeof body.token).toBe('string');
    expect(body.user.email).toBe('virat@example.com');
    expect(body.user.role).toBe('fan');
    expect(body.user.passwordHash).toBeUndefined();
    expect(body.user.password).toBeUndefined();

    // Duplicate email -> 409
    const dup = await app.inject({
      method: 'POST',
      url: '/api/auth/signup',
      payload: {
        email: 'virat@example.com',
        password: 'AnotherPassword123',
        name: 'Duplicate',
      },
    });
    expect(dup.statusCode).toBe(409);

    // Privilege escalation attempt via role field -> rejected 400
    const escalation = await app.inject({
      method: 'POST',
      url: '/api/auth/signup',
      payload: {
        email: 'hacker@example.com',
        password: 'StrongPassword123',
        name: 'Attacker',
        role: 'admin',
      },
    });
    expect(escalation.statusCode).toBe(400);

    // Short password -> rejected 400
    const weak = await app.inject({
      method: 'POST',
      url: '/api/auth/signup',
      payload: {
        email: 'short@example.com',
        password: '123',
        name: 'Short',
      },
    });
    expect(weak.statusCode).toBe(400);

    await app.close();
  });

  it('logs in with valid credentials and returns identical generic 401 on failures', async () => {
    const app = await createTestApp();
    await app.inject({
      method: 'POST',
      url: '/api/auth/signup',
      payload: { email: 'fan@example.com', password: 'ValidPassword123', name: 'Test Fan' },
    });

    const ok = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'fan@example.com', password: 'ValidPassword123' },
    });
    expect(ok.statusCode).toBe(200);
    expect(typeof ok.json().token).toBe('string');

    const badPass = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'fan@example.com', password: 'WrongPassword!' },
    });
    const badEmail = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'nobody@example.com', password: 'WrongPassword!' },
    });
    expect(badPass.statusCode).toBe(401);
    expect(badEmail.statusCode).toBe(401);
    expect(badPass.json().error).toBe(badEmail.json().error);

    await app.close();
  });

  it('enforces Bearer JWT and server-side admin RBAC', async () => {
    const app = await createTestApp();

    // Missing token -> 401
    expect((await app.inject({ method: 'GET', url: '/api/auth/me' })).statusCode).toBe(401);

    // Tampered token -> 401
    expect(
      (
        await app.inject({
          method: 'GET',
          url: '/api/auth/me',
          headers: { authorization: 'Bearer invalid.jwt.token' },
        })
      ).statusCode,
    ).toBe(401);

    // Fan token -> 200 on /me, 403 on admin-only route
    const fanSignup = await app.inject({
      method: 'POST',
      url: '/api/auth/signup',
      payload: { email: 'fan2@example.com', password: 'ValidPassword123', name: 'Fan Two' },
    });
    const fanToken = fanSignup.json().token as string;
    expect(
      (
        await app.inject({
          method: 'GET',
          url: '/api/auth/me',
          headers: { authorization: `Bearer ${fanToken}` },
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/_test/admin-only',
          headers: { authorization: `Bearer ${fanToken}` },
        })
      ).statusCode,
    ).toBe(403);

    // Seeded admin token -> 200 on admin-only route
    const adminLogin = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'admin@krikbuzz.live', password: 'AdminPassword#2026' },
    });
    expect(adminLogin.statusCode).toBe(200);
    const adminToken = adminLogin.json().token as string;
    expect(adminLogin.json().user.role).toBe('admin');
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/_test/admin-only',
          headers: { authorization: `Bearer ${adminToken}` },
        })
      ).statusCode,
    ).toBe(200);

    await app.close();
  });

  it('serves OpenAPI specification at /docs/json', async () => {
    const app = await createTestApp();
    const res = await app.inject({ method: 'GET', url: '/docs/json' });
    expect(res.statusCode).toBe(200);
    const spec = res.json();
    expect(spec.info.title).toBe('Krikbuzz Live API');
    expect(spec.paths['/api/health']).toBeDefined();
    expect(spec.paths['/api/auth/signup']).toBeDefined();
    await app.close();
  });
});
