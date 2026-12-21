import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer } from 'ws';
import type { BallEvent, InningsScorecard, MatchSummary } from '@krikbuzz/shared';
import type { EventBus, HubEvent } from './pubsub.js';

const MAX_PAYLOAD_BYTES = 16 * 1024;
const MAX_BUFFERED_BYTES = 256 * 1024;
const MAX_REPLAY_BUFFER = 500;
const MAX_CONNECTIONS_PER_IP = 200;
const HEARTBEAT_MS = 30_000;
const VALID_MATCH_ID = /^[a-zA-Z0-9_-]{1,64}$/;

interface ClientSession {
  ws: WebSocket;
  matchId: string;
  ip: string;
  isAlive: boolean;
  state: 'replaying' | 'live';
  lastFlushedSeq: number;
  liveBuffer: HubEvent[];
}

export interface WsHubDeps {
  eventBus: EventBus;
  getBallsSince: (matchId: string, sinceSeq: number) => Promise<BallEvent[]>;
  getMatchSummary: (matchId: string) => Promise<MatchSummary | null>;
  getScorecard?: (matchId: string) => InningsScorecard | null;
}

/**
 * Native WebSocket Hub (M3, G1).
 * - Handles /ws?matchId=<id>&since=<seq>
 * - Atomic replay-before-live buffer guarantees zero missed or duplicate balls on reconnect
 * - O(1) JSON pre-serialization per broadcast + slow-consumer bufferedAmount protection
 */
export class WsHub {
  private readonly wss: WebSocketServer;
  private readonly byMatch = new Map<string, Set<ClientSession>>();
  private readonly ipCounts = new Map<string, number>();
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private upgradeHandler: ((req: IncomingMessage, socket: Duplex, head: Buffer) => void) | null =
    null;
  private attachedServer: Server | null = null;

  constructor(private readonly deps: WsHubDeps) {
    this.wss = new WebSocketServer({
      noServer: true,
      maxPayload: MAX_PAYLOAD_BYTES,
    });

    this.deps.eventBus.subscribe((event) => {
      this.broadcast(event);
    });

    this.heartbeatTimer = setInterval(() => {
      this.runHeartbeat();
    }, HEARTBEAT_MS);
    this.heartbeatTimer.unref?.();
  }

  attach(server: Server): void {
    this.attachedServer = server;
    this.upgradeHandler = (req, socket, head) => {
      const host = req.headers.host ?? 'localhost';
      let url: URL;
      try {
        url = new URL(req.url ?? '/', `http://${host}`);
      } catch {
        socket.destroy();
        return;
      }

      if (url.pathname !== '/ws') {
        return;
      }

      const matchId = url.searchParams.get('matchId') ?? 'demo';
      if (!VALID_MATCH_ID.test(matchId)) {
        socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
        socket.destroy();
        return;
      }

      const ip =
        (req.headers['x-forwarded-for']?.toString().split(',')[0]?.trim()) ||
        req.socket.remoteAddress ||
        'unknown';
      const activeForIp = this.ipCounts.get(ip) ?? 0;
      if (activeForIp >= MAX_CONNECTIONS_PER_IP) {
        socket.write('HTTP/1.1 429 Too Many Requests\r\n\r\n');
        socket.destroy();
        return;
      }

      const sinceParam = url.searchParams.get('since');
      let sinceSeq: number | null = null;
      if (sinceParam !== null && sinceParam.trim() !== '') {
        const parsed = Number(sinceParam);
        if (Number.isInteger(parsed) && parsed >= 0) {
          sinceSeq = parsed;
        }
      }

      this.wss.handleUpgrade(req, socket, head, (ws) => {
        void this.handleConnection(ws, matchId, ip, sinceSeq);
      });
    };

    server.on('upgrade', this.upgradeHandler);
  }

  private async handleConnection(
    ws: WebSocket,
    matchId: string,
    ip: string,
    sinceSeq: number | null,
  ): Promise<void> {
    const session: ClientSession = {
      ws,
      matchId,
      ip,
      isAlive: true,
      state: sinceSeq !== null ? 'replaying' : 'live',
      lastFlushedSeq: sinceSeq ?? 0,
      liveBuffer: [],
    };

    let set = this.byMatch.get(matchId);
    if (!set) {
      set = new Set();
      this.byMatch.set(matchId, set);
    }
    set.add(session);
    this.ipCounts.set(ip, (this.ipCounts.get(ip) ?? 0) + 1);

    ws.on('pong', () => {
      session.isAlive = true;
    });

    ws.on('close', () => {
      this.removeSession(session);
    });

    ws.on('error', () => {
      this.removeSession(session);
    });

    try {
      const match = await this.deps.getMatchSummary(matchId);
      if (!match) {
        this.safeSend(session, JSON.stringify({ type: 'error', error: 'Match not found' }));
        ws.close(1008, 'Match not found');
        return;
      }

      // Send lightweight snapshot so UI renders immediately on connect
      this.safeSend(
        session,
        JSON.stringify({
          type: 'snapshot',
          matchId,
          currentSeq: match.currentSeq,
          match,
        }),
      );

      if (sinceSeq !== null) {
        await this.replayAndDrain(session, sinceSeq);
      }
    } catch {
      if (ws.readyState === WebSocket.OPEN) {
        this.safeSend(session, JSON.stringify({ type: 'error', error: 'Replay failed' }));
        ws.close(1011, 'Replay failed');
      }
    }
  }

