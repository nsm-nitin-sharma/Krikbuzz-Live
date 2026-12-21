import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { PublicUser, UserRole } from '@krikbuzz/shared';
import type { AppDb } from '../db/client.js';
import { users } from '../db/schema.js';

export interface StoredUser extends PublicUser {
  passwordHash: string;
}

export interface CreateUserParams {
  email: string;
  name: string;
  passwordHash: string;
  role: UserRole;
}

export class DuplicateEmailError extends Error {
  constructor() {
    super('An account with this email already exists');
    this.name = 'DuplicateEmailError';
  }
}

export interface UserRepository {
  findByEmail(email: string): Promise<StoredUser | null>;
  findById(id: string): Promise<StoredUser | null>;
  create(params: CreateUserParams): Promise<StoredUser>;
}

export function toPublicUser(user: StoredUser): PublicUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    createdAt: user.createdAt,
  };
}

export class PgUserRepository implements UserRepository {
  constructor(private readonly db: AppDb) {}

  async findByEmail(email: string): Promise<StoredUser | null> {
    const normalized = email.trim().toLowerCase();
    const [row] = await this.db.select().from(users).where(eq(users.email, normalized)).limit(1);
    if (!row) return null;
    return {
      id: row.id,
      email: row.email,
      name: row.name,
      role: row.role,
      passwordHash: row.passwordHash,
      createdAt: row.createdAt.toISOString(),
    };
  }

  async findById(id: string): Promise<StoredUser | null> {
    const [row] = await this.db.select().from(users).where(eq(users.id, id)).limit(1);
    if (!row) return null;
    return {
      id: row.id,
      email: row.email,
      name: row.name,
      role: row.role,
      passwordHash: row.passwordHash,
      createdAt: row.createdAt.toISOString(),
    };
  }

  async create(params: CreateUserParams): Promise<StoredUser> {
    const normalized = params.email.trim().toLowerCase();
    try {
      const [row] = await this.db
        .insert(users)
        .values({
          email: normalized,
          name: params.name.trim(),
          passwordHash: params.passwordHash,
          role: params.role,
        })
        .returning();

      if (!row) {
        throw new Error('Failed to create user record');
      }

      return {
        id: row.id,
        email: row.email,
        name: row.name,
        role: row.role,
        passwordHash: row.passwordHash,
        createdAt: row.createdAt.toISOString(),
      };
    } catch (err: unknown) {
      const pgCode =
        (err as { code?: string; cause?: { code?: string } })?.code ??
        (err as { cause?: { code?: string } })?.cause?.code;
      if (pgCode === '23505') {
        throw new DuplicateEmailError();
      }
      throw err;
    }
  }
}

export class InMemoryUserRepository implements UserRepository {
  private readonly byId = new Map<string, StoredUser>();
  private readonly byEmail = new Map<string, string>();

  async findByEmail(email: string): Promise<StoredUser | null> {
    const id = this.byEmail.get(email.trim().toLowerCase());
    if (!id) return null;
    return this.byId.get(id) ?? null;
  }

  async findById(id: string): Promise<StoredUser | null> {
    return this.byId.get(id) ?? null;
  }

  async create(params: CreateUserParams): Promise<StoredUser> {
    const normalized = params.email.trim().toLowerCase();
    if (this.byEmail.has(normalized)) {
      throw new DuplicateEmailError();
    }
    const stored: StoredUser = {
      id: randomUUID(),
      email: normalized,
      name: params.name.trim(),
      role: params.role,
      passwordHash: params.passwordHash,
      createdAt: new Date().toISOString(),
    };
    this.byId.set(stored.id, stored);
    this.byEmail.set(normalized, stored.id);
    return stored;
  }
}
