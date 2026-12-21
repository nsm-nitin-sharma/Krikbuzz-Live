'use client';

import { useCallback, useState } from 'react';
import { Mic, MicOff, Send } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { useStreamingText } from '@/hooks/useStreamingText';
import { useVoiceDictation } from '@/hooks/useVoiceDictation';

interface AskMatchPanelProps {
  matchId: string;
  token: string | null;
  onRequireAuth: () => void;
}

const SUGGESTIONS = [
  'Who is the top scorer?',
  'Who took the most wickets?',
  'What is the run rate?',
  'How many boundaries so far?',
];

export function AskMatchPanel({ matchId, token, onRequireAuth }: AskMatchPanelProps) {
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [rawAnswer, setRawAnswer] = useState('');
  const [meta, setMeta] = useState<{ refused: boolean; source: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const streamedAnswer = useStreamingText(rawAnswer, 4);

  const onTranscript = useCallback((text: string) => {
    setQuestion(text);
  }, []);
  const voice = useVoiceDictation(onTranscript);

  async function submitQuestion(qText: string) {
    if (!token) {
      onRequireAuth();
      return;
    }
    const clean = qText.trim();
    if (clean.length < 2 || asking) return;

    setAsking(true);
    setError(null);
    setRawAnswer('');
    setMeta(null);

    try {
      const res = await api.askMatch(matchId, clean, token);
      setRawAnswer(res.answer);
      setMeta({ refused: res.refused, source: res.source });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not fetch answer.');
    } finally {
      setAsking(false);
    }
  }

  return (
    <section className="ledger-section" aria-label="Ask the match">
      <div className="ledger-head">
        <h2 className="ledger-title">Ask the match</h2>
        <span className="meta-text mono">
          <span className="keycap">/</span> · Verified stats only
        </span>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            className="btn btn-sm"
            onClick={() => {
              setQuestion(s);
              void submitQuestion(s);
            }}
          >
            {s}
          </button>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submitQuestion(question);
        }}
        style={{ display: 'flex', gap: 8 }}
      >
        <label htmlFor="ask-match-input" className="sr-only">
          Ask a question about the match
        </label>
        <input
          id="ask-match-input"
          type="text"
          className="input"
          value={question}
          maxLength={300}
          placeholder={
            voice.listening
              ? 'Listening...'
              : token
                ? 'Ask in English or Hinglish about this match'
                : 'Sign in to ask match stats'
          }
          onChange={(e) => setQuestion(e.target.value)}
        />
        {voice.supported ? (
          <button
            type="button"
            className={`btn-icon${voice.listening ? ' btn-icon--active' : ''}`}
            onClick={voice.toggle}
            aria-label={voice.listening ? 'Stop voice input' : 'Ask with voice'}
            title={voice.listening ? 'Stop listening' : 'Speak your question'}
            style={{ border: '1px solid var(--color-rule-strong)' }}
          >
            {voice.listening ? (
              <MicOff size={16} strokeWidth={1.5} aria-hidden="true" />
            ) : (
              <Mic size={16} strokeWidth={1.5} aria-hidden="true" />
            )}
          </button>
        ) : null}
        <button
          type="submit"
          className="btn btn-primary"
          disabled={asking || (Boolean(token) && question.trim().length < 2)}
          aria-label="Ask question"
        >
          <Send size={16} strokeWidth={1.5} aria-hidden="true" />
        </button>
      </form>

      {error ? (
        <div className="banner banner--err" role="alert">
          <span>{error}</span>
        </div>
      ) : null}

      {asking ? (
        <div className="skeleton" style={{ width: '78%' }} />
      ) : streamedAnswer ? (
        <div
          style={{
            padding: '12px 14px',
            borderLeft: meta?.refused
              ? '3px solid var(--color-warning)'
              : '3px solid var(--color-accent)',
            backgroundColor: meta?.refused ? 'var(--color-warning-tint)' : 'var(--color-paper-2)',
            borderTop: '1px solid var(--color-rule)',
            borderRight: '1px solid var(--color-rule)',
            borderBottom: '1px solid var(--color-rule)',
          }}
          aria-live="polite"
        >
          <p style={{ margin: 0, fontSize: 14, color: 'var(--color-ink)', lineHeight: 1.5 }}>
            {streamedAnswer}
          </p>
          {meta ? (
            <p className="meta-text mono" style={{ margin: '6px 0 0 0', fontSize: 11 }}>
              {meta.refused ? 'Out of scope · Refused safely' : `Grounded · ${meta.source}`}
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
