import { and, asc, eq, gt, lt, sql } from 'drizzle-orm';
import type { BallEvent, ExtraType, MatchStatus, WicketType } from '@krikbuzz/shared';
import type { AppDb } from '../db/client.js';
import { balls, matches } from '../db/schema.js';

export interface MatchRecord {
  id: string;
  title: string;
  teamA: string;
  teamB: string;
  oversPerInnings: number;
  status: MatchStatus;
  matchCycle: number;
  currentSeq: number;
  currentInnings: 1 | 2;
  target: number | null;
  isSimulated: boolean;
  resultText: string | null;
  updatedAt: string;
}

export interface AppendBallDraft {
  matchCycle: number;
  innings: 1 | 2;
  over: number;
  ballInOver: number;
  isLegal: boolean;
  runsBatter: number;
  runsExtras: number;
  totalRuns: number;
  extraType: ExtraType;
  isWicket: boolean;
  wicketType: WicketType;
  striker: string;
  nonStriker: string;
  bowler: string;
  commentary: string | null;
  commentarySource: 'deterministic' | 'groq' | 'gemini';
}

export interface MatchPatch {
  status?: MatchStatus;
  matchCycle?: number;
  currentInnings?: 1 | 2;
  target?: number | null;
  resultText?: string | null;
}

export interface MatchRepository {
  listMatches(): Promise<MatchRecord[]>;
  getMatch(id: string): Promise<MatchRecord | null>;
  upsertMatch(match: MatchRecord): Promise<MatchRecord>;
  updateMatchState(id: string, patch: MatchPatch): Promise<MatchRecord | null>;
  getBallsSince(matchId: string, sinceSeq: number, limit?: number): Promise<BallEvent[]>;
  getCycleBalls(matchId: string, matchCycle: number): Promise<BallEvent[]>;
  appendBallAtomic(matchId: string, draft: AppendBallDraft): Promise<BallEvent>;
  updateBallCommentary(
    matchId: string,
    seq: number,
    commentary: string,
    source: 'deterministic' | 'groq' | 'gemini',
  ): Promise<void>;
  pruneOldCycles(matchId: string, keepCycles: number): Promise<number>;
}

