'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { BallEvent, ChatMessage } from '@krikbuzz/shared';
import { toRibbonBall } from '@krikbuzz/shared';
import { ArrowDown, Send } from 'lucide-react';
import { api, ApiError } from '@/lib/api';

interface FanChatPanelProps {
  matchId: string;
  messages: ChatMessage[];
  balls?: BallEvent[];
  token: string | null;
  onRequireAuth: () => void;
  onMessageSent: (msg: ChatMessage) => void;
  embedded?: boolean;
}

export function FanChatPanel({
  matchId,
  messages,
  balls = [],
  token,
  onRequireAuth,
  onMessageSent,
  embedded = false,
}: FanChatPanelProps) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [scrolledUp, setScrolledUp] = useState(false);
  const paneRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  useEffect(() => {
    const el = paneRef.current;
    if (!el || scrolledUp) return;
    el.scrollTop = el.scrollHeight;
  }, [messages.length, scrolledUp]);

  function handleScroll() {
    const el = paneRef.current;
    if (!el) return;
    setScrolledUp(el.scrollHeight - el.scrollTop - el.clientHeight > 64);
  }

  function jumpToLatest() {
    const el = paneRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    setScrolledUp(false);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!token) {
      onRequireAuth();
      return;
    }
    const trimmed = text.trim();
    if (!trimmed || sending || cooldown > 0) return;

    setSending(true);
    setFeedback(null);
    try {
      const res = await api.sendChat(matchId, trimmed, token);
      onMessageSent(res.message);
      setText('');
      setScrolledUp(false);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 429) {
          const wait = err.retryAfterSeconds ?? 5;
          setCooldown(wait);
          setFeedback(`Rate limit reached (5 per 10s). Wait ${wait}s.`);
        } else if (err.status === 422) {
          setFeedback(`Moderated: ${err.message}`);
        } else {
          setFeedback(err.message);
        }
      } else {
        setFeedback('Could not send message.');
      }
    } finally {
      setSending(false);
    }
  }

  // Weave key live match events (4s, 6s, Wickets) chronologically into fan chat
  const timelineItems = useMemo(() => {
    const chatEntries = messages.map((msg) => ({
      kind: 'chat' as const,
      ts: new Date(msg.createdAt).getTime(),
      key: `c-${msg.id}`,
      msg,
    }));
    const keyBalls = balls
      .filter((b) => b.isWicket || b.runsBatter >= 4)
      .slice(-8)
      .map((ball) => ({
        kind: 'event' as const,
        ts: new Date(ball.createdAt).getTime(),
        key: `e-${ball.seq}`,
        ball,
      }));
    return [...chatEntries, ...keyBalls].sort((a, b) => a.ts - b.ts);
  }, [messages, balls]);

  const inner = (
    <div className="pb-docked-panel">
      <div className="pb-panel-top">
        <div className="card-head">
          <h2 className="card-title">Stadium wall</h2>
          <span className="meta-text mono">5 / 10s</span>
        </div>
      </div>

      <div className="pb-docked-scroll-wrap">
        <div
          ref={paneRef}
          className="pb-docked-scroll"
          onScroll={handleScroll}
          aria-live="polite"
          aria-label="Chat messages and match moments"
        >
          {timelineItems.length === 0 ? (
            <p className="meta-text" style={{ margin: '12px 0' }}>
              Quiet in the stands. Post the first reaction.
            </p>
          ) : (
            timelineItems.map((entry) => {
              if (entry.kind === 'event') {
                const tok = toRibbonBall(entry.ball);
                return (
                  <div
                    key={entry.key}
                    className={`chat-event-strip chat-event-strip--${tok.outcome}`}
                  >
                    <span className="mono">{entry.ball.over - 1}.{entry.ball.ballInOver}</span>
                    <strong>{tok.label}</strong>
                    <span className="chat-event-text">
                      {entry.ball.bowler} to {entry.ball.striker}
                    </span>
                  </div>
                );
              }
              const msg = entry.msg;
              return (
                <div key={entry.key} className="pb-chat-item">
                  <div className="chat-head">
                    <span className="chat-author">{msg.userName}</span>
                    <span className="meta-text mono" style={{ fontSize: 11 }}>
                      {new Date(msg.createdAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <div style={{ color: 'var(--color-ink)', wordBreak: 'break-word', fontSize: 14 }}>{msg.text}</div>
                </div>
              );
            })
          )}
        </div>

        {scrolledUp ? (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={jumpToLatest}
            style={{ position: 'absolute', bottom: 12, right: 16 }}
          >
            <ArrowDown size={14} strokeWidth={1.5} aria-hidden="true" />
            <span>Latest</span>
          </button>
        ) : null}
      </div>

      <div className="pb-composer">
        {feedback ? (
          <div className="banner banner--err" role="alert" style={{ marginBottom: 8 }}>
            <span>{feedback}</span>
          </div>
        ) : null}

        <form onSubmit={handleSubmit} style={{ display: 'flex', gap: 8 }}>
          <label htmlFor={embedded ? 'chat-input-embed' : 'chat-input-studio'} className="sr-only">
            Message
          </label>
          <input
            id={embedded ? 'chat-input-embed' : 'chat-input-studio'}
            type="text"
            className="input"
            value={text}
            maxLength={300}
            placeholder={token ? 'Say something about the match' : 'Sign in to join stadium wall'}
            onChange={(e) => setText(e.target.value)}
          />
          <button
            type="submit"
            className="btn btn-primary"
            disabled={sending || cooldown > 0 || (Boolean(token) && !text.trim())}
            aria-label="Send message"
          >
            {cooldown > 0 ? (
              <span className="mono">{cooldown}s</span>
            ) : (
              <Send size={16} strokeWidth={1.5} aria-hidden="true" />
            )}
          </button>
        </form>
      </div>
    </div>
  );

  if (embedded) return inner;
  return <section className="sculpted-card" aria-label="Live fan chat">{inner}</section>;
}