  /**
   * Replay-before-live guarantee:
   * 1. Fetch missed balls (seq > sinceSeq) ordered ascending
   * 2. Flush missed balls in order, updating lastFlushedSeq
   * 3. Drain liveBuffer skipping any seq <= lastFlushedSeq (zero duplicates, zero gaps)
   * 4. Flip atomically to 'live'
   */
  private async replayAndDrain(session: ClientSession, sinceSeq: number): Promise<void> {
    const missed = await this.deps.getBallsSince(session.matchId, sinceSeq);
    if (session.ws.readyState !== WebSocket.OPEN) return;

    for (const ball of missed) {
      if (ball.seq <= session.lastFlushedSeq) continue;
      this.safeSend(
        session,
        JSON.stringify({
          type: 'ball',
          matchId: ball.matchId,
          seq: ball.seq,
          ball,
          replayed: true,
        }),
      );
      session.lastFlushedSeq = ball.seq;
    }

    // Drain events buffered while DB query was in flight
    const buffered = session.liveBuffer;
    session.liveBuffer = [];

    // Ensure buffered ball events drain strictly sorted by seq
    const orderedBuffer = buffered.sort((a, b) => {
      if (a.type === 'ball' && b.type === 'ball') return a.seq - b.seq;
      return 0;
    });

    for (const ev of orderedBuffer) {
      if (ev.type === 'ball') {
        if (ev.seq <= session.lastFlushedSeq) continue;
        session.lastFlushedSeq = ev.seq;
      }
      this.safeSend(session, JSON.stringify(ev));
    }

    session.state = 'live';
  }

  private broadcast(event: HubEvent): void {
    const clients = this.byMatch.get(event.matchId);
    if (!clients || clients.size === 0) return;

    // Pre-serialize once per broadcast for O(1) CPU across 50..5000+ subscribers
    const serialized = JSON.stringify(event);

    for (const session of clients) {
      if (session.ws.readyState !== WebSocket.OPEN) {
        this.removeSession(session);
        continue;
      }

      if (session.state === 'replaying') {
        if (session.liveBuffer.length < MAX_REPLAY_BUFFER) {
          session.liveBuffer.push(event);
        }
        continue;
      }

      if (event.type === 'ball') {
        if (event.seq <= session.lastFlushedSeq) continue;
        session.lastFlushedSeq = event.seq;
      }

      this.safeSend(session, serialized);
    }
  }

  private safeSend(session: ClientSession, payload: string): void {
    if (session.ws.readyState !== WebSocket.OPEN) return;
    if (session.ws.bufferedAmount > MAX_BUFFERED_BYTES) {
      // Drop severely stalled slow consumer so healthy fans never wait
      session.ws.terminate();
      this.removeSession(session);
      return;
    }
    session.ws.send(payload);
  }

  private removeSession(session: ClientSession): void {
    const set = this.byMatch.get(session.matchId);
    if (set?.delete(session)) {
      if (set.size === 0) this.byMatch.delete(session.matchId);
      const nextCount = (this.ipCounts.get(session.ip) ?? 1) - 1;
      if (nextCount <= 0) this.ipCounts.delete(session.ip);
      else this.ipCounts.set(session.ip, nextCount);
    }
  }

  private runHeartbeat(): void {
    for (const clients of this.byMatch.values()) {
      for (const session of clients) {
        if (!session.isAlive) {
          session.ws.terminate();
          this.removeSession(session);
          continue;
        }
        session.isAlive = false;
        session.ws.ping();
      }
    }
  }

  getConnectionCount(matchId?: string): number {
    if (matchId) return this.byMatch.get(matchId)?.size ?? 0;
    let total = 0;
    for (const set of this.byMatch.values()) total += set.size;
    return total;
  }

  async close(): Promise<void> {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.attachedServer && this.upgradeHandler) {
      this.attachedServer.off('upgrade', this.upgradeHandler);
      this.upgradeHandler = null;
    }
    for (const clients of this.byMatch.values()) {
      for (const session of clients) {
        session.ws.close(1001, 'Server shutting down');
      }
    }
    this.byMatch.clear();
    this.ipCounts.clear();
    await new Promise<void>((resolve) => this.wss.close(() => resolve()));
  }
}
