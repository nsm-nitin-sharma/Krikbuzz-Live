import { randomUUID } from 'node:crypto';
import { and, desc, eq } from 'drizzle-orm';
import type { AppDb } from '../db/client.js';
import { inningsSummaries } from '../db/schema.js';

export interface InningsSummaryRecord {
  id: string;
  matchId: string;
  matchCycle: number;
  innings: 1 | 2;
  highlights: string[];
  summaryText: string;
  source: 'deterministic' | 'groq' | 'gemini';
  createdAt: string;
}

export interface SaveSummaryParams {
  matchId: string;
  matchCycle: number;
  innings: 1 | 2;
  highlights: string[];
  summaryText: string;
  source: 'deterministic' | 'groq' | 'gemini';
}

export interface SummaryRepository {
  save(params: SaveSummaryParams): Promise<InningsSummaryRecord>;
  listForMatch(matchId: string, matchCycle?: number): Promise<InningsSummaryRecord[]>;
}

export class PgSummaryRepository implements SummaryRepository {
  constructor(private readonly db: AppDb) {}

  async save(params: SaveSummaryParams): Promise<InningsSummaryRecord> {
    const [row] = await this.db
      .insert(inningsSummaries)
      .values({
        matchId: params.matchId,
        matchCycle: params.matchCycle,
        innings: params.innings,
        highlights: params.highlights,
        summaryText: params.summaryText,
        source: params.source,
      })
      .onConflictDoUpdate({
        target: [inningsSummaries.matchId, inningsSummaries.matchCycle, inningsSummaries.innings],
        set: {
          highlights: params.highlights,
          summaryText: params.summaryText,
          source: params.source,
        },
      })
      .returning();

    if (!row) throw new Error('Failed to persist innings summary');
    return {
      id: row.id,
      matchId: row.matchId,
      matchCycle: row.matchCycle,
      innings: row.innings === 2 ? 2 : 1,
      highlights: row.highlights,
      summaryText: row.summaryText,
      source: row.source,
      createdAt: row.createdAt.toISOString(),
    };
  }

  async listForMatch(matchId: string, matchCycle?: number): Promise<InningsSummaryRecord[]> {
    const whereClause =
      matchCycle !== undefined
        ? and(eq(inningsSummaries.matchId, matchId), eq(inningsSummaries.matchCycle, matchCycle))
        : eq(inningsSummaries.matchId, matchId);

    const rows = await this.db
      .select()
      .from(inningsSummaries)
      .where(whereClause)
      .orderBy(desc(inningsSummaries.createdAt))
      .limit(10);

    return rows.map((row) => ({
      id: row.id,
      matchId: row.matchId,
      matchCycle: row.matchCycle,
      innings: row.innings === 2 ? 2 : 1,
      highlights: row.highlights,
      summaryText: row.summaryText,
      source: row.source,
      createdAt: row.createdAt.toISOString(),
    }));
  }
}

export class InMemorySummaryRepository implements SummaryRepository {
  private readonly records: InningsSummaryRecord[] = [];

  async save(params: SaveSummaryParams): Promise<InningsSummaryRecord> {
    const existing = this.records.find(
      (r) =>
        r.matchId === params.matchId &&
        r.matchCycle === params.matchCycle &&
        r.innings === params.innings,
    );
    if (existing) {
      existing.highlights = [...params.highlights];
      existing.summaryText = params.summaryText;
      existing.source = params.source;
      return { ...existing };
    }
    const created: InningsSummaryRecord = {
      id: randomUUID(),
      ...params,
      highlights: [...params.highlights],
      createdAt: new Date().toISOString(),
    };
    this.records.push(created);
    return { ...created };
  }

  async listForMatch(matchId: string, matchCycle?: number): Promise<InningsSummaryRecord[]> {
    return this.records
      .filter((r) => r.matchId === matchId && (matchCycle === undefined || r.matchCycle === matchCycle))
      .slice(-10)
      .reverse()
      .map((r) => ({ ...r, highlights: [...r.highlights] }));
  }
}
