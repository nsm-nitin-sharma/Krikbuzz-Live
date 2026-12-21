import { randomUUID } from 'node:crypto';
import { and, desc, eq, sql } from 'drizzle-orm';
import {
  scorePrediction,
  type LeaderboardEntry,
  type PredictionBucket,
} from '@krikbuzz/shared';
import type { AppDb } from '../db/client.js';
import { predictions, users } from '../db/schema.js';

export interface PredictionRecord {
  id: string;
  matchId: string;
  userId: string;
  matchCycle: number;
  innings: 1 | 2;
  over: number;
  bucket: PredictionBucket;
  status: 'pending' | 'scored';
  actualRuns: number | null;
  pointsAwarded: number | null;
  createdAt: string;
}

export class DuplicatePredictionError extends Error {
  constructor() {
    super('You have already locked a prediction for this over');
    this.name = 'DuplicatePredictionError';
  }
}

export interface CreatePredictionParams {
  matchId: string;
  userId: string;
  matchCycle: number;
  innings: 1 | 2;
  over: number;
  bucket: PredictionBucket;
}

export interface PredictionRepository {
  create(params: CreatePredictionParams): Promise<PredictionRecord>;
  listForUser(matchId: string, userId: string, matchCycle: number): Promise<PredictionRecord[]>;
  scoreOver(
    matchId: string,
    matchCycle: number,
    innings: 1 | 2,
    over: number,
    totalRuns: number,
  ): Promise<number>;
  getLeaderboard(matchId: string): Promise<LeaderboardEntry[]>;
}

