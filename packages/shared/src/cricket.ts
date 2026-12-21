import type {
  BallEvent,
  BatterLine,
  BowlerLine,
  FallOfWicket,
  InningsScorecard,
  OverSummary,
  RibbonBall,
} from './schemas.js';

/** Formats a legal-ball count into canonical cricket overs notation (e.g. 14 -> "2.2"). */
export function formatOvers(legalBalls: number): string {
  const safe = Math.max(0, Math.floor(legalBalls));
  const completed = Math.floor(safe / 6);
  const balls = safe % 6;
  return `${completed}.${balls}`;
}

/** Computes run rate rounded to 2 decimal places; guards divide-by-zero cleanly. */
export function computeRunRate(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return Number(((runs * 6) / legalBalls).toFixed(2));
}

/** Maps a delivery into a compact Over Ribbon token + semantic outcome class. */
export function toRibbonBall(ball: BallEvent): RibbonBall {
  if (ball.isWicket) {
    const prefix = ball.extraType === 'wide' ? 'Wd+' : ball.extraType === 'no_ball' ? 'Nb+' : '';
    return { seq: ball.seq, label: `${prefix}W`, outcome: 'wicket', isLegal: ball.isLegal };
  }
  if (ball.extraType === 'wide') {
    const extraLabel = ball.runsExtras > 1 ? `${ball.runsExtras}Wd` : 'Wd';
    return { seq: ball.seq, label: extraLabel, outcome: 'extra', isLegal: false };
  }
  if (ball.extraType === 'no_ball') {
    const extraRuns = ball.runsBatter > 0 ? `+${ball.runsBatter}` : '';
    return { seq: ball.seq, label: `Nb${extraRuns}`, outcome: 'extra', isLegal: false };
  }
  if (ball.extraType === 'bye') {
    return { seq: ball.seq, label: `${ball.runsExtras}b`, outcome: 'extra', isLegal: true };
  }
  if (ball.extraType === 'leg_bye') {
    return { seq: ball.seq, label: `${ball.runsExtras}lb`, outcome: 'extra', isLegal: true };
  }
  if (ball.runsBatter === 6) {
    return { seq: ball.seq, label: '6', outcome: 'six', isLegal: true };
  }
  if (ball.runsBatter === 4) {
    return { seq: ball.seq, label: '4', outcome: 'four', isLegal: true };
  }
  if (ball.runsBatter === 0) {
    return { seq: ball.seq, label: '0', outcome: 'dot', isLegal: true };
  }
  return { seq: ball.seq, label: String(ball.runsBatter), outcome: 'run', isLegal: true };
}

/**
 * Pure, deterministic cricket scorecard engine derived strictly from ordered ball events.
 * Counts overs on LEGAL deliveries only (excluding wides & no-balls).
 * Counts no-balls as balls faced by the batter; excludes wides from balls faced.
 * Excludes byes & leg-byes from bowler runs conceded; excludes run-outs from bowler wickets.
 */
