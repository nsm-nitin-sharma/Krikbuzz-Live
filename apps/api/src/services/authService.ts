import type { LoginInput, PublicUser, SignupInput } from '@krikbuzz/shared';
import type { UserRepository } from '../repositories/userRepository.js';
import { DuplicateEmailError, toPublicUser } from '../repositories/userRepository.js';
import { getDummyPasswordHash, hashPassword, verifyPassword } from './password.js';

export class InvalidCredentialsError extends Error {
  constructor() {
    super('Invalid email or password');
    this.name = 'InvalidCredentialsError';
  }
}

export class AuthService {
  constructor(private readonly users: UserRepository) {}

  async signup(input: SignupInput): Promise<PublicUser> {
    const existing = await this.users.findByEmail(input.email);
    if (existing) {
      throw new DuplicateEmailError();
    }

    const passwordHash = await hashPassword(input.password);
    // Security invariant: public signup ALWAYS assigns 'fan' role server-side.
    const created = await this.users.create({
      email: input.email,
      name: input.name,
      passwordHash,
      role: 'fan',
    });

    return toPublicUser(created);
  }

  async login(input: LoginInput): Promise<PublicUser> {
    const user = await this.users.findByEmail(input.email);
    if (!user) {
      // Mitigate email enumeration via timing side-channel
      const dummy = await getDummyPasswordHash();
      await verifyPassword(input.password, dummy);
      throw new InvalidCredentialsError();
    }

    const valid = await verifyPassword(input.password, user.passwordHash);
    if (!valid) {
      throw new InvalidCredentialsError();
    }

    return toPublicUser(user);
  }

  async getById(id: string): Promise<PublicUser | null> {
    const user = await this.users.findById(id);
    return user ? toPublicUser(user) : null;
  }

  async ensureSeededAdmin(params: {
    email?: string;
    password?: string;
    name: string;
  }): Promise<boolean> {
    if (!params.email || !params.password) return false;

    const existing = await this.users.findByEmail(params.email);
    if (existing) return false;

    const passwordHash = await hashPassword(params.password);
    await this.users.create({
      email: params.email,
      name: params.name,
      passwordHash,
      role: 'admin',
    });
    return true;
  }
}
