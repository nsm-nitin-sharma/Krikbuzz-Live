import { randomUUID } from 'node:crypto';
import { desc, eq } from 'drizzle-orm';
import type { ChatMessage } from '@krikbuzz/shared';
import type { AppDb } from '../db/client.js';
import { chatMessages } from '../db/schema.js';

export interface SaveChatParams {
  matchId: string;
  userId: string;
  userName: string;
  text: string;
}

export interface ChatRepository {
  save(params: SaveChatParams): Promise<ChatMessage>;
  listRecent(matchId: string, limit?: number): Promise<ChatMessage[]>;
}

export class PgChatRepository implements ChatRepository {
  constructor(private readonly db: AppDb) {}

  async save(params: SaveChatParams): Promise<ChatMessage> {
    const [row] = await this.db
      .insert(chatMessages)
      .values({
        matchId: params.matchId,
        userId: params.userId,
        userName: params.userName,
        text: params.text,
      })
      .returning();
    if (!row) throw new Error('Failed to save chat message');
    return {
      id: row.id,
      matchId: row.matchId,
      userId: row.userId,
      userName: row.userName,
      text: row.text,
      createdAt: row.createdAt.toISOString(),
    };
  }

  async listRecent(matchId: string, limit = 50): Promise<ChatMessage[]> {
    const rows = await this.db
      .select()
      .from(chatMessages)
      .where(eq(chatMessages.matchId, matchId))
      .orderBy(desc(chatMessages.createdAt))
      .limit(limit);

    // Return oldest -> newest for natural chat scroll order
    return rows.reverse().map((row) => ({
      id: row.id,
      matchId: row.matchId,
      userId: row.userId,
      userName: row.userName,
      text: row.text,
      createdAt: row.createdAt.toISOString(),
    }));
  }
}

export class InMemoryChatRepository implements ChatRepository {
  private readonly byMatch = new Map<string, ChatMessage[]>();

  async save(params: SaveChatParams): Promise<ChatMessage> {
    const msg: ChatMessage = {
      id: randomUUID(),
      ...params,
      createdAt: new Date().toISOString(),
    };
    const list = this.byMatch.get(params.matchId) ?? [];
    list.push(msg);
    if (list.length > 500) list.shift();
    this.byMatch.set(params.matchId, list);
    return { ...msg };
  }

  async listRecent(matchId: string, limit = 50): Promise<ChatMessage[]> {
    const list = this.byMatch.get(matchId) ?? [];
    return list.slice(-limit).map((m) => ({ ...m }));
  }
}
