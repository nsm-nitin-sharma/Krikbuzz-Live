import { EventEmitter } from 'node:events';
import { Redis } from 'ioredis';
import type {
  BallEvent,
  ChatMessage,
  InningsScorecard,
  LeaderboardEntry,
  MatchSummary,
} from '@krikbuzz/shared';

export type HubEvent =
  | {
      type: 'ball';
      matchId: string;
      seq: number;
      ball: BallEvent;
      scoreboard: InningsScorecard;
      match: MatchSummary;
      sentAt: number;
    }
  | {
      type: 'commentary';
      matchId: string;
      seq: number;
      commentary: string;
      source: 'deterministic' | 'groq' | 'gemini';
    }
  | {
      type: 'chat';
      matchId: string;
      message: ChatMessage;
    }
  | {
      type: 'leaderboard';
      matchId: string;
      leaderboard: LeaderboardEntry[];
    }
  | {
      type: 'innings_summary';
      matchId: string;
      matchCycle: number;
      innings: 1 | 2;
      highlights: string[];
      summaryText: string;
      source: 'deterministic' | 'groq' | 'gemini';
    }
  | {
      type: 'match_state';
      matchId: string;
      match: MatchSummary;
    };

export type HubEventHandler = (event: HubEvent) => void;

export interface EventBus {
  readonly mode: 'redis' | 'memory';
  publish(event: HubEvent): Promise<void>;
  subscribe(handler: HubEventHandler): void;
  close(): Promise<void>;
}

const CHANNEL = 'krikbuzz:events';

export class InMemoryEventBus implements EventBus {
  readonly mode = 'memory' as const;
  private readonly emitter = new EventEmitter();

  constructor() {
    this.emitter.setMaxListeners(50);
  }

  async publish(event: HubEvent): Promise<void> {
    this.emitter.emit('event', event);
  }

  subscribe(handler: HubEventHandler): void {
    this.emitter.on('event', handler);
  }

  async close(): Promise<void> {
    this.emitter.removeAllListeners();
  }
}

/**
 * Redis Pub/Sub adapter (G1: scales WebSocket hub horizontally across 2+ instances).
 * Uses exactly 2 multiplexed connections (1 pub + 1 sub) on Redis Cloud's free 30MB tier.
 * Automatically falls back to in-process dispatch if Redis is temporarily unreachable
 * so live fan-out never drops locally.
 */
export class RedisEventBus implements EventBus {
  readonly mode = 'redis' as const;
  private readonly pub: Redis;
  private readonly sub: Redis;
  private readonly handlers = new Set<HubEventHandler>();
  private ready = false;

  private readonly onWarn?: (msg: string) => void;

  constructor(redisUrl: string, onWarn?: (msg: string) => void) {
    this.onWarn = onWarn;
    const opts = {
      lazyConnect: true,
      maxRetriesPerRequest: 2,
      retryStrategy: (times: number) => Math.min(times * 500, 5000),
    };

    this.pub = new Redis(redisUrl, opts);
    this.sub = new Redis(redisUrl, opts);

    this.pub.on('error', (err) => onWarn?.(`Redis pub error: ${err.message}`));
    this.sub.on('error', (err) => onWarn?.(`Redis sub error: ${err.message}`));
    this.sub.on('ready', () => {
      this.ready = true;
    });
    this.sub.on('close', () => {
      this.ready = false;
    });

    this.sub.on('message', (_channel, raw) => {
      try {
        const parsed = JSON.parse(raw) as HubEvent;
        for (const handler of this.handlers) {
          handler(parsed);
        }
      } catch (err) {
        onWarn?.(`Malformed Redis pub/sub payload: ${(err as Error).message}`);
      }
    });
  }

  async connect(): Promise<void> {
    await Promise.all([this.pub.connect(), this.sub.connect()]);
    await this.sub.subscribe(CHANNEL);
    this.ready = true;
  }

  async publish(event: HubEvent): Promise<void> {
    if (!this.ready) {
      // Resilience fallback: deliver locally while Redis reconnects
      for (const handler of this.handlers) {
        handler(event);
      }
      return;
    }
    try {
      await this.pub.publish(CHANNEL, JSON.stringify(event));
    } catch (err) {
      this.onWarn?.(`Redis publish failed (${(err as Error).message}); delivering locally.`);
      for (const handler of this.handlers) {
        handler(event);
      }
    }
  }

  subscribe(handler: HubEventHandler): void {
    this.handlers.add(handler);
  }

  async close(): Promise<void> {
    this.handlers.clear();
    await Promise.allSettled([this.pub.quit(), this.sub.quit()]);
  }
}

export async function createEventBus(
  redisUrl: string | undefined,
  onWarn?: (msg: string) => void,
): Promise<EventBus> {
  if (!redisUrl) {
    return new InMemoryEventBus();
  }

  const redisBus = new RedisEventBus(redisUrl, onWarn);
  try {
    await redisBus.connect();
    return redisBus;
  } catch (err) {
    onWarn?.(`Redis unavailable (${(err as Error).message}); falling back to in-memory bus.`);
    await redisBus.close();
    return new InMemoryEventBus();
  }
}