export function computeInningsScorecard(params: {
  innings: 1 | 2;
  battingTeam: string;
  bowlingTeam: string;
  balls: BallEvent[];
  oversPerInnings: number;
}): InningsScorecard {
  const { innings, battingTeam, bowlingTeam, oversPerInnings } = params;
  const relevant = params.balls
    .filter((b) => b.innings === innings)
    .sort((a, b) => a.seq - b.seq);

  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  const extras = { total: 0, wides: 0, noBalls: 0, byes: 0, legByes: 0 };

  const batterMap = new Map<string, BatterLine>();
  const bowlerMap = new Map<string, BowlerLine>();
  const overMap = new Map<number, { runs: number; wickets: number; legalBalls: number; balls: RibbonBall[] }>();
  const fallOfWickets: FallOfWicket[] = [];

  const getBatter = (name: string): BatterLine => {
    let b = batterMap.get(name);
    if (!b) {
      b = { name, runs: 0, balls: 0, fours: 0, sixes: 0, strikeRate: 0, isOut: false, dismissal: null };
      batterMap.set(name, b);
    }
    return b;
  };

  const getBowler = (name: string): BowlerLine => {
    let bw = bowlerMap.get(name);
    if (!bw) {
      bw = { name, legalBalls: 0, overs: '0.0', runsConceded: 0, wickets: 0, economy: 0 };
      bowlerMap.set(name, bw);
    }
    return bw;
  };

  for (const ball of relevant) {
    runs += ball.totalRuns;
    extras.total += ball.runsExtras;

    if (ball.extraType === 'wide') extras.wides += ball.runsExtras;
    else if (ball.extraType === 'no_ball') extras.noBalls += ball.runsExtras;
    else if (ball.extraType === 'bye') extras.byes += ball.runsExtras;
    else if (ball.extraType === 'leg_bye') extras.legByes += ball.runsExtras;

    const isLegal = ball.extraType !== 'wide' && ball.extraType !== 'no_ball';
    if (isLegal) legalBalls += 1;

    // Batter accounting
    const striker = getBatter(ball.striker);
    getBatter(ball.nonStriker);
    striker.runs += ball.runsBatter;
    if (ball.extraType !== 'wide') striker.balls += 1;
    if (ball.runsBatter === 4) striker.fours += 1;
    if (ball.runsBatter === 6) striker.sixes += 1;

    // Bowler accounting
    const bowler = getBowler(ball.bowler);
    if (isLegal) bowler.legalBalls += 1;
    const chargedExtras =
      ball.extraType === 'bye' || ball.extraType === 'leg_bye' ? 0 : ball.runsExtras;
    bowler.runsConceded += ball.runsBatter + chargedExtras;

    // Wicket accounting
    if (ball.isWicket) {
      wickets = Math.min(10, wickets + 1);
      striker.isOut = true;
      striker.dismissal =
        ball.wicketType === 'none'
          ? 'out'
          : ball.wicketType === 'run_out'
            ? 'run out'
            : `${ball.wicketType} b ${ball.bowler}`;
      if (ball.wicketType !== 'run_out' && ball.wicketType !== 'none') {
        bowler.wickets += 1;
      }
      fallOfWickets.push({
        wicketNumber: wickets,
        score: runs,
        overs: formatOvers(legalBalls),
        batter: ball.striker,
        over: ball.over,
        wicketType: ball.wicketType,
      });
    }

    // Over breakdown
    let ov = overMap.get(ball.over);
    if (!ov) {
      ov = { runs: 0, wickets: 0, legalBalls: 0, balls: [] };
      overMap.set(ball.over, ov);
    }
    ov.runs += ball.totalRuns;
    if (ball.isWicket) ov.wickets += 1;
    if (isLegal) ov.legalBalls += 1;
    ov.balls.push(toRibbonBall(ball));
  }

  for (const b of batterMap.values()) {
    b.strikeRate = b.balls > 0 ? Number(((b.runs * 100) / b.balls).toFixed(2)) : 0;
  }

  for (const bw of bowlerMap.values()) {
    bw.overs = formatOvers(bw.legalBalls);
    bw.economy = computeRunRate(bw.runsConceded, bw.legalBalls);
  }

  const oversSummary: OverSummary[] = Array.from(overMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([over, data]) => ({
      over,
      runs: data.runs,
      wickets: data.wickets,
      legalBalls: data.legalBalls,
      isComplete: data.legalBalls >= 6,
    }));

  const completedOvers = Math.floor(legalBalls / 6);
  const currentOver = Math.min(oversPerInnings, completedOvers + 1);
  const currentOverData = overMap.get(currentOver);
  const currentOverStarted = currentOverData ? currentOverData.balls.length > 0 : false;
  const fallbackOver =
    !currentOverStarted && completedOvers > 0 ? overMap.get(completedOvers) : currentOverData;

  return {
    innings,
    battingTeam,
    bowlingTeam,
    runs,
    wickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate: computeRunRate(runs, legalBalls),
    extras,
    currentOver,
    currentOverStarted,
    currentOverBalls: fallbackOver ? fallbackOver.balls : [],
    batters: Array.from(batterMap.values()),
    bowlers: Array.from(bowlerMap.values()),
    fallOfWickets,
    oversSummary,
  };
}