function mapPredictionRow(row: typeof predictions.$inferSelect): PredictionRecord {
  return {
    id: row.id,
    matchId: row.matchId,
    userId: row.userId,
    matchCycle: row.matchCycle,
    innings: row.innings === 2 ? 2 : 1,
    over: row.over,
    bucket: row.bucket,
    status: row.status,
    actualRuns: row.actualRuns ?? null,
    pointsAwarded: row.pointsAwarded ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

export class PgPredictionRepository implements PredictionRepository {
  constructor(private readonly db: AppDb) {}

  async create(params: CreatePredictionParams): Promise<PredictionRecord> {
    try {
      const [row] = await this.db
        .insert(predictions)
        .values({
          matchId: params.matchId,
          userId: params.userId,
          matchCycle: params.matchCycle,
          innings: params.innings,
          over: params.over,
          bucket: params.bucket,
          status: 'pending',
        })
        .returning();
      if (!row) throw new Error('Failed to insert prediction');
      return mapPredictionRow(row);
    } catch (err: unknown) {
      const pgCode =
        (err as { code?: string; cause?: { code?: string } })?.code ??
        (err as { cause?: { code?: string } })?.cause?.code;
      if (pgCode === '23505') {
        throw new DuplicatePredictionError();
      }
      throw err;
    }
  }

  async listForUser(
    matchId: string,
    userId: string,
    matchCycle: number,
  ): Promise<PredictionRecord[]> {
    const rows = await this.db
      .select()
      .from(predictions)
      .where(
        and(
          eq(predictions.matchId, matchId),
          eq(predictions.userId, userId),
          eq(predictions.matchCycle, matchCycle),
        ),
      )
      .orderBy(desc(predictions.createdAt));
    return rows.map(mapPredictionRow);
  }

  async scoreOver(
    matchId: string,
    matchCycle: number,
    innings: 1 | 2,
    over: number,
    totalRuns: number,
  ): Promise<number> {
    const pending = await this.db
      .select()
      .from(predictions)
      .where(
        and(
          eq(predictions.matchId, matchId),
          eq(predictions.matchCycle, matchCycle),
          eq(predictions.innings, innings),
          eq(predictions.over, over),
          eq(predictions.status, 'pending'),
        ),
      );

    if (pending.length === 0) return 0;

    await this.db.transaction(async (tx) => {
      for (const p of pending) {
        const { points } = scorePrediction(p.bucket, totalRuns);
        await tx
          .update(predictions)
          .set({
            status: 'scored',
            actualRuns: totalRuns,
            pointsAwarded: points,
          })
          .where(eq(predictions.id, p.id));
      }
    });

    return pending.length;
  }

  async getLeaderboard(matchId: string): Promise<LeaderboardEntry[]> {
    const rows = await this.db
      .select({
        userId: predictions.userId,
        name: users.name,
        points: sql<number>`coalesce(sum(${predictions.pointsAwarded}), 0)::int`,
        exactHits: sql<number>`count(*) filter (where ${predictions.pointsAwarded} = 10)::int`,
        adjacentHits: sql<number>`count(*) filter (where ${predictions.pointsAwarded} = 3)::int`,
        totalPredictions: sql<number>`count(*)::int`,
      })
      .from(predictions)
      .innerJoin(users, eq(predictions.userId, users.id))
      .where(and(eq(predictions.matchId, matchId), eq(predictions.status, 'scored')))
      .groupBy(predictions.userId, users.name);

    const sorted = rows.sort(
      (a, b) =>
        b.points - a.points ||
        b.exactHits - a.exactHits ||
        a.totalPredictions - b.totalPredictions ||
        a.name.localeCompare(b.name),
    );

    return sorted.map((entry, idx) => ({
      rank: idx + 1,
      ...entry,
    }));
  }
}

export class InMemoryPredictionRepository implements PredictionRepository {
  private readonly records: PredictionRecord[] = [];
  private readonly userNameLookup: (userId: string) => Promise<string>;

  constructor(userNameLookup: (userId: string) => Promise<string>) {
    this.userNameLookup = userNameLookup;
  }

  async create(params: CreatePredictionParams): Promise<PredictionRecord> {
    const exists = this.records.some(
      (r) =>
        r.matchId === params.matchId &&
        r.userId === params.userId &&
        r.matchCycle === params.matchCycle &&
        r.innings === params.innings &&
        r.over === params.over,
    );
    if (exists) throw new DuplicatePredictionError();

    const record: PredictionRecord = {
      id: randomUUID(),
      ...params,
      status: 'pending',
      actualRuns: null,
      pointsAwarded: null,
      createdAt: new Date().toISOString(),
    };
    this.records.push(record);
    return { ...record };
  }

  async listForUser(
    matchId: string,
    userId: string,
    matchCycle: number,
  ): Promise<PredictionRecord[]> {
    return this.records
      .filter((r) => r.matchId === matchId && r.userId === userId && r.matchCycle === matchCycle)
      .map((r) => ({ ...r }));
  }

  async scoreOver(
    matchId: string,
    matchCycle: number,
    innings: 1 | 2,
    over: number,
    totalRuns: number,
  ): Promise<number> {
    let count = 0;
    for (const r of this.records) {
      if (
        r.matchId === matchId &&
        r.matchCycle === matchCycle &&
        r.innings === innings &&
        r.over === over &&
        r.status === 'pending'
      ) {
        const { points } = scorePrediction(r.bucket, totalRuns);
        r.status = 'scored';
        r.actualRuns = totalRuns;
        r.pointsAwarded = points;
        count += 1;
      }
    }
    return count;
  }

  async getLeaderboard(matchId: string): Promise<LeaderboardEntry[]> {
    const agg = new Map<
      string,
      { points: number; exactHits: number; adjacentHits: number; totalPredictions: number }
    >();

    for (const r of this.records) {
      if (r.matchId !== matchId || r.status !== 'scored') continue;
      const cur = agg.get(r.userId) ?? {
        points: 0,
        exactHits: 0,
        adjacentHits: 0,
        totalPredictions: 0,
      };
      cur.points += r.pointsAwarded ?? 0;
      if (r.pointsAwarded === 10) cur.exactHits += 1;
      if (r.pointsAwarded === 3) cur.adjacentHits += 1;
      cur.totalPredictions += 1;
      agg.set(r.userId, cur);
    }

    const entries: Array<Omit<LeaderboardEntry, 'rank'>> = [];
    for (const [userId, stats] of agg.entries()) {
      entries.push({
        userId,
        name: await this.userNameLookup(userId),
        ...stats,
      });
    }

    entries.sort(
      (a, b) =>
        b.points - a.points ||
        b.exactHits - a.exactHits ||
        a.totalPredictions - b.totalPredictions ||
        a.name.localeCompare(b.name),
    );

    return entries.map((e, i) => ({ rank: i + 1, ...e }));
  }
}
