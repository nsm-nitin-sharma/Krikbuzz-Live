import './loadEnv.js';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  HOST: z.string().default('0.0.0.0'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  CORS_ORIGIN: z.string().default('http://localhost:3000'),

  JWT_SECRET: z.string().min(1).default('dev-only-insecure-secret-change-in-production-min-32-chars'),
  JWT_EXPIRES_IN: z.string().default('24h'),

  ADMIN_EMAIL: z.string().email().optional(),
  ADMIN_PASSWORD: z.string().min(8).optional(),
  ADMIN_NAME: z.string().min(2).max(80).default('Match Admin'),

  DATABASE_URL: z.string().optional(),
  REDIS_URL: z.string().optional(),

  LLM_PROVIDER: z.enum(['auto', 'groq', 'gemini']).default('auto'),

  GROQ_API_KEY: z.string().optional(),
  GROQ_FAST_MODEL: z.string().default('llama-3.1-8b-instant'),
  GROQ_SMART_MODEL: z.string().default('llama-3.3-70b-versatile'),

  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default('gemini-2.0-flash'),

  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().default('mailto:admin@krikbuzz.live'),
});

export type AppConfig = z.infer<typeof envSchema>;

export function loadConfig(source: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.parse(source);

  if (parsed.NODE_ENV === 'production') {
    if (parsed.JWT_SECRET.length < 32 || parsed.JWT_SECRET.includes('dev-only-insecure')) {
      throw new Error('SECURITY ERROR: JWT_SECRET must be a strong random string (>= 32 chars) in production.');
    }
    if (!parsed.DATABASE_URL) {
      throw new Error('CONFIG ERROR: DATABASE_URL is required in production.');
    }
  }

  return parsed;
}
