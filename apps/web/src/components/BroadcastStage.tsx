'use client';

import { useEffect, useState } from 'react';
import type { BallEvent, MatchSummary, PredictionBucket, PublicUser } from '@krikbuzz/shared';
import { toRibbonBall } from '@krikbuzz/shared';
import {
  Bell,
  BellOff,
  Keyboard,
  LogOut,
  Maximize2,
  Mic,
  MicOff,
  Moon,
  PanelRightOpen,
  PictureInPicture2,
  RefreshCw,
  Share2,
  SlidersHorizontal,
  Sun,
  User,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { ConnectionState } from '@/hooks/useMatchStream';
import { useRollingNumber } from '@/hooks/useRollingNumber';
import { MomentumWorm } from './MomentumWorm';

export interface MatchPillItem {
  id: string;
  teams: string;
  score: string;
  live: boolean;
}

type StageMode = 'live' | 'momentum' | 'duel';

interface BroadcastStageProps {
  matches: MatchPillItem[];
  activeMatchId: string;
  onSelectMatch: (id: string) => void;
  match: MatchSummary | null;
  balls: BallEvent[];
  latestBall: BallEvent | null;
  loading: boolean;
  connection: ConnectionState;
  lastSeq: number;
  offlineSavedAt: string | null;
  theme: 'light' | 'dark';
  soundEnabled: boolean;
  radioEnabled: boolean;
  pushSubscribed: boolean;
  cinemaMode: boolean;
  pipSupported: boolean;
  pipActive: boolean;
  user: PublicUser | null;
  lockedNextBucket: PredictionBucket | null;
  predictBusy: boolean;
  onToggleTheme: () => void;
  onToggleSound: () => void;
  onToggleRadio: () => void;
  onEnablePush: () => void;
  onToggleCinema: () => void;
  onTogglePiP: () => void;
  onOpenAdmin: () => void;
  onOpenAuth: () => void;
  onLogout: () => void;
  onShareScore: () => void;
  onOpenShortcuts: () => void;
  onSelectBall: (seq: number) => void;
  onQuickPredict: (innings: 1 | 2, over: number, bucket: PredictionBucket) => void;
}

function StumpsMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <rect x="4" y="4" width="2" height="13" rx="1" fill="currentColor" />
      <rect x="9" y="4" width="2" height="13" rx="1" fill="currentColor" />
      <rect x="14" y="4" width="2" height="13" rx="1" fill="currentColor" />
      <rect x="3.5" y="2.5" width="5.5" height="1.5" rx="0.75" fill="var(--color-stage-worm)" />
      <rect x="11" y="2.5" width="5.5" height="1.5" rx="0.75" fill="var(--color-stage-worm)" />
    </svg>
  );
}

/** Strips redundant leading "1.2 A. Singh to M. Marsh, " prefix for clean broadcast subtitles. */
function cleanSubtitle(ball: BallEvent): string {
  const raw = ball.commentary ?? `${ball.totalRuns} run(s) recorded.`;
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const stripped = raw
    .replace(/^\d+\.\d+\s+/, '')
    .replace(new RegExp(`^${esc(ball.bowler)}\\s+to\\s+${esc(ball.striker)},\\s*`, 'i'), '')
    .replace(/^no ball from [^,.]+,?\s*/i, 'No ball. ');
  if (!stripped) return raw;
  return stripped.charAt(0).toUpperCase() + stripped.slice(1);
}

