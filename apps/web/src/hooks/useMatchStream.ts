'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  BallEvent,
  ChatMessage,
  LeaderboardEntry,
  MatchSummary,
} from '@krikbuzz/shared';
import { api, WS_BASE, type InningsSummaryItem } from '@/lib/api';
import { loadOfflineSnapshot, saveOfflineSnapshot } from '@/lib/offline';
import { playOutcomeCue } from '@/lib/sound';

export type ConnectionState = 'connecting' | 'replaying' | 'live' | 'offline';

interface WsMessage {
  type: 'snapshot' | 'ball' | 'commentary' | 'chat' | 'leaderboard' | 'innings_summary' | 'match_state' | 'error';
  matchId?: string;
  seq?: number;
  ball?: BallEvent;
  match?: MatchSummary;
  commentary?: string;
  source?: 'deterministic' | 'groq' | 'gemini';
  message?: ChatMessage;
  leaderboard?: LeaderboardEntry[];
  matchCycle?: number;
  innings?: 1 | 2;
  highlights?: string[];
  summaryText?: string;
  replayed?: boolean;
}

export interface StreamToast {
  id: string;
  text: string;
}

export function useMatchStream(matchId: string, soundEnabled: boolean) {
  const [match, setMatch] = useState<MatchSummary | null>(null);
  const [balls, setBalls] = useState<BallEvent[]>([]);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [summaries, setSummaries] = useState<InningsSummaryItem[]>([]);
  const [connection, setConnection] = useState<ConnectionState>('connecting');
  const [lastSeq, setLastSeq] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [offlineSavedAt, setOfflineSavedAt] = useState<string | null>(null);
  const [toasts, setToasts] = useState<StreamToast[]>([]);

  const lastSeqRef = useRef(0);
  const matchCycleRef = useRef(0);
  const soundRef = useRef(soundEnabled);
  soundRef.current = soundEnabled;

  const syncMatchCycle = useCallback((nextCycle: number) => {
    if (matchCycleRef.current > 0 && nextCycle > matchCycleRef.current) {
      setSummaries([]);
    }
    if (nextCycle > matchCycleRef.current) {
      matchCycleRef.current = nextCycle;
    }
  }, []);

  const pushToast = useCallback((text: string) => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev.slice(-2), { id, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const refreshMeta = useCallback(async (id: string) => {
    try {
      const [lbRes, chatRes, sumRes] = await Promise.all([
        api.getLeaderboard(id),
        api.getChat(id),
        api.getSummaries(id),
      ]);
      setLeaderboard(lbRes.leaderboard);
      setChat(chatRes.messages);
      setSummaries(sumRes.summaries);
    } catch {
      // Keep existing state during transient hiccups
    }
  }, []);

  useEffect(() => {
    let active = true;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;

    setLoading(true);
    setError(null);
    setConnection('connecting');
    lastSeqRef.current = 0;
    matchCycleRef.current = 0;
    setLastSeq(0);
    setSummaries([]);

    // Hydrate offline snapshot immediately so scorecard renders even without network
    const cached = loadOfflineSnapshot(matchId);
    if (cached) {
      setMatch(cached.match);
      setBalls(cached.balls);
      setOfflineSavedAt(cached.savedAt);
      lastSeqRef.current = cached.match.currentSeq;
      setLastSeq(cached.match.currentSeq);
    }

    async function hydrate() {
      try {
        const [matchRes, ballsRes] = await Promise.all([
          api.listMatches(),
          api.getBallsSince(matchId, 0),
        ]);
        if (!active) return;
        const found = matchRes.matches.find((m) => m.id === matchId) ?? null;
        if (found) {
          syncMatchCycle(found.matchCycle);
          setMatch(found);
          setBalls(ballsRes.balls);
          const maxSeq = ballsRes.balls.reduce((m, b) => Math.max(m, b.seq), found.currentSeq);
          lastSeqRef.current = maxSeq;
          setLastSeq(maxSeq);
          setOfflineSavedAt(null);
          saveOfflineSnapshot(found, ballsRes.balls);
        } else {
          setError('Match not found.');
        }
        await refreshMeta(matchId);
      } catch {
        if (!active) return;
        if (!cached) {
          setError('Unable to reach the live match server. Retrying...');
        }
        setConnection('offline');
      } finally {
        if (active) setLoading(false);
      }
    }

    function connectWs() {
      if (!active) return;
      const since = lastSeqRef.current;
      setConnection(since > 0 ? 'replaying' : 'connecting');

      const socket = new WebSocket(
        `${WS_BASE}?matchId=${encodeURIComponent(matchId)}&since=${since}`,
      );
      ws = socket;

      socket.onopen = () => {
        if (!active) return;
        attempt = 0;
        setConnection('live');
        setError(null);
      };

      socket.onmessage = (event) => {
        if (!active) return;
        let msg: WsMessage;
        try {
          msg = JSON.parse(event.data as string) as WsMessage;
        } catch {
          return;
        }

        if (msg.type === 'snapshot' && msg.match) {
          syncMatchCycle(msg.match.matchCycle);
          setMatch(msg.match);
          setConnection('live');
          return;
        }

        if (msg.type === 'match_state' && msg.match) {
          syncMatchCycle(msg.match.matchCycle);
          setMatch(msg.match);
          return;
        }

        if (msg.type === 'ball' && msg.ball) {
          const incoming = msg.ball;
          if (msg.match) {
            syncMatchCycle(msg.match.matchCycle);
          } else {
            syncMatchCycle(incoming.matchCycle);
          }
          if (incoming.seq > lastSeqRef.current) {
            lastSeqRef.current = incoming.seq;
            setLastSeq(incoming.seq);
          }

          setBalls((prev) => {
            if (prev.some((b) => b.seq === incoming.seq)) return prev;
            const next = [...prev, incoming].sort((a, b) => a.seq - b.seq).slice(-120);
            if (msg.match) saveOfflineSnapshot(msg.match, next);
            return next;
          });

          if (msg.match) {
            setMatch(msg.match);
          }

          // Sound/haptics & wicket toast only on fresh live balls (never on replay burst!)
          if (!msg.replayed) {
            if (incoming.isWicket) {
              pushToast(`Wicket · ${incoming.striker} (${incoming.wicketType})`);
              if (soundRef.current) playOutcomeCue('wicket');
            } else if (incoming.runsBatter === 6) {
              if (soundRef.current) playOutcomeCue('six');
            } else if (incoming.runsBatter === 4) {
              if (soundRef.current) playOutcomeCue('four');
            }
          }
          return;
        }

        if (msg.type === 'commentary' && msg.seq && msg.commentary) {
          setBalls((prev) =>
            prev.map((b) =>
              b.seq === msg.seq
                ? { ...b, commentary: msg.commentary!, commentarySource: msg.source ?? 'groq' }
                : b,
            ),
          );
          return;
        }

        if (msg.type === 'chat' && msg.message) {
          const chatMsg = msg.message;
          setChat((prev) => (prev.some((m) => m.id === chatMsg.id) ? prev : [...prev.slice(-49), chatMsg]));
          return;
        }

        if (msg.type === 'leaderboard' && msg.leaderboard) {
          setLeaderboard(msg.leaderboard);
          return;
        }

        if (msg.type === 'innings_summary' && msg.highlights && msg.innings) {
          const cycle = msg.matchCycle ?? matchCycleRef.current;
          const item: InningsSummaryItem = {
            id: `${matchId}-${cycle}-${msg.innings}-${Date.now()}`,
            matchId,
            matchCycle: cycle,
            innings: msg.innings,
            highlights: msg.highlights,
            summaryText: msg.summaryText ?? '',
            source: msg.source ?? 'deterministic',
            createdAt: new Date().toISOString(),
          };
          setSummaries((prev) => [
            item,
            ...prev.filter((s) => !(s.matchCycle === cycle && s.innings === msg.innings)),
          ]);
          pushToast(`Innings ${msg.innings} summary ready`);
        }
      };

      socket.onclose = () => {
        if (!active) return;
        setConnection('offline');
        attempt += 1;
        const delay = Math.min(10_000, 800 * 2 ** Math.min(attempt, 4));
        reconnectTimer = setTimeout(connectWs, delay);
      };

      socket.onerror = () => {
        socket.close();
      };
    }

    const onOnline = () => {
      if (ws && ws.readyState === WebSocket.OPEN) return;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      connectWs();
    };
    const onOffline = () => setConnection('offline');

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    void hydrate().finally(() => {
      if (active) connectWs();
    });

    return () => {
      active = false;
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ws?.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchId]);

  return {
    match,
    balls,
    chat,
    leaderboard,
    summaries,
    connection,
    lastSeq,
    loading,
    error,
    offlineSavedAt,
    toasts,
    pushToast,
    setChat,
    setLeaderboard,
  };
}
