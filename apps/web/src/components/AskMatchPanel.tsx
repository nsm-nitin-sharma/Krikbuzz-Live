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
  embedded?: boolean;
}

const SUGGESTIONS = [
  'Who is the top scorer?',
  'Who took the most wickets?',
  'What is the run rate?',
  'How many boundaries so far?',
];

interface QaTurn {
  id: string;
  question: string;
  answer: string;
  refused: boolean;
  source: string;
}

export function AskMatchPanel({
  matchId,
  token,
  onRequireAuth,
  embedded = false,
}: AskMatchPanelProps) {
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [history, setHistory] = useState<QaTurn[]>([]);
  const [rawAnswer, setRawAnswer] = useState('');
  const [meta, setMeta] = useState<{ refused: boolean; source: string; question: string } | null>(null);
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
      setMeta({ refused: res.refused, source: res.source, question: clean });
      setHistory((prev) => [
        ...prev.slice(-3),
        {
          id: `${Date.now()}`,
          question: clean,
          answer: res.answer,
          refused: res.refused,
          source: res.source,
        },
      ]);
      setQuestion('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not fetch answer.');
    } finally {
      setAsking(false);
    }
  }

  const inner = (
    <div className="pb-docked-panel">
      <div className="pb-panel-top">
        <div className="card-head">
          <h2 className="card-title">Ask the match</h2>
          <span className="meta-text mono">6 / 60s</span>
        </div>
        <p className="meta-text" style={{ margin: '4px 0 0 0' }}>
          Grounded strictly in stored ball-by-ball records. English & Hinglish supported.
        </p>
      </div>

      <div className="pb-docked-scroll-wrap">
        <div className="pb-docked-scroll">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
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

          {asking ? (
            <div className="skeleton" style={{ width: '78%' }} />
          ) : history.length > 0 ? (
            <div className="pb-qa-thread" aria-live="polite">
              {[...history].reverse().map((turn, idx) => {
                const isLatest = idx === 0;
                const displayed = isLatest && streamedAnswer ? streamedAnswer : turn.answer;
                return (
                  <div
                    key={turn.id}
                    className={turn.refused ? 'pb-qa-turn pb-qa-turn--warn' : 'pb-qa-turn'}
                  >
                    <p className="qa-q">{turn.question}</p>
                    <p className="qa-a">{displayed}</p>
                    <span className="meta-text mono" style={{ fontSize: 11 }}>
                      {turn.refused ? 'Out of scope · Refused safely' : `Verified · ${turn.source}`}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : meta ? (
            <div className={meta.refused ? 'banner banner--warn' : 'summary-band'} aria-live="polite">
              <p style={{ margin: 0, fontSize: 14 }}>{streamedAnswer}</p>
            </div>
          ) : (
            <p className="meta-text" style={{ margin: '12px 0' }}>
              Pick a prompt above or speak a question with the mic button below.
            </p>
          )}
        </div>
      </div>

      <div className="pb-composer">
        {error ? (
          <div className="banner banner--err" role="alert" style={{ marginBottom: 8 }}>
            <span>{error}</span>
          </div>
        ) : null}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitQuestion(question);
          }}
          style={{ display: 'flex', gap: 8 }}
        >
          <label htmlFor={embedded ? 'ask-input-embed' : 'ask-match-input'} className="sr-only">
            Ask a question about the match
          </label>
          <input
            id={embedded ? 'ask-input-embed' : 'ask-match-input'}
            type="text"
            className="input"
            value={question}
            maxLength={300}
            placeholder={
              voice.listening
                ? 'Listening...'
                : token
                  ? 'Ask about score, wickets, top scorer'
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
      </div>
    </div>
  );

  if (embedded) return inner;
  return <section className="sculpted-card" aria-label="Ask the match studio">{inner}</section>;
}
