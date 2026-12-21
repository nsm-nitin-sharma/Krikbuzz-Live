import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { AppDb } from '../db/client.js';
import { pushSubscriptions } from '../db/schema.js';

export interface PushSubscriptionRecord {
  id: string;
  userId: string;
  matchId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface SavePushSubscriptionParams {
  userId: string;
  matchId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PushRepository {
  save(params: SavePushSubscriptionParams): Promise<PushSubscriptionRecord>;
  listByMatch(matchId: string): Promise<PushSubscriptionRecord[]>;
  removeByEndpoint(endpoint: string): Promise<void>;
}

export class PgPushRepository implements PushRepository {
  constructor(private readonly db: AppDb) {}

  async save(params: SavePushSubscriptionParams): Promise<PushSubscriptionRecord> {
    const [row] = await this.db
      .insert(pushSubscriptions)
      .values(params)
      .onConflictDoUpdate({
        target: pushSubscriptions.endpoint,
        set: {
          userId: params.userId,
          matchId: params.matchId,
          p256dh: params.p256dh,
          auth: params.auth,
        },
      })
      .returning();
    if (!row) throw new Error('Failed to save push subscription');
    return {
      id: row.id,
      userId: row.userId,
      matchId: row.matchId,
      endpoint: row.endpoint,
      p256dh: row.p256dh,
      auth: row.auth,
    };
  }

  async listByMatch(matchId: string): Promise<PushSubscriptionRecord[]> {
    const rows = await this.db
      .select()
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.matchId, matchId));
    return rows.map((r) => ({
      id: r.id,
      userId: r.userId,
      matchId: r.matchId,
      endpoint: r.endpoint,
      p256dh: r.p256dh,
      auth: r.auth,
    }));
  }

  async removeByEndpoint(endpoint: string): Promise<void> {
    await this.db.delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, endpoint));
  }
}

export class InMemoryPushRepository implements PushRepository {
  private readonly byEndpoint = new Map<string, PushSubscriptionRecord>();

  async save(params: SavePushSubscriptionParams): Promise<PushSubscriptionRecord> {
    const existing = this.byEndpoint.get(params.endpoint);
    const rec: PushSubscriptionRecord = {
      id: existing?.id ?? randomUUID(),
      ...params,
    };
    this.byEndpoint.set(params.endpoint, rec);
    return { ...rec };
  }

  async listByMatch(matchId: string): Promise<PushSubscriptionRecord[]> {
    return Array.from(this.byEndpoint.values())
      .filter((r) => r.matchId === matchId)
      .map((r) => ({ ...r }));
  }

  async removeByEndpoint(endpoint: string): Promise<void> {
    this.byEndpoint.delete(endpoint);
  }
}
