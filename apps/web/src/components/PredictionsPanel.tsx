'use client';

import { useEffect, useState } from 'react';
import type { LeaderboardEntry, MatchSummary, PredictionBucket } from '@krikbuzz/shared';
import { api, ApiError, type UserPredictionItem } from '@/lib/api';

interface PredictionsPanelProps {
  match: MatchSummary | null;
  leaderboard: LeaderboardEntry[];
  token: string | null;
  onRequireAuth: () => void;
}

const BUCKETS: readonly PredictionBucket[] = ['0-5', '6-10', '11+'];

export function PredictionsPanel({
  match,
  leaderboard,
  token,
  onRequireAuth,
}: PredictionsPanelProps) {
  const [selected, setSelected] = useState<PredictionBucket>('6-10');
  const [myPredictions, setMyPredictions] = useState<UserPredictionItem[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!match || !token) {
      setMyPredictions([]);
      return;
    }
    let active = true;
    api
      .getMyPredictions(match.id, token)
      .then((res) => {
        if (active) setMyPredictions(res.predictions);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [match?.id, match?.matchCycle, match?.currentSeq, token]);

  if (!match) return null;

  const sc = match.scorecard;
  const completedOvers = Math.floor(sc.legalBalls / 6);
  const nextOpenOver = sc.currentOverStarted ? completedOvers + 2 : completedOvers + 1;
  const hasOpenOver = match.status !== 'completed' && nextOpenOver <= match.oversPerInnings;
  const existingForOpen = myPredictions.find(
    (p) => p.innings === match.currentInnings && p.over === nextOpenOver,
  );

  async function handleSubmit() {
    if (!match) return;
    if (!token) {
      onRequireAuth();
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await api.placePrediction(
        match.id,
        { innings: match.currentInnings, over: nextOpenOver, bucket: selected },
        token,
      );
      setMyPredictions((prev) => [res.prediction, ...prev]);
      setFeedback({
        kind: 'ok',
        text: `Locked ${selected} runs for Over ${nextOpenOver}. Exact hit earns 10 pts, adjacent earns 3.`,
      });
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Could not submit prediction.';
      setFeedback({ kind: 'err', text: msg });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="surface surface-pad" aria-label="Over predictions and leaderboard">
      <div className="section-header">
        <h2 className="section-title">Over predictions</h2>
        <span className="meta-text mono">
          {hasOpenOver ? `Inn ${match.currentInnings} · Over ${nextOpenOver}` : 'Closed'}
        </span>
      </div>

      <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {!hasOpenOver ? (
          <p className="meta-text" style={{ margin: 0 }}>
            All overs for this innings are locked. Next prediction window opens with the next innings.
          </p>
        ) : existingForOpen ? (
          <div className="banner banner--ok">
            <span>
              Prediction locked for Over {nextOpenOver}: <strong>{existingForOpen.bucket} runs</strong>
            </span>
          </div>
        ) : (
          <>
            <p className="meta-text" style={{ margin: 0 }}>
              Predict total runs in Over {nextOpenOver} (extras included). Locks on the first delivery.
            </p>
            <div className="bucket-grid" role="group" aria-label="Select runs bucket">
              {BUCKETS.map((bucket) => (
                <button
                  key={bucket}
                  type="button"
                  className="bucket-btn"
                  aria-pressed={selected === bucket}
                  onClick={() => setSelected(bucket)}
                >
                  {bucket}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="btn btn-primary"
              disabled={submitting}
              onClick={handleSubmit}
            >
              {token ? (submitting ? 'Locking...' : `Lock Over ${nextOpenOver} prediction`) : 'Sign in to predict'}
            </button>
          </>
        )}

        {feedback ? (
          <div className={`banner ${feedback.kind === 'ok' ? 'banner--ok' : 'banner--err'}`} role="status">
            <span>{feedback.text}</span>
          </div>
        ) : null}

        {myPredictions.length > 0 ? (
          <div style={{ paddingTop: 8, borderTop: '1px solid var(--color-rule)' }}>
            <div className="meta-text" style={{ marginBottom: 6 }}>Your picks</div>
            <ul className="row-list">
              {myPredictions.slice(0, 4).map((p) => (
                <li key={p.id} className="row-item" style={{ padding: '6px 0', justifyContent: 'space-between' }}>
                  <span className="mono" style={{ fontSize: 12 }}>
                    I{p.innings}·Ov {p.over}: {p.bucket}
                  </span>
                  <span className="meta-text mono">
                    {p.status === 'scored' ? `${p.actualRuns} runs · +${p.pointsAwarded} pts` : 'Locked'}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>

      {/* Live Leaderboard (strictly empty until real fans score points) */}
      <div style={{ marginTop: 20 }}>
        <div className="section-header" style={{ paddingBottom: 8 }}>
          <h3 className="section-title" style={{ fontSize: 14 }}>Leaderboard</h3>
          <span className="meta-text mono">{leaderboard.length}</span>
        </div>

        {leaderboard.length === 0 ? (
          <p className="meta-text" style={{ margin: '12px 0 0 0' }}>
            No scored predictions yet. Lock an upcoming over to take first place.
          </p>
        ) : (
          <div className="table-wrap" style={{ marginTop: 4 }}>
            <table className="ledger-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Fan</th>
                  <th className="num">Exact</th>
                  <th className="num">Pts</th>
                </tr>
              </thead>
              <tbody>
                {leaderboard.map((entry) => (
                  <tr key={entry.userId}>
                    <td className="num" style={{ textAlign: 'left', width: 28 }}>{entry.rank}</td>
                    <td style={{ fontWeight: entry.rank === 1 ? 600 : 400 }}>{entry.name}</td>
                    <td className="num">{entry.exactHits}</td>
                    <td className="num" style={{ fontWeight: 600 }}>{entry.points}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
