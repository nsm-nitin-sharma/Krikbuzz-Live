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

const BUCKETS: ReadonlyArray<{ value: PredictionBucket; hint: string }> = [
  { value: '0-5', hint: 'Tight over' },
  { value: '6-10', hint: 'Balanced' },
  { value: '11+', hint: 'Big over' },
];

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
  const activeOverNum = sc.currentOverStarted
    ? sc.currentOver
    : Math.max(1, sc.currentOver - (sc.legalBalls > 0 ? 1 : 0));
  const activeOverRuns = sc.oversSummary.find((o) => o.over === activeOverNum)?.runs ?? 0;
  const meterRatio = Math.min(1, activeOverRuns / 16);

  const nextOpenOver = sc.currentOverStarted ? completedOvers + 2 : completedOvers + 1;
  const hasOpenOver = match.status !== 'completed' && nextOpenOver <= match.oversPerInnings;
  const existingForOpen = myPredictions.find(
    (p) => p.innings === match.currentInnings && p.over === nextOpenOver,
  );
  const activePick = myPredictions.find(
    (p) => p.innings === match.currentInnings && p.over === activeOverNum,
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
        text: `Locked ${selected} runs for Over ${nextOpenOver}. Exact earns 10 pts, adjacent 3 pts.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof ApiError ? err.message : 'Could not submit prediction.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="ledger-section" aria-label="Over predictions and leaderboard">
      <div className="ledger-head">
        <h2 className="ledger-title">Over predictor</h2>
        <span className="meta-text mono">
          {hasOpenOver ? `Inn ${match.currentInnings} · Over ${nextOpenOver}` : 'Closed'}
        </span>
      </div>

      {/* Live Over Run-Bucket Visualizer */}
      {sc.currentOverStarted ? (
        <div style={{ paddingBottom: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
            <span className="meta-text">
              Live Over {activeOverNum} meter
              {activePick ? ` · Your pick: ${activePick.bucket}` : ''}
            </span>
            <span className="meta-text mono" style={{ fontWeight: 600, color: 'var(--color-ink)' }}>
              {activeOverRuns} runs
            </span>
          </div>
          <div className="meter-track" aria-hidden="true">
            <div className="meter-zone" />
            <div className="meter-zone" />
            <div className="meter-zone" />
            <div className="meter-fill" style={{ transform: `scaleX(${meterRatio})` }} />
          </div>
          <div className="meter-labels">
            <span>0-5</span>
            <span>6-10</span>
            <span>11+</span>
          </div>
        </div>
      ) : null}

      {/* Prediction Controls */}
      {!hasOpenOver ? (
        <p className="meta-text" style={{ margin: 0 }}>
          All overs for this innings are locked. Next window opens with the next innings.
        </p>
      ) : existingForOpen ? (
        <div className="banner banner--ok">
          <span>
            Locked for Over {nextOpenOver}: <strong>{existingForOpen.bucket} runs</strong>
          </span>
          <span className="mono" style={{ fontSize: 12 }}>10 / 3 pts</span>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <p className="meta-text" style={{ margin: 0 }}>
            Predict total runs in Over {nextOpenOver} (extras count). Locks when ball 1 bowls.
          </p>
          <div className="bucket-grid" role="group" aria-label="Select runs bucket">
            {BUCKETS.map((b) => (
              <button
                key={b.value}
                type="button"
                className="bucket-btn"
                aria-pressed={selected === b.value}
                onClick={() => setSelected(b.value)}
              >
                <strong>{b.value}</strong>
                <span>{b.hint}</span>
              </button>
            ))}
          </div>
          <button
            type="button"
            className="btn btn-primary"
            disabled={submitting}
            onClick={handleSubmit}
          >
            {token
              ? submitting
                ? 'Locking...'
                : `Lock Over ${nextOpenOver} (${selected} runs)`
              : 'Sign in to predict'}
          </button>
        </div>
      )}

      {feedback ? (
        <div className={`banner ${feedback.kind === 'ok' ? 'banner--ok' : 'banner--err'}`} role="status">
          <span>{feedback.text}</span>
        </div>
      ) : null}

      {myPredictions.length > 0 ? (
        <div style={{ paddingTop: 8, borderTop: '1px solid var(--color-rule)' }}>
          <div className="meta-text" style={{ marginBottom: 4, fontWeight: 600 }}>Your picks</div>
          <ul className="row-list">
            {myPredictions.slice(0, 4).map((p) => (
              <li
                key={p.id}
                className="row-item"
                style={{ padding: '6px 0', justifyContent: 'space-between' }}
              >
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

      {/* Live Leaderboard */}
      <div style={{ marginTop: 12 }}>
        <div className="ledger-head" style={{ borderBottomWidth: 1 }}>
          <h3 className="ledger-title" style={{ fontSize: 18 }}>Leaderboard</h3>
          <span className="meta-text mono">{leaderboard.length} ranked</span>
        </div>

        {leaderboard.length === 0 ? (
          <p className="meta-text" style={{ margin: '10px 0 0 0' }}>
            No scored predictions yet. Lock an upcoming over to lead the table.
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
