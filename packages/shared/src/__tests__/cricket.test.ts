import { describe, expect, it } from 'vitest';
import type { BallEvent } from '../schemas.js';
import { computeInningsScorecard, computeRunRate, formatOvers, toRibbonBall } from '../cricket.js';

function makeBall(overrides: Partial<BallEvent>): BallEvent {
  return {
    matchId: 'demo',
    matchCycle: 1,
    seq: 1,
    innings: 1,
    over: 1,
    ballInOver: 1,
    isLegal: true,
    runsBatter: 0,
    runsExtras: 0,
    totalRuns: 0,
    extraType: 'none',
    isWicket: false,
    wicketType: 'none',
    striker: 'R. Sharma',
    nonStriker: 'V. Kohli',
    bowler: 'M. Starc',
    commentary: null,
    commentarySource: 'deterministic',
    createdAt: '2026-12-21T08:00:00.000Z',
    ...overrides,
  };
}

describe('cricket math helpers', () => {
  it('formats overs strictly from legal balls', () => {
    expect(formatOvers(0)).toBe('0.0');
    expect(formatOvers(1)).toBe('0.1');
    expect(formatOvers(5)).toBe('0.5');
    expect(formatOvers(6)).toBe('1.0');
    expect(formatOvers(14)).toBe('2.2');
    expect(formatOvers(30)).toBe('5.0');
  });

  it('computes run rate safely including divide-by-zero', () => {
    expect(computeRunRate(0, 0)).toBe(0);
    expect(computeRunRate(4, 0)).toBe(0); // wide/no-ball before first legal delivery
    expect(computeRunRate(12, 6)).toBe(12);
    expect(computeRunRate(10, 4)).toBe(15);
    expect(computeRunRate(11, 7)).toBe(9.43);
  });

  it('excludes wides and no-balls from overs while adding runs and extras accurately', () => {
    const balls: BallEvent[] = [
      makeBall({ seq: 1, ballInOver: 0, isLegal: false, extraType: 'wide', runsExtras: 1, totalRuns: 1 }),
      makeBall({ seq: 2, ballInOver: 0, isLegal: false, extraType: 'no_ball', runsBatter: 4, runsExtras: 1, totalRuns: 5 }),
      makeBall({ seq: 3, ballInOver: 1, runsBatter: 6, totalRuns: 6 }),
      makeBall({ seq: 4, ballInOver: 2, extraType: 'bye', runsExtras: 2, totalRuns: 2 }),
      makeBall({ seq: 5, ballInOver: 3, extraType: 'leg_bye', runsExtras: 1, totalRuns: 1 }),
      makeBall({ seq: 6, ballInOver: 4, isWicket: true, wicketType: 'caught' }),
      makeBall({ seq: 7, ballInOver: 5, striker: 'S. Yadav', isWicket: true, wicketType: 'run_out' }),
      makeBall({ seq: 8, ballInOver: 6, striker: 'H. Pandya', runsBatter: 1, totalRuns: 1 }),
    ];

    const sc = computeInningsScorecard({
      innings: 1,
      battingTeam: 'IND',
      bowlingTeam: 'AUS',
      balls,
      oversPerInnings: 5,
    });

    expect(sc.runs).toBe(16);
    expect(sc.wickets).toBe(2);
    expect(sc.legalBalls).toBe(6);
    expect(sc.overs).toBe('1.0');
    expect(sc.runRate).toBe(16);
    expect(sc.extras).toEqual({ total: 5, wides: 1, noBalls: 1, byes: 2, legByes: 1 });

    // Batter: wide NOT faced, no-ball IS faced
    const rohit = sc.batters.find((b) => b.name === 'R. Sharma');
    expect(rohit?.runs).toBe(10);
    expect(rohit?.balls).toBe(5); // nb + 6 + bye + lb + wicket
    expect(rohit?.fours).toBe(1);
    expect(rohit?.sixes).toBe(1);
    expect(rohit?.isOut).toBe(true);
    expect(rohit?.dismissal).toBe('caught b M. Starc');

    // Bowler: excludes byes & leg-byes from runsConceded, excludes run_out from wickets
    const starc = sc.bowlers.find((bw) => bw.name === 'M. Starc');
    expect(starc?.overs).toBe('1.0');
    expect(starc?.runsConceded).toBe(13); // 16 total - 2 byes - 1 leg bye
    expect(starc?.wickets).toBe(1); // caught only, not run_out

    expect(sc.fallOfWickets).toHaveLength(2);
    expect(sc.fallOfWickets[0]?.overs).toBe('0.4');
    expect(sc.oversSummary[0]).toEqual({ over: 1, runs: 16, wickets: 2, legalBalls: 6, isComplete: true });
  });

  it('produces compact ribbon labels for each outcome type', () => {
    expect(toRibbonBall(makeBall({ extraType: 'wide', runsExtras: 1, isLegal: false })).label).toBe('Wd');
    expect(toRibbonBall(makeBall({ extraType: 'no_ball', runsBatter: 4, runsExtras: 1, isLegal: false })).label).toBe('Nb+4');
    expect(toRibbonBall(makeBall({ isWicket: true, wicketType: 'bowled' })).outcome).toBe('wicket');
    expect(toRibbonBall(makeBall({ runsBatter: 6 })).outcome).toBe('six');
    expect(toRibbonBall(makeBall({ runsBatter: 4 })).outcome).toBe('four');
    expect(toRibbonBall(makeBall({ runsBatter: 0 })).outcome).toBe('dot');
  });
});
