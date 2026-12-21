'use client';

import { useEffect, useState } from 'react';
import type { LeaderboardEntry, MatchSummary, PredictionBucket } from '@krikbuzz/shared';
import { api, ApiError, type UserPredictionItem } from '@/lib/api';

interface PredictionsPanelProps {
  match: MatchSummary | null;
  leaderboard: LeaderboardEntry[];
  token: string | null;
  onRequireAuth: () => void;
  embedded?: boolean;
}

const BUCKETS: ReadonlyArray<{ value: PredictionBucket; hint: string }> = [
  { value: '0-5', hint: 'Tight' },
  { value: '6-10', hint: 'Steady' },
  { value: '11+', hint: 'Big over' },
];

export function PredictionsPanel({
  match,
  leaderboard,
  token,
  onRequireAuth,
  embedded = false,
}: PredictionsPanelProps) {
  const [selected, setSelected] = useState<PredictionBucket>('6-10');
  const [myPredictions, setMyPredictions] = useState<UserPredictionItem[]>([]);
  const [scoredReceipt, setScoredReceipt] = useState<UserPredictionItem | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!match || !token) {
      setMyPredictions([]);
      setScoredReceipt(null);
      return;
    }
    let active = true;
    api
      .getMyPredictions(match.id, token)
      .then((res) => {
        if (!active) return;
        setMyPredictions((prev) => {
          const prevScoredIds = new Set(prev.filter((p) => p.status === 'scored').map((p) => p.id));
          const newlyScored = res.predictions.find(
            (p) => p.status === 'scored' && !prevScoredIds.has(p.id),
          );
          if (newlyScored && prev.length > 0) {
            setScoredReceipt(newlyScored);
          }
          return res.predictions;
        });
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
        text: `Locked ${selected} for Over ${nextOpenOver}. Exact earns 10 pts, adjacent 3.`,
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

  const content = (
    <>
      <div className="card-head">
        <h2 className="card-title">Over predictor</h2>
        <span className="meta-text mono">
          {hasOpenOver ? `Inn ${match.currentInnings} · Ov ${nextOpenOver}` : 'Closed'}
        </span>
      </div>

      {sc.currentOverStarted ? (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
            <span className="meta-text">
              Live Over {activeOverNum}
              {activePick
                ? ` · ${activePick.bucket} ${
                    activePick.bucket === '0-5'
                      ? activeOverRuns <= 5
                        ? '(on pace)'
                        : '(bust)'
                      : activePick.bucket === '6-10'
                        ? activeOverRuns < 6
                          ? `(needs ${6 - activeOverRuns}+)`
                          : activeOverRuns <= 10
                            ? '(on target)'
                            : '(bust)'
                        : activeOverRuns >= 11
                          ? '(locked in)'
                          : `(needs ${11 - activeOverRuns}+)`
                  }`
                : ''}
            </span>
            <span className="meta-text mono" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
              {activeOverRuns} runs
            </span>
          </div>
          <div className="meter-track" aria-hidden="true">
            <div className={`meter-zone${activePick?.bucket === '0-5' ? ' meter-zone--picked' : ''}`} />
            <div className={`meter-zone${activePick?.bucket === '6-10' ? ' meter-zone--picked' : ''}`} />
            <div className={`meter-zone${activePick?.bucket === '11+' ? ' meter-zone--picked' : ''}`} />
            <div className="meter-fill" style={{ transform: `scaleX(${meterRatio})` }} />
          </div>
          <div className="meter-labels">
            <span className={activePick?.bucket === '0-5' ? 'meter-lbl--picked' : undefined}>0-5</span>
            <span className={activePick?.bucket === '6-10' ? 'meter-lbl--picked' : undefined}>6-10</span>
            <span className={activePick?.bucket === '11+' ? 'meter-lbl--picked' : undefined}>11+</span>
          </div>
        </div>
      ) : null}

      {scoredReceipt ? (
        <div
          className={`receipt-banner${
            (scoredReceipt.pointsAwarded ?? 0) >= 10
              ? ' receipt-banner--exact'
              : (scoredReceipt.pointsAwarded ?? 0) > 0
                ? ' receipt-banner--near'
                : ''
          }`}
          role="status"
        >
          <span>
            Over {scoredReceipt.over} scored: <strong>{scoredReceipt.actualRuns} runs</strong> (pick {scoredReceipt.bucket})
          </span>
          <span className="mono" style={{ fontWeight: 600 }}>
            +{scoredReceipt.pointsAwarded ?? 0}{' '}
            {(scoredReceipt.pointsAwarded ?? 0) >= 10
              ? 'Exact'
              : (scoredReceipt.pointsAwarded ?? 0) > 0
                ? 'Adjacent'
                : 'Miss'}
          </span>
        </div>
      ) : null}

      {!hasOpenOver ? (
        <p className="meta-text" style={{ margin: 0 }}>
          All overs for this innings are locked. Next window opens next innings.
        </p>
      ) : existingForOpen ? (
        <div className="banner banner--ok">
          <span>
            Locked Over {nextOpenOver}: <strong>{existingForOpen.bucket} runs</strong>
          </span>
          <span className="mono" style={{ fontSize: 12 }}>10 / 3 pts</span>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <p className="meta-text" style={{ margin: 0 }}>
            Call the runs bucket for Over {nextOpenOver}. Locks on the first delivery.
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
                : `Lock Over ${nextOpenOver} (${selected})`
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
        <div style={{ paddingTop: 10, borderTop: '1px solid var(--color-rule)' }}>
          <div className="meta-text" style={{ marginBottom: 4, fontWeight: 500 }}>Your picks</div>
          <ul className="row-list">
            {myPredictions.slice(0, 3).map((p) => (
              <li key={p.id} className="row-item">
                <span className="mono" style={{ fontSize: 12 }}>
                  I{p.innings}·Ov {p.over}: {p.bucket}
                </span>
                <span className="meta-text mono">
                  {p.status === 'scored' ? `${p.actualRuns}r · +${p.pointsAwarded}` : 'Locked'}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div style={{ paddingTop: 10, borderTop: '1px solid var(--color-rule)' }}>
        <div className="card-head" style={{ marginBottom: 8 }}>
          <h3 className="card-title" style={{ fontSize: 15 }}>Leaderboard</h3>
          <span className="meta-text mono">{leaderboard.length}</span>
        </div>

        {leaderboard.length === 0 ? (
          <p className="meta-text" style={{ margin: 0 }}>
            No scored picks yet. Lock an upcoming over to claim #1.
          </p>
        ) : (
          <div className="table-wrap">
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
    </>
  );

  if (embedded) return <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>{content}</div>;
  return <section className="sculpted-card" aria-label="Over predictions and leaderboard">{content}</section>;
}