export function BroadcastStage({
  matches,
  activeMatchId,
  onSelectMatch,
  match,
  balls,
  latestBall,
  loading,
  connection,
  lastSeq,
  offlineSavedAt,
  theme,
  soundEnabled,
  radioEnabled,
  pushSubscribed,
  cinemaMode,
  pipSupported,
  pipActive,
  user,
  lockedNextBucket,
  predictBusy,
  onToggleTheme,
  onToggleSound,
  onToggleRadio,
  onEnablePush,
  onToggleCinema,
  onTogglePiP,
  onOpenAdmin,
  onOpenAuth,
  onLogout,
  onShareScore,
  onOpenShortcuts,
  onSelectBall,
  onQuickPredict,
}: BroadcastStageProps) {
  const [stageMode, setStageMode] = useState<StageMode>('live');
  const [flash, setFlash] = useState<{
    seq: number;
    kind: 'four' | 'six' | 'wicket';
    tag: string;
    detail: string;
    subline: string;
  } | null>(null);
  const [overRecap, setOverRecap] = useState<{
    over: number;
    runs: number;
    wickets: number;
    bowler: string;
  } | null>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const animatedRuns = useRollingNumber(match?.scorecard.runs ?? 0, 340);

  useEffect(() => {
    if (!latestBall) return;
    const ballRef = `${latestBall.over - 1}.${latestBall.ballInOver}`;
    if (latestBall.isWicket) {
      const outBatter = match?.scorecard.batters.find((b) => b.name === latestBall.striker);
      const figText = outBatter
        ? `${outBatter.runs} (${outBatter.balls})  ·  ${outBatter.fours} four${outBatter.fours === 1 ? '' : 's'}, ${outBatter.sixes} six${outBatter.sixes === 1 ? '' : 'es'}`
        : `${latestBall.wicketType} b ${latestBall.bowler}`;
      setFlash({
        seq: latestBall.seq,
        kind: 'wicket',
        tag: 'WICKET',
        detail: `${latestBall.striker}  ${latestBall.wicketType} b ${latestBall.bowler}`,
        subline: figText,
      });
    } else if (latestBall.runsBatter === 6) {
      setFlash({
        seq: latestBall.seq,
        kind: 'six',
        tag: '6',
        detail: `SIX  ·  ${latestBall.striker} clears the rope`,
        subline: `Over ${ballRef}  ·  off ${latestBall.bowler}`,
      });
    } else if (latestBall.runsBatter === 4) {
      setFlash({
        seq: latestBall.seq,
        kind: 'four',
        tag: '4',
        detail: `FOUR  ·  ${latestBall.striker} finds the boundary`,
        subline: `Over ${ballRef}  ·  off ${latestBall.bowler}`,
      });
    } else {
      setFlash(null);
    }

    const timers: Array<ReturnType<typeof setTimeout>> = [];
    if (latestBall.isWicket || latestBall.runsBatter >= 4) {
      timers.push(setTimeout(() => setFlash(null), 2950));
    }

    // Between-over broadcast recap card
    if (latestBall.isLegal && latestBall.ballInOver === 6) {
      const ovBalls = balls.filter(
        (b) =>
          b.matchCycle === latestBall.matchCycle &&
          b.innings === latestBall.innings &&
          b.over === latestBall.over,
      );
      const ovRuns = ovBalls.reduce((s, b) => s + b.totalRuns, 0);
      const ovWkts = ovBalls.filter((b) => b.isWicket).length;
      setOverRecap({
        over: latestBall.over,
        runs: ovRuns,
        wickets: ovWkts,
        bowler: latestBall.bowler,
      });
      timers.push(setTimeout(() => setOverRecap(null), 3800));
    }

    return () => {
      for (const t of timers) clearTimeout(t);
    };
  }, [latestBall?.seq]);

  const sc = match?.scorecard ?? null;
  const activeBatters = sc ? sc.batters.filter((b) => !b.isOut).slice(-2) : [];
  const currentBowler = sc ? sc.bowlers[sc.bowlers.length - 1] ?? null : null;
  const legalInOver = sc ? sc.currentOverBalls.filter((b) => b.isLegal).length : 0;
  const emptySlots = Math.max(0, 6 - legalInOver);
  const displayOverNum = sc
    ? sc.currentOverStarted
      ? sc.currentOver
      : Math.max(1, sc.currentOver - (sc.legalBalls > 0 ? 1 : 0))
    : 1;

  const completedOvers = sc ? Math.floor(sc.legalBalls / 6) : 0;
  const nextOpenOver = sc && sc.currentOverStarted ? completedOvers + 2 : completedOvers + 1;
  const hasOpenOver = Boolean(
    match && match.status !== 'completed' && nextOpenOver <= match.oversPerInnings,
  );

  const ballsLeft = match && sc ? Math.max(0, match.oversPerInnings * 6 - sc.legalBalls) : 0;
  const runsNeeded = match && sc && match.target !== null ? Math.max(0, match.target - sc.runs) : null;
  const isCrunchTime = Boolean(
    match &&
      sc &&
      match.status === 'live' &&
      ((runsNeeded !== null && ballsLeft <= 12 && runsNeeded <= 24) || sc.wickets >= 7),
  );

  const projected =
    match && sc && sc.legalBalls >= 3 ? Math.round(sc.runRate * match.oversPerInnings) : null;
  const requiredRR =
    match && sc && match.target !== null && ballsLeft > 0
      ? Number((((runsNeeded ?? 0) * 6) / ballsLeft).toFixed(2))
      : null;
  const maxRateScale = Math.max(12, (sc?.runRate ?? 0) * 1.25, (requiredRR ?? 0) * 1.25);
  const paceDelta = requiredRR !== null && sc ? Number((sc.runRate - requiredRR).toFixed(2)) : null;

  const ringR = 17;
  const ringC = 2 * Math.PI * ringR;
  const ringOffset = ringC * (1 - Math.min(1, legalInOver / 6));

  const cycleBalls = match
    ? balls
        .filter((b) => b.matchCycle === match.matchCycle && b.innings === match.currentInnings)
        .sort((a, b) => a.seq - b.seq)
    : [];

  let runningRuns = 0;
  let runningWkts = 0;
  const scrubEntries = cycleBalls.map((b, idx) => {
    runningRuns += b.totalRuns;
    if (b.isWicket) runningWkts = Math.min(10, runningWkts + 1);
    const prev = idx > 0 ? cycleBalls[idx - 1] ?? null : null;
    const isNewOver = prev !== null && b.over > prev.over;
    return { ball: b, runs: runningRuns, wkts: runningWkts, isNewOver };
  });

  // Real last-6-ball momentum pulse (grounded strictly in stored balls)
  const lastSix = cycleBalls.slice(-6);
  const lastSixRuns = lastSix.reduce((s, b) => s + b.totalRuns, 0);
  const lastSixWkts = lastSix.filter((b) => b.isWicket).length;

  // Live unbroken partnership since the last wicket
  let partRuns = 0;
  let partBalls = 0;
  for (let i = cycleBalls.length - 1; i >= 0; i -= 1) {
    const b = cycleBalls[i]!;
    if (b.isWicket) break;
    partRuns += b.totalRuns;
    if (b.isLegal) partBalls += 1;
  }

  // Real milestone watch on striker
  const strikerLine = activeBatters[0] ?? null;
  const milestoneMsg = strikerLine
    ? strikerLine.runs >= 18 && strikerLine.runs < 25
      ? `${strikerLine.name} ${25 - strikerLine.runs} from 25`
      : strikerLine.runs >= 42 && strikerLine.runs < 50
        ? `${strikerLine.name} ${50 - strikerLine.runs} from 50`
        : null
    : null;

  // Deterministic top-impact player on match completion
  const topImpact =
    match?.status === 'completed' && sc
      ? (() => {
          const score = new Map<string, { runs: number; wkts: number; balls: number }>();
          for (const b of sc.batters) {
            score.set(b.name, { runs: b.runs, wkts: 0, balls: b.balls });
          }
          for (const bw of sc.bowlers) {
            const cur = score.get(bw.name) ?? { runs: 0, wkts: 0, balls: 0 };
            cur.wkts += bw.wickets;
            score.set(bw.name, cur);
          }
          let best: { name: string; runs: number; wkts: number; pts: number } | null = null;
          for (const [name, v] of score.entries()) {
            const pts = v.runs + v.wkts * 20;
            if (!best || pts > best.pts) best = { name, runs: v.runs, wkts: v.wkts, pts };
          }
          return best;
        })()
      : null;

  // Real bowler spell dots count & batter hot-streak (2+ consecutive boundaries)
  const isFreeHit = Boolean(latestBall && latestBall.extraType === 'no_ball' && match?.status === 'live');
  const bowlerDots = currentBowler
    ? cycleBalls.filter((b) => b.bowler === currentBowler.name && b.isLegal && b.totalRuns === 0).length
    : 0;
  const hotBatters = new Set<string>();
  for (const b of activeBatters) {
    const lastTwo = cycleBalls
      .filter((x) => x.striker === b.name && x.extraType !== 'wide')
      .slice(-2);
    if (lastTwo.length === 2 && lastTwo.every((x) => x.runsBatter >= 4)) {
      hotBatters.add(b.name);
    }
  }

  const totalFours = sc ? sc.batters.reduce((s, b) => s + b.fours, 0) : 0;
  const totalSixes = sc ? sc.batters.reduce((s, b) => s + b.sixes, 0) : 0;

  // Real current Batter vs Bowler Head-to-Head from this match's stored balls
  const h2hBalls =
    strikerLine && currentBowler
      ? cycleBalls.filter(
          (b) => b.striker === strikerLine.name && b.bowler === currentBowler.name && b.extraType !== 'wide',
        )
      : [];
  const h2hRuns = h2hBalls.reduce((s, b) => s + b.runsBatter, 0);
  const h2hFours = h2hBalls.filter((b) => b.runsBatter === 4).length;
  const h2hSixes = h2hBalls.filter((b) => b.runsBatter === 6).length;
  const h2hOuts = h2hBalls.filter((b) => b.isWicket).length;

  // 3-Pace Honest Score Projection (pure cricket run-rate math, zero fake ML)
  const oversRemaining = match && sc ? Math.max(0, match.oversPerInnings - sc.legalBalls / 6) : 0;
  const projPar = sc ? Math.round(sc.runs + oversRemaining * 8) : 0;
  const projBlitz = sc ? Math.round(sc.runs + oversRemaining * 12) : 0;
  const projCurr = projected ?? (sc ? Math.round(sc.runs + oversRemaining * sc.runRate) : 0);

  const tickerBalls = [...cycleBalls].reverse().slice(0, 3);

  const overChapters = match
    ? Array.from({ length: match.oversPerInnings }).map((_, i) => {
        const ovNum = i + 1;
        const summary = sc?.oversSummary.find((o) => o.over === ovNum);
        const ovBalls = cycleBalls.filter((b) => b.over === ovNum);
        const lastSeq = ovBalls[ovBalls.length - 1]?.seq ?? null;
        const state: 'done' | 'live' | 'next' = summary?.isComplete
          ? 'done'
          : ovBalls.length > 0
            ? 'live'
            : 'next';
        return { ovNum, summary, lastSeq, state };
      })
    : [];

  const hoveredEntry = hoveredIdx !== null ? scrubEntries[hoveredIdx] ?? null : null;
  const liveBallToken = latestBall ? toRibbonBall(latestBall) : null;

  const statusLabel =
    connection === 'live'
      ? `Live #${lastSeq}`
      : connection === 'replaying'
        ? `Sync #${lastSeq}`
        : connection === 'connecting'
          ? 'Connecting'
          : `Offline #${lastSeq}`;

  return (
    <section
      className={`cine-stage${isCrunchTime ? ' cine-stage--crunch' : ''}`}
      aria-label="Live broadcast match stage"
    >
      {/* Living slow-drifting cinema stadium camera */}
      <img
        src="/stadium-hero.jpg"
        alt="Floodlit cricket stadium outfield at twilight"
        className="cine-photo cine-photo--alive"
        loading="eager"
        decoding="async"
      />
      {/* Subtle warm atmospheric floodlight glow anchored to the stadium towers */}
      <div className="floodlight-haze" aria-hidden="true" />
      <div className="cine-scrim" aria-hidden="true" />
      <div className={`stage-mood${flash ? ` stage-mood--${flash.kind}` : ''}`} aria-hidden="true" />

      {/* Bottom-to-Top Rising Outcome Curtain Overlay over the background image */}
      {flash ? (
        <div
          key={`curtain-${flash.seq}`}
          className={`outcome-curtain outcome-curtain--${flash.kind}`}
          role="status"
          aria-live="assertive"
        >
          <span
            className={`outcome-curtain-word${
              flash.kind === 'wicket' ? ' outcome-curtain-word--wicket' : ''
            }`}
          >
            {flash.tag}
          </span>
          <span className="outcome-curtain-detail">{flash.detail}</span>
          <span className="outcome-curtain-sub mono">{flash.subline}</span>
        </div>
      ) : null}

      <div className="cine-inner">
        {/* Whisper Top Chrome — zero overlap in Theater or Split mode */}
        <header className="wall-topbar">
          <div className="wall-brand-group">
            <div className="wall-brand">
              <StumpsMark />
              <span className="wall-wordmark">Krikbuzz</span>
            </div>

            <div className="wall-matches" role="tablist" aria-label="Matches">
              {matches.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  role="tab"
                  aria-selected={activeMatchId === m.id}
                  className={`wall-match-btn${activeMatchId === m.id ? ' wall-match-btn--active' : ''}`}
                  onClick={() => onSelectMatch(m.id)}
                >
                  <span className={`wall-dot${m.live ? ' wall-dot--live' : ''}`} aria-hidden="true" />
                  <span>{m.teams}</span>
                  <span className="wall-match-score mono">{m.score}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="wall-controls">
            <button
              type="button"
              className={`wall-icon-btn${radioEnabled ? ' wall-icon-btn--on' : ''}`}
              onClick={onToggleRadio}
              aria-label={radioEnabled ? 'Stop live radio commentary' : 'Start live radio commentary'}
              aria-pressed={radioEnabled}
              title="Live radio voice (R)"
            >
              {radioEnabled ? <Mic size={15} strokeWidth={1.6} /> : <MicOff size={15} strokeWidth={1.6} />}
            </button>
            <button
              type="button"
              className={`wall-icon-btn${soundEnabled ? ' wall-icon-btn--on' : ''}`}
              onClick={onToggleSound}
              aria-label={soundEnabled ? 'Mute stadium audio' : 'Enable stadium audio'}
              aria-pressed={soundEnabled}
              title="Stadium audio & crowd (M)"
            >
              {soundEnabled ? <Volume2 size={15} strokeWidth={1.6} /> : <VolumeX size={15} strokeWidth={1.6} />}
            </button>
            <button
              type="button"
              className={`wall-icon-btn${pushSubscribed ? ' wall-icon-btn--on' : ''}`}
              onClick={onEnablePush}
              aria-label="Enable wicket alerts"
              title="Wicket push alerts"
            >
              {pushSubscribed ? <Bell size={15} strokeWidth={1.6} /> : <BellOff size={15} strokeWidth={1.6} />}
            </button>
            <button
              type="button"
              className="wall-icon-btn"
              onClick={onShareScore}
              aria-label="Copy live score snapshot"
              title="Copy score snapshot"
            >
              <Share2 size={15} strokeWidth={1.6} />
            </button>
            {pipSupported ? (
              <button
                type="button"
                className={`wall-icon-btn${pipActive ? ' wall-icon-btn--on' : ''}`}
                onClick={onTogglePiP}
                aria-label={pipActive ? 'Close floating mini score' : 'Pop out floating mini score'}
                aria-pressed={pipActive}
                title="Floating mini score (PiP)"
              >
                <PictureInPicture2 size={15} strokeWidth={1.6} />
              </button>
            ) : null}
            <button
              type="button"
              className="wall-icon-btn"
              onClick={onOpenShortcuts}
              aria-label="Keyboard shortcuts"
              title="Keyboard shortcuts (?)"
            >
              <Keyboard size={15} strokeWidth={1.6} />
            </button>
            <button
              type="button"
              className="wall-icon-btn"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Switch press box to daylight' : 'Switch press box to night'}
              title="Toggle press box theme (T)"
            >
              {theme === 'dark' ? <Sun size={15} strokeWidth={1.6} /> : <Moon size={15} strokeWidth={1.6} />}
            </button>
            {user?.role === 'admin' ? (
              <button
                type="button"
                className="wall-icon-btn"
                onClick={onOpenAdmin}
                aria-label="Open admin controls"
                title="Admin controls"
              >
                <SlidersHorizontal size={15} strokeWidth={1.6} />
              </button>
            ) : null}
            {user ? (
              <button type="button" className="wall-user-btn" onClick={onLogout} title={`Sign out (${user.name})`}>
                <LogOut size={13} strokeWidth={1.6} />
                <span className="wall-user-name">{user.name}</span>
              </button>
            ) : (
              <button type="button" className="wall-user-btn wall-user-btn--cta" onClick={onOpenAuth}>
                <User size={13} strokeWidth={1.6} />
                <span>Sign in</span>
              </button>
            )}
            {/* Inline Theater / Press Box Toggle (ZERO overlap!) */}
            <button
              type="button"
              className={`wall-user-btn wall-theater-btn${cinemaMode ? ' wall-user-btn--active' : ''}`}
              onClick={onToggleCinema}
              aria-label={cinemaMode ? 'Open press box' : 'Expand theater mode'}
              title="Toggle theater mode (F)"
            >
              {cinemaMode ? (
                <>
                  <PanelRightOpen size={13} strokeWidth={1.6} aria-hidden="true" />
                  <span>Press box</span>
                </>
              ) : (
                <Maximize2 size={13} strokeWidth={1.6} aria-hidden="true" />
              )}
            </button>
          </div>
        </header>

        {/* Open Sky Hero Zone */}
        {loading && !match ? (
          <div className="cine-sky">
            <div className="skeleton" style={{ width: '22%', opacity: 0.2 }} />
            <div className="skeleton" style={{ width: '44%', height: 108, opacity: 0.18 }} />
          </div>
        ) : match && sc ? (
          <>
            <div className="cine-sky-row">
              <div className="cine-sky">
                <div className="wall-meta-line" role="status" aria-live="polite">
                  <span className={`wall-conn${connection === 'live' ? ' wall-conn--live' : connection === 'offline' ? ' wall-conn--err' : ''}`}>
                    {connection === 'live' ? (
                      <Wifi size={12} strokeWidth={1.8} aria-hidden="true" />
                    ) : connection === 'offline' ? (
                      <WifiOff size={12} strokeWidth={1.8} aria-hidden="true" />
                    ) : (
                      <RefreshCw size={12} strokeWidth={1.8} aria-hidden="true" />
                    )}
                    <span key={lastSeq} className="mono seq-tick">{statusLabel}</span>
                  </span>
                  {isFreeHit ? <span className="free-hit-tag">Free hit</span> : null}
                  {radioEnabled ? <span className="on-air-tag">On air</span> : null}
                  {isCrunchTime ? <span className="crunch-tag">Crunch time</span> : null}
                  <span>Innings {match.currentInnings} of 2</span>
                  <span className="mono">{match.oversPerInnings} ov</span>
                </div>

                <div className="cine-score-block" aria-live="polite" aria-atomic="true">
                  <div className="cine-team-col">
                    <span className="cine-team">{sc.battingTeam}</span>
                    <span className="cine-vs">vs {sc.bowlingTeam}</span>
                  </div>
                  <span
                    key={flash ? `score-${flash.seq}` : 'score-idle'}
                    className={`cine-runs${
                      flash?.kind === 'wicket'
                        ? ' score-jolt-wkt'
                        : flash?.kind === 'four' || flash?.kind === 'six'
                          ? ' score-pop-bnd'
                          : ''
                    }`}
                  >
                    {animatedRuns}
                    <span className="cine-slash">/</span>
                    {sc.wickets}
                  </span>
                  <span className="cine-overs mono">({sc.overs})</span>
                </div>

                {match.resultText ? (
                  <div className="match-end-line">
                    <p className="wall-situation wall-situation--accent">{match.resultText}</p>
                    {topImpact ? (
                      <p className="meta-text" style={{ color: 'var(--color-stage-ink-2)', margin: '4px 0 0 0' }}>
                        Top impact: <strong style={{ color: 'var(--color-stage-ink)' }}>{topImpact.name}</strong>{' '}
                        <span className="mono">
                          ({topImpact.runs}r{topImpact.wkts > 0 ? `, ${topImpact.wkts}w` : ''})
                        </span>
                      </p>
                    ) : null}
                  </div>
                ) : match.target !== null ? (
                  <div className="wall-chase">
                    <p className="wall-situation">
                      Need <strong className="mono">{runsNeeded}</strong> from{' '}
                      <strong className="mono">{ballsLeft}</strong> balls, target{' '}
                      <strong className="mono">{match.target}</strong>
                    </p>
                    {requiredRR !== null && match.status === 'live' ? (
                      <div className="chase-bar-wrap" aria-label={`Current run rate ${sc.runRate.toFixed(2)} versus required ${requiredRR.toFixed(2)}`}>
                        <div className="chase-bar-track">
                          <span
                            className="chase-marker-lane"
                            style={{ transform: `translateX(${Math.min(96, (requiredRR / maxRateScale) * 100)}%)` }}
                          >
                            <span className="chase-marker-dot chase-marker-dot--req" title={`Required rate ${requiredRR.toFixed(2)}`} />
                          </span>
                          <span
                            className="chase-marker-lane"
                            style={{ transform: `translateX(${Math.min(96, (sc.runRate / maxRateScale) * 100)}%)` }}
                          >
                            <span className="chase-marker-dot chase-marker-dot--cur" title={`Current rate ${sc.runRate.toFixed(2)}`} />
                          </span>
                        </div>
                        <div className="chase-legend mono">
                          <span className="chase-leg-item">
                            <span className="chase-dot chase-dot--cur" /> CRR {sc.runRate.toFixed(2)}
                          </span>
                          <span className="chase-leg-item">
                            <span className="chase-dot chase-dot--req" /> RRR {requiredRR.toFixed(2)}
                          </span>
                          {paceDelta !== null ? (
                            <span className={paceDelta >= 0 ? 'pace-ahead' : 'pace-behind'}>
                              {paceDelta >= 0 ? `+${paceDelta.toFixed(2)}` : paceDelta.toFixed(2)}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    ) : null}
                  </div>
                ) : match.status === 'innings_break' ? (
                  <p className="wall-situation wall-situation--accent">
                    Innings break. Second innings resumes shortly.
                  </p>
                ) : (
                  <p className="wall-situation">
                    Run rate <strong className="mono">{sc.runRate.toFixed(2)}</strong>
                    {projected !== null ? (
                      <>
                        {' · '}Projected <strong className="mono">{projected}</strong>
                      </>
                    ) : null}
                    {' · '}Extras <strong className="mono">{sc.extras.total}</strong>
                  </p>
                )}

                {overRecap && !flash ? (
                  <div className="over-recap-card" role="status">
                    <span className="over-recap-head mono">Over {overRecap.over} complete</span>
                    <span className="over-recap-val">
                      {overRecap.runs} {overRecap.runs === 1 ? 'run' : 'runs'}
                      {overRecap.wickets > 0 ? `, ${overRecap.wickets} wkt` : ''} from {overRecap.bowler}
                    </span>
                  </div>
                ) : latestBall && liveBallToken ? (
                  <button
                    type="button"
                    className="cine-subtitle"
                    onClick={() => onSelectBall(latestBall.seq)}
                  >
                    <span className={`feed-orb feed-orb--${liveBallToken.outcome}`}>{liveBallToken.label}</span>
                    <span key={`${latestBall.seq}-${latestBall.commentarySource}`} className="commentary-morph cine-subtitle-copy">
                      <span className="cine-subtitle-text">{cleanSubtitle(latestBall)}</span>
                      <span className="cine-subtitle-meta mono">
                        {latestBall.over - 1}.{latestBall.ballInOver} {latestBall.bowler} to {latestBall.striker}
                        {latestBall.commentarySource === 'gemini'
                          ? ' · Gemini'
                          : latestBall.commentarySource === 'groq'
                            ? ' · Groq'
                            : ''}
                      </span>
                    </span>
                  </button>
                ) : null}
              </div>

              {/* Whisper Live Match Pulse in Open Right Sky */}
              {lastSix.length > 0 && stageMode === 'live' ? (
                <div className="sky-pulse" aria-label="Live match pulse">
                  <span className="sky-pulse-kicker">Last {lastSix.length} balls</span>
                  <span className="sky-pulse-val mono">
                    {lastSixRuns}r / {lastSixWkts}w
                  </span>
                  {milestoneMsg ? (
                    <span className="sky-pulse-sub">{milestoneMsg}</span>
                  ) : strikerLine && strikerLine.balls > 0 ? (
                    <span className="sky-pulse-sub mono">
                      {strikerLine.name} SR {strikerLine.strikeRate.toFixed(0)}
                    </span>
                  ) : null}
                </div>
              ) : null}
            </div>

            {/* Flexible Open Stadium Space */}
            <div className="cine-mid-panel">
              {stageMode === 'momentum' ? (
                <div className="cine-overlay-band view-enter">
                  <MomentumWorm match={match} balls={balls} onStage onSelectBall={onSelectBall} />
                </div>
              ) : stageMode === 'duel' ? (
                <div className="cine-overlay-band view-enter" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div className="cine-duel-band">
                    <div className="cine-duel-stat">
                      <span className="cine-duel-lbl">Partnership</span>
                      <strong className="cine-duel-val">
                        {partRuns} <span>({partBalls})</span>
                      </strong>
                    </div>
                    <div className="cine-duel-stat">
                      <span className="cine-duel-lbl">Boundaries</span>
                      <strong className="cine-duel-val">
                        {totalFours} <span>4s</span> {totalSixes} <span>6s</span>
                      </strong>
                    </div>
                    <div className="cine-duel-stat">
                      <span className="cine-duel-lbl">
                        {match.target !== null ? 'Target pace' : 'Projected (CRR / 8 / 12)'}
                      </span>
                      <strong className="cine-duel-val">
                        {match.target !== null
                          ? `${projCurr}`
                          : `${projCurr} / ${projPar} / ${projBlitz}`}
                        <span>{match.target !== null ? ` vs ${match.target}` : ''}</span>
                      </strong>
                    </div>
                    <div className="cine-duel-stat">
                      <span className="cine-duel-lbl">
                        {strikerLine && currentBowler ? `${strikerLine.name} vs ${currentBowler.name}` : 'Matchup'}
                      </span>
                      <strong className="cine-duel-val">
                        {h2hBalls.length > 0 ? (
                          <>
                            {h2hRuns} <span>({h2hBalls.length}b · {h2hFours}x4 {h2hSixes}x6{h2hOuts > 0 ? ` · ${h2hOuts}W` : ''})</span>
                          </>
                        ) : (
                          <span>Yet to face</span>
                        )}
                      </strong>
                    </div>
                  </div>
                </div>
              ) : null}
            </div>

            {/* Seamless Architectural Lower-Third Broadcast Deck */}
            <div className="lower-third">
              <div className="lt-mode-strip">
                <div className="lt-modes" role="tablist" aria-label="Broadcast stage mode">
                  {(
                    [
                      ['live', 'Live'],
                      ['momentum', 'Momentum'],
                      ['duel', 'Summary'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={stageMode === id}
                      className={`lt-mode-btn${stageMode === id ? ' lt-mode-btn--active' : ''}`}
                      onClick={() => setStageMode(id)}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {/* Inline One-Click Over Prediction right on the Broadcast Stage! */}
                {hasOpenOver && match ? (
                  <div className="lt-inline-predict" role="group" aria-label={`Quick predict Over ${nextOpenOver}`}>
                    {lockedNextBucket ? (
                      <span className="lt-picked mono">
                        Ov {nextOpenOver} locked: {lockedNextBucket}
                      </span>
                    ) : (
                      <>
                        <span className="lt-pred-lbl mono">Call Ov {nextOpenOver}:</span>
                        {(['0-5', '6-10', '11+'] as const).map((bucket) => (
                          <button
                            key={bucket}
                            type="button"
                            disabled={predictBusy}
                            className="lt-pred-btn mono"
                            onClick={() => onQuickPredict(match.currentInnings, nextOpenOver, bucket)}
                          >
                            {bucket}
                          </button>
                        ))}
                      </>
                    )}
                  </div>
                ) : null}

                <div className="lt-overs" role="group" aria-label="Over chapters">
                  {overChapters.map((ch) => (
                    <button
                      key={ch.ovNum}
                      type="button"
                      disabled={!ch.lastSeq}
                      className={`lt-over-btn${ch.state === 'live' ? ' lt-over-btn--live' : ''}`}
                      onClick={() => {
                        if (ch.lastSeq) onSelectBall(ch.lastSeq);
                      }}
                    >
                      <span className="mono">O{ch.ovNum}</span>
                      <strong className="mono">
                        {ch.summary
                          ? `${ch.summary.runs}${ch.summary.wickets > 0 ? `/${ch.summary.wickets}W` : ''}`
                          : ch.state === 'live'
                            ? '•'
                            : '-'}
                      </strong>
                    </button>
                  ))}
                </div>
              </div>

              <div className="lt-columns">
                <div className="lt-col">
                  {activeBatters.map((b, i) => (
                    <div key={b.name} className="lt-row">
                      <span className={i === 0 ? 'lt-name' : 'lt-muted'} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <span>
                          {b.name}
                          {i === 0 ? '*' : ''}
                        </span>
                        {hotBatters.has(b.name) ? (
                          <span className="hot-tag">Streak</span>
                        ) : null}
                      </span>
                      <span className="mono lt-fig">
                        {b.runs} <span className="lt-muted">({b.balls})</span>
                      </span>
                    </div>
                  ))}
                  {activeBatters.length === 1 && sc.wickets < 10 && match.status !== 'completed' ? (
                    <div className="lt-row">
                      <span className="lt-muted">Next batter</span>
                      <span className="lt-muted">to face</span>
                    </div>
                  ) : null}
                </div>

                <div className="lt-col">
                  {currentBowler ? (
                    <div className="lt-row">
                      <span style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.25 }}>
                        <span className="lt-name">{currentBowler.name}</span>
                        <span className="lt-micro mono">
                          {bowlerDots} dot{bowlerDots === 1 ? '' : 's'} · eco {currentBowler.economy.toFixed(2)}
                        </span>
                      </span>
                      <span className="mono lt-fig" style={{ color: 'var(--color-six-light)' }}>
                        {currentBowler.wickets}/{currentBowler.runsConceded} ({currentBowler.overs})
                      </span>
                    </div>
                  ) : null}
                  {partBalls > 0 || partRuns > 0 ? (
                    <div className="lt-row">
                      <span className="lt-muted">Partnership</span>
                      <span className="mono lt-fig">
                        {partRuns} <span className="lt-muted">({partBalls})</span>
                      </span>
                    </div>
                  ) : null}
                </div>

                <div className="lt-col lt-col--over">
                  <svg width="40" height="40" viewBox="0 0 40 40" aria-label={`Over ${displayOverNum}`}>
                    <circle cx="20" cy="20" r={ringR} fill="none" stroke="rgba(245,246,243,0.18)" strokeWidth="2.5" />
                    <circle
                      cx="20"
                      cy="20"
                      r={ringR}
                      fill="none"
                      stroke="var(--color-six-light)"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeDasharray={ringC}
                      strokeDashoffset={ringOffset}
                      transform="rotate(-90 20 20)"
                      style={{ transition: 'stroke-dashoffset 320ms var(--ease-out)' }}
                    />
                    <text x="20" y="17" textAnchor="middle" fontSize="6" fontWeight="600" fill="var(--color-stage-muted)" fontFamily="var(--font-mono)">
                      OV
                    </text>
                    <text x="20" y="28" textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--color-stage-ink)" fontFamily="var(--font-mono)">
                      {displayOverNum}
                    </text>
                  </svg>
                  <div className="sphere-row" aria-label="Current over deliveries">
                    {sc.currentOverBalls.map((b) => (
                      <span key={b.seq} className={`ball-sphere sphere-enter ball-sphere--${b.outcome}`} title={`Delivery #${b.seq}`}>
                        {b.label}
                      </span>
                    ))}
                    {Array.from({ length: emptySlots }).map((_, idx) => (
                      <span key={`empty-${idx}`} className="ball-sphere ball-sphere--empty" aria-hidden="true">
                        ·
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              {cinemaMode && tickerBalls.length > 0 ? (
                <div className="lt-ticker" aria-label="Recent deliveries ticker">
                  {tickerBalls.map((b) => {
                    const tok = toRibbonBall(b);
                    return (
                      <span key={b.seq} className="lt-ticker-item">
                        <span className="mono lt-muted">{b.over - 1}.{b.ballInOver}</span>
                        <strong className="mono">{tok.label}</strong>
                        <span className="lt-ticker-copy">{cleanSubtitle(b)}</span>
                      </span>
                    );
                  })}
                </div>
              ) : null}

              <div className="scrubber-bar lt-scrubber">
                <div className="scrubber-dots" role="group" aria-label="Innings delivery scrubber">
                  {scrubEntries.length === 0 ? (
                    <span className="stage-context">Waiting for first delivery</span>
                  ) : (
                    scrubEntries.map((entry, idx) => {
                      const { ball: b, runs, wkts, isNewOver } = entry;
                      const token = toRibbonBall(b);
                      return (
                        <span key={b.seq} className="scrub-unit">
                          {isNewOver ? <span className="scrub-divider" aria-hidden="true" /> : null}
                          <button
                            type="button"
                            className={`scrub-pip scrub-pip--${token.outcome}${hoveredIdx === idx ? ' scrub-pip--active' : ''}`}
                            title={`Ov ${b.over - 1}.${b.ballInOver} · ${sc.battingTeam} ${runs}/${wkts} · ${b.striker}: ${token.label}`}
                            aria-label={`Jump to delivery ${b.over - 1}.${b.ballInOver}, score ${runs} for ${wkts}`}
                            onMouseEnter={() => setHoveredIdx(idx)}
                            onMouseLeave={() => setHoveredIdx(null)}
                            onFocus={() => setHoveredIdx(idx)}
                            onBlur={() => setHoveredIdx(null)}
                            onClick={() => onSelectBall(b.seq)}
                            onKeyDown={(e) => {
                              if (e.key === 'ArrowRight' && idx < scrubEntries.length - 1) {
                                setHoveredIdx(idx + 1);
                                (e.currentTarget.parentElement?.nextElementSibling?.querySelector('button') as HTMLButtonElement | null)?.focus();
                              } else if (e.key === 'ArrowLeft' && idx > 0) {
                                setHoveredIdx(idx - 1);
                                (e.currentTarget.parentElement?.previousElementSibling?.querySelector('button') as HTMLButtonElement | null)?.focus();
                              }
                            }}
                          />
                        </span>
                      );
                    })
                  )}
                </div>
                <span className={`mono scrub-readout${hoveredEntry ? ' scrub-readout--live' : ''}`}>
                  {hoveredEntry
                    ? `Ov ${hoveredEntry.ball.over - 1}.${hoveredEntry.ball.ballInOver} · ${sc.battingTeam} ${hoveredEntry.runs}/${hoveredEntry.wkts} · ${toRibbonBall(hoveredEntry.ball).label} · ${hoveredEntry.ball.striker}`
                    : `${scrubEntries.length} balls · scrub to jump`}
                </span>
              </div>

              {offlineSavedAt ? (
                <div className="banner banner--warn" role="status">
                  <span>Offline snapshot saved at {new Date(offlineSavedAt).toLocaleTimeString()}</span>
                </div>
              ) : null}
            </div>
          </>
        ) : null}
      </div>
    </section>
  );
}