function mapMatchRow(row: typeof matches.$inferSelect): MatchRecord {
  return {
    id: row.id,
    title: row.title,
    teamA: row.teamA,
    teamB: row.teamB,
    oversPerInnings: row.oversPerInnings,
    status: row.status,
    matchCycle: row.matchCycle,
    currentSeq: row.currentSeq,
    currentInnings: row.currentInnings === 2 ? 2 : 1,
    target: row.target ?? null,
    isSimulated: row.isSimulated,
    resultText: row.resultText ?? null,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapBallRow(row: typeof balls.$inferSelect): BallEvent {
  return {
    matchId: row.matchId,
    matchCycle: row.matchCycle,
    seq: row.seq,
    innings: row.innings === 2 ? 2 : 1,
    over: row.over,
    ballInOver: row.ballInOver,
    isLegal: row.isLegal,
    runsBatter: row.runsBatter,
    runsExtras: row.runsExtras,
    totalRuns: row.totalRuns,
    extraType: row.extraType,
    isWicket: row.isWicket,
    wicketType: row.wicketType,
    striker: row.striker,
    nonStriker: row.nonStriker,
    bowler: row.bowler,
    commentary: row.commentary ?? null,
    commentarySource: row.commentarySource,
    createdAt: row.createdAt.toISOString(),
  };
}

export class PgMatchRepository implements MatchRepository {
  constructor(private readonly db: AppDb) {}

  async listMatches(): Promise<MatchRecord[]> {
    const rows = await this.db.select().from(matches).orderBy(asc(matches.id));
    return rows.map(mapMatchRow);
  }

  async getMatch(id: string): Promise<MatchRecord | null> {
    const [row] = await this.db.select().from(matches).where(eq(matches.id, id)).limit(1);
    return row ? mapMatchRow(row) : null;
  }

  async upsertMatch(match: MatchRecord): Promise<MatchRecord> {
    await this.db
      .insert(matches)
      .values({
        id: match.id,
        title: match.title,
        teamA: match.teamA,
        teamB: match.teamB,
        oversPerInnings: match.oversPerInnings,
        status: match.status,
        matchCycle: match.matchCycle,
        currentSeq: match.currentSeq,
        currentInnings: match.currentInnings,
        target: match.target,
        isSimulated: match.isSimulated,
        resultText: match.resultText,
        updatedAt: new Date(match.updatedAt),
      })
      .onConflictDoNothing({ target: matches.id });

    const fetched = await this.getMatch(match.id);
    if (!fetched) throw new Error(`Failed to upsert match ${match.id}`);
    return fetched;
  }

  async updateMatchState(id: string, patch: MatchPatch): Promise<MatchRecord | null> {
    const [row] = await this.db
      .update(matches)
      .set({
        ...(patch.status !== undefined ? { status: patch.status } : {}),
        ...(patch.matchCycle !== undefined ? { matchCycle: patch.matchCycle } : {}),
        ...(patch.currentInnings !== undefined ? { currentInnings: patch.currentInnings } : {}),
        ...(patch.target !== undefined ? { target: patch.target } : {}),
        ...(patch.resultText !== undefined ? { resultText: patch.resultText } : {}),
        updatedAt: new Date(),
      })
      .where(eq(matches.id, id))
      .returning();
    return row ? mapMatchRow(row) : null;
  }

  async getBallsSince(matchId: string, sinceSeq: number, limit = 500): Promise<BallEvent[]> {
    const rows = await this.db
      .select()
      .from(balls)
      .where(and(eq(balls.matchId, matchId), gt(balls.seq, sinceSeq)))
      .orderBy(asc(balls.seq))
      .limit(limit);
    return rows.map(mapBallRow);
  }

  async getCycleBalls(matchId: string, matchCycle: number): Promise<BallEvent[]> {
    const rows = await this.db
      .select()
      .from(balls)
      .where(and(eq(balls.matchId, matchId), eq(balls.matchCycle, matchCycle)))
      .orderBy(asc(balls.seq));
    return rows.map(mapBallRow);
  }

  async appendBallAtomic(matchId: string, draft: AppendBallDraft): Promise<BallEvent> {
    return this.db.transaction(async (tx) => {
      // Atomic increment inside transaction guarantees strictly monotonic seq per match
      const [updatedMatch] = await tx
        .update(matches)
        .set({
          currentSeq: sql`${matches.currentSeq} + 1`,
          currentInnings: draft.innings,
          matchCycle: draft.matchCycle,
          status: 'live',
          updatedAt: new Date(),
        })
        .where(eq(matches.id, matchId))
        .returning({ seq: matches.currentSeq });

      if (!updatedMatch) {
        throw new Error(`Match not found: ${matchId}`);
      }

      const [inserted] = await tx
        .insert(balls)
        .values({
          matchId,
          matchCycle: draft.matchCycle,
          seq: updatedMatch.seq,
          innings: draft.innings,
          over: draft.over,
          ballInOver: draft.ballInOver,
          isLegal: draft.isLegal,
          runsBatter: draft.runsBatter,
          runsExtras: draft.runsExtras,
          totalRuns: draft.totalRuns,
          extraType: draft.extraType,
          isWicket: draft.isWicket,
          wicketType: draft.wicketType,
          striker: draft.striker,
          nonStriker: draft.nonStriker,
          bowler: draft.bowler,
          commentary: draft.commentary,
          commentarySource: draft.commentarySource,
        })
        .returning();

      if (!inserted) throw new Error(`Failed to insert ball seq ${updatedMatch.seq}`);
      return mapBallRow(inserted);
    });
  }

  async updateBallCommentary(
    matchId: string,
    seq: number,
    commentary: string,
    source: 'deterministic' | 'groq' | 'gemini',
  ): Promise<void> {
    await this.db
      .update(balls)
      .set({ commentary, commentarySource: source })
      .where(and(eq(balls.matchId, matchId), eq(balls.seq, seq)));
  }

  async pruneOldCycles(matchId: string, keepCycles: number): Promise<number> {
    const match = await this.getMatch(matchId);
    if (!match) return 0;
    const minCycleToKeep = match.matchCycle - keepCycles + 1;
    if (minCycleToKeep <= 1) return 0;

    const deleted = await this.db
      .delete(balls)
      .where(and(eq(balls.matchId, matchId), lt(balls.matchCycle, minCycleToKeep)))
      .returning({ id: balls.id });
    return deleted.length;
  }
}

export class InMemoryMatchRepository implements MatchRepository {
  private readonly matchMap = new Map<string, MatchRecord>();
  private readonly ballsMap = new Map<string, BallEvent[]>();

  async listMatches(): Promise<MatchRecord[]> {
    return Array.from(this.matchMap.values()).sort((a, b) => a.id.localeCompare(b.id));
  }

  async getMatch(id: string): Promise<MatchRecord | null> {
    const m = this.matchMap.get(id);
    return m ? { ...m } : null;
  }

  async upsertMatch(match: MatchRecord): Promise<MatchRecord> {
    const existing = this.matchMap.get(match.id);
    if (existing) return { ...existing };
    const copy = { ...match };
    this.matchMap.set(match.id, copy);
    if (!this.ballsMap.has(match.id)) {
      this.ballsMap.set(match.id, []);
    }
    return { ...copy };
  }

  async updateMatchState(id: string, patch: MatchPatch): Promise<MatchRecord | null> {
    const m = this.matchMap.get(id);
    if (!m) return null;
    const updated: MatchRecord = {
      ...m,
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      ...(patch.matchCycle !== undefined ? { matchCycle: patch.matchCycle } : {}),
      ...(patch.currentInnings !== undefined ? { currentInnings: patch.currentInnings } : {}),
      ...(patch.target !== undefined ? { target: patch.target } : {}),
      ...(patch.resultText !== undefined ? { resultText: patch.resultText } : {}),
      updatedAt: new Date().toISOString(),
    };
    this.matchMap.set(id, updated);
    return { ...updated };
  }

  async getBallsSince(matchId: string, sinceSeq: number, limit = 500): Promise<BallEvent[]> {
    const list = this.ballsMap.get(matchId) ?? [];
    return list.filter((b) => b.seq > sinceSeq).slice(0, limit);
  }

  async getCycleBalls(matchId: string, matchCycle: number): Promise<BallEvent[]> {
    const list = this.ballsMap.get(matchId) ?? [];
    return list.filter((b) => b.matchCycle === matchCycle);
  }

  async appendBallAtomic(matchId: string, draft: AppendBallDraft): Promise<BallEvent> {
    const m = this.matchMap.get(matchId);
    if (!m) throw new Error(`Match not found: ${matchId}`);
    const nextSeq = m.currentSeq + 1;
    m.currentSeq = nextSeq;
    m.currentInnings = draft.innings;
    m.matchCycle = draft.matchCycle;
    m.status = 'live';
    m.updatedAt = new Date().toISOString();

    const event: BallEvent = {
      matchId,
      seq: nextSeq,
      ...draft,
      createdAt: m.updatedAt,
    };
    const list = this.ballsMap.get(matchId) ?? [];
    list.push(event);
    this.ballsMap.set(matchId, list);
    return event;
  }

  async updateBallCommentary(
    matchId: string,
    seq: number,
    commentary: string,
    source: 'deterministic' | 'groq' | 'gemini',
  ): Promise<void> {
    const list = this.ballsMap.get(matchId);
    if (!list) return;
    const ball = list.find((b) => b.seq === seq);
    if (ball) {
      ball.commentary = commentary;
      ball.commentarySource = source;
    }
  }

  async pruneOldCycles(matchId: string, keepCycles: number): Promise<number> {
    const m = this.matchMap.get(matchId);
    const list = this.ballsMap.get(matchId);
    if (!m || !list) return 0;
    const minCycle = m.matchCycle - keepCycles + 1;
    if (minCycle <= 1) return 0;
    const kept = list.filter((b) => b.matchCycle >= minCycle);
    const removed = list.length - kept.length;
    this.ballsMap.set(matchId, kept);
    return removed;
  }
}
