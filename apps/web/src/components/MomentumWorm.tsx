'use client';

import { useState } from 'react';
import type { BallEvent, MatchSummary } from '@krikbuzz/shared';

interface MomentumWormProps {
  match: MatchSummary;
  balls: BallEvent[];
  onStage?: boolean;
  onSelectBall?: (seq: number) => void;
}

/**
 * Interactive SVG Match Momentum Worm (100% grounded in real stored deliveries).
 * Supports both Press Box (`onStage=false`) and direct Stadium Glass (`onStage=true`).
 */
export function MomentumWorm({ match, balls, onStage = false, onSelectBall }: MomentumWormProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const cycleBalls = balls
    .filter((b) => b.matchCycle === match.matchCycle && b.innings === match.currentInnings)
    .sort((a, b) => a.seq - b.seq);

  if (cycleBalls.length === 0) {
    return (
      <p
        className="meta-text"
        style={{
          margin: '8px 0 0 0',
          color: onStage ? 'var(--color-stage-ink-2)' : undefined,
        }}
      >
        Momentum curve draws live as deliveries arrive.
      </p>
    );
  }

  const maxLegal = Math.max(6, match.oversPerInnings * 6);
  let cumRuns = 0;
  let legalCount = 0;

  const points: Array<{
    x: number;
    y: number;
    runs: number;
    legal: number;
    ball: BallEvent;
  }> = [];

  const maxY = Math.max(
    24,
    match.target ?? 0,
    cycleBalls.reduce((s, b) => s + b.totalRuns, 0) + 6,
  );

  const W = 380;
  const H = onStage ? 108 : 136;
  const PAD_L = 28;
  const PAD_R = 10;
  const PAD_T = 12;
  const PAD_B = 20;
  const plotW = W - PAD_L - PAD_R;
  const plotH = H - PAD_T - PAD_B;

  const strokeColor = onStage ? 'var(--color-stage-worm)' : 'var(--color-accent)';
  const gridColor = onStage ? 'var(--color-stage-rim)' : 'var(--color-rule)';
  const labelColor = onStage ? 'var(--color-stage-muted)' : 'var(--color-muted)';
  const metaColor = onStage ? 'var(--color-stage-ink-2)' : undefined;
  const sixColor = onStage ? 'var(--color-six-light)' : 'var(--color-six)';
  const fourColor = onStage ? 'var(--color-four-light)' : 'var(--color-four)';
  const wktColor = onStage ? 'var(--color-wicket-light)' : 'var(--color-wicket)';
  const dotRing = onStage ? 'var(--color-stage)' : 'var(--color-paper-2)';

  const xAt = (legal: number) => PAD_L + (Math.min(maxLegal, legal) / maxLegal) * plotW;
  const yAt = (runs: number) => PAD_T + plotH - (Math.min(maxY, runs) / maxY) * plotH;

  for (const ball of cycleBalls) {
    cumRuns += ball.totalRuns;
    if (ball.isLegal) legalCount += 1;
    points.push({
      x: xAt(legalCount),
      y: yAt(cumRuns),
      runs: cumRuns,
      legal: legalCount,
      ball,
    });
  }

  const linePath = [`M ${PAD_L} ${yAt(0)}`, ...points.map((p) => `L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)].join(
    ' ',
  );
  const lastPt = points[points.length - 1]!;
  const areaPath = `${linePath} L ${lastPt.x.toFixed(1)} ${yAt(0)} L ${PAD_L} ${yAt(0)} Z`;
  const hovered = hoverIdx !== null ? points[hoverIdx] : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
        <span className="meta-text" style={{ color: metaColor }}>
          {hovered
            ? `Ov ${hovered.ball.over - 1}.${hovered.ball.ballInOver} · ${hovered.runs} runs (${hovered.ball.striker})`
            : `Innings ${match.currentInnings} momentum`}
        </span>
        <span className="meta-text mono" style={{ color: metaColor }}>
          {match.target ? `Target ${match.target}` : `Proj. ${Math.round(match.scorecard.runRate * match.oversPerInnings)}`}
        </span>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        width="100%"
        height={H}
        role="img"
        aria-label="Match momentum worm chart showing cumulative runs and key events"
        style={{ display: 'block' }}
      >
        <defs>
          <linearGradient id={onStage ? 'wormFadeStage' : 'wormFade'} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={strokeColor} stopOpacity={onStage ? '0.32' : '0.22'} />
            <stop offset="100%" stopColor={strokeColor} stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Horizontal hairline grid */}
        {[0, 0.5, 1].map((f) => {
          const val = Math.round(f * maxY);
          const y = yAt(val);
          return (
            <g key={f}>
              <line x1={PAD_L} y1={y} x2={W - PAD_R} y2={y} stroke={gridColor} strokeWidth="1" />
              <text
                x={PAD_L - 6}
                y={y + 3}
                textAnchor="end"
                fontSize="9.5"
                fill={labelColor}
                fontFamily="var(--font-mono)"
              >
                {val}
              </text>
            </g>
          );
        })}

        {/* Over ticks on X axis */}
        {Array.from({ length: match.oversPerInnings + 1 }).map((_, ov) => {
          const x = xAt(ov * 6);
          return (
            <text
              key={ov}
              x={x}
              y={H - 5}
              textAnchor="middle"
              fontSize="9.5"
              fill={labelColor}
              fontFamily="var(--font-mono)"
            >
              {ov === 0 ? '0' : `${ov}`}
            </text>
          );
        })}

        {/* Target chase pace line (Innings 2 only) */}
        {match.target ? (
          <line
            x1={PAD_L}
            y1={yAt(0)}
            x2={xAt(maxLegal)}
            y2={yAt(match.target)}
            stroke={sixColor}
            strokeWidth="1.25"
            strokeDasharray="4 4"
            opacity="0.85"
          />
        ) : null}

        {/* Area fade + Worm stroke */}
        <path d={areaPath} fill={`url(#${onStage ? 'wormFadeStage' : 'wormFade'})`} />
        <path d={linePath} fill="none" stroke={strokeColor} strokeWidth={onStage ? '2.5' : '2.25'} strokeLinejoin="round" />

        {/* Key event pins (Wicket, Six, Four) */}
        {points.map((p, idx) => {
          const isW = p.ball.isWicket;
          const is6 = p.ball.runsBatter === 6;
          const is4 = p.ball.runsBatter === 4;
          const isHover = hoverIdx === idx;
          if (!isW && !is6 && !is4 && !isHover && idx !== points.length - 1) return null;

          const color = isW ? wktColor : is6 ? sixColor : is4 ? fourColor : strokeColor;
          const r = isW || is6 ? 4.2 : isHover ? 4 : 3;

          return (
            <circle
              key={p.ball.seq}
              cx={p.x}
              cy={p.y}
              r={r}
              fill={color}
              stroke={dotRing}
              strokeWidth="1.5"
              style={{ cursor: onSelectBall ? 'pointer' : 'default' }}
              onMouseEnter={() => setHoverIdx(idx)}
              onMouseLeave={() => setHoverIdx(null)}
              onClick={() => onSelectBall?.(p.ball.seq)}
            />
          );
        })}
      </svg>

      {!onStage ? (
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', fontSize: 11, color: 'var(--color-muted)' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <span style={{ width: 7, height: 7, borderRadius: 999, background: 'var(--color-wicket)' }} />
            Wicket
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <span style={{ width: 7, height: 7, borderRadius: 999, background: 'var(--color-six)' }} />
            Six
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <span style={{ width: 7, height: 7, borderRadius: 999, background: 'var(--color-four)' }} />
            Four
          </span>
        </div>
      ) : null}
    </div>
  );
}
