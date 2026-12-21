import '../config/loadEnv.js';
import { loadConfig } from '../config/env.js';
import { createDb } from './client.js';
import { matches } from './schema.js';
import { PgUserRepository } from '../repositories/userRepository.js';
import { AuthService } from '../services/authService.js';

async function seed() {
  const config = loadConfig();
  if (!config.DATABASE_URL) {
    throw new Error('DATABASE_URL is required to run seed.');
  }

  const { db, pool } = createDb(config.DATABASE_URL);
  try {
    const userRepo = new PgUserRepository(db);
    const authService = new AuthService(userRepo);

    const createdAdmin = await authService.ensureSeededAdmin({
      email: config.ADMIN_EMAIL,
      password: config.ADMIN_PASSWORD,
      name: config.ADMIN_NAME,
    });
    console.log(
      createdAdmin
        ? `[db:seed] Seeded admin account: ${config.ADMIN_EMAIL}`
        : '[db:seed] Admin account already present or env not set.',
    );

    const seedMatches = [
      {
        id: 'demo',
        title: 'IND vs AUS · Live Simulation',
        teamA: 'IND',
        teamB: 'AUS',
        oversPerInnings: 5,
        status: 'live' as const,
        matchCycle: 1,
        currentSeq: 0,
        currentInnings: 1,
        isSimulated: true,
      },
      {
        id: 'eng-sa-sim',
        title: 'ENG vs SA · Admin Sandbox',
        teamA: 'ENG',
        teamB: 'SA',
        oversPerInnings: 5,
        status: 'upcoming' as const,
        matchCycle: 1,
        currentSeq: 0,
        currentInnings: 1,
        isSimulated: true,
      },
      {
        id: 'pak-nz-classic',
        title: 'PAK vs NZ · Classic Showcase',
        teamA: 'PAK',
        teamB: 'NZ',
        oversPerInnings: 5,
        status: 'completed' as const,
        matchCycle: 1,
        currentSeq: 0,
        currentInnings: 2,
        resultText: 'NZ won by 6 runs (simulated showcase)',
        isSimulated: true,
      },
    ];

    for (const m of seedMatches) {
      await db.insert(matches).values(m).onConflictDoNothing({ target: matches.id });
    }
    console.log('[db:seed] Seeded 3 matches (demo, eng-sa-sim, pak-nz-classic).');
  } finally {
    await pool.end();
  }
}

seed().catch((err) => {
  console.error('[db:seed] Failed:', err);
  process.exit(1);
});
