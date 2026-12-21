'use client';

import { useEffect, useRef, useState } from 'react';
import type { ChatMessage } from '@krikbuzz/shared';
import { ArrowDown, Send } from 'lucide-react';
import { api, ApiError } from '@/lib/api';

interface FanChatPanelProps {
  matchId: string;
  messages: ChatMessage[];
  token: string | null;
  onRequireAuth: () => void;
  onMessageSent: (msg: ChatMessage) => void;
}

export function FanChatPanel({
  matchId,
  messages,
  token,
  onRequireAuth,
  onMessageSent,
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
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setScrolledUp(distFromBottom > 64);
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
          setFeedback(`Blocked by moderation: ${err.message}`);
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

  return (
    <section className="surface surface-pad" aria-label="Live fan chat">
      <div className="section-header">
        <h2 className="section-title">Fan chat</h2>
        <span className="meta-text mono">5 msg / 10s</span>
      </div>

      <div style={{ position: 'relative', marginTop: 12 }}>
        <div
          ref={paneRef}
          className="chat-pane"
          onScroll={handleScroll}
          aria-live="polite"
          aria-label="Chat messages"
        >
          {messages.length === 0 ? (
            <p className="meta-text" style={{ margin: '8px 0' }}>
              No messages yet. Share a reaction to start the conversation.
            </p>
          ) : (
            messages.map((msg) => (
              <div key={msg.id} className="chat-row">
                <div className="chat-row-head">
                  <span className="chat-author">{msg.userName}</span>
                  <span className="meta-text mono" style={{ fontSize: 11 }}>
                    {new Date(msg.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <div style={{ color: 'var(--color-ink)', wordBreak: 'break-word' }}>{msg.text}</div>
              </div>
            ))
          )}
        </div>

        {scrolledUp ? (
          <button
            type="button"
            className="btn btn-sm"
            onClick={jumpToLatest}
            style={{
              position: 'absolute',
              bottom: 8,
              right: 8,
              backgroundColor: 'var(--color-ink)',
              color: 'var(--color-paper)',
              borderColor: 'var(--color-ink)',
            }}
          >
            <ArrowDown size={14} strokeWidth={1.5} aria-hidden="true" />
            <span>Latest</span>
          </button>
        ) : null}
      </div>

      {feedback ? (
        <div className="banner banner--err" role="alert" style={{ marginTop: 10 }}>
          <span>{feedback}</span>
        </div>
      ) : null}

      <form onSubmit={handleSubmit} style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <label htmlFor="fan-chat-input" className="sr-only">
          Message
        </label>
        <input
          id="fan-chat-input"
          type="text"
          className="input"
          value={text}
          maxLength={300}
          placeholder={token ? 'Say something about the over' : 'Sign in to join fan chat'}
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
    </section>
  );
}
