import type { ExtraType, WicketType } from '@krikbuzz/shared';

export interface BallCommentaryInput {
  over: number;
  ballInOver: number;
  bowler: string;
  striker: string;
  runsBatter: number;
  runsExtras: number;
  extraType: ExtraType;
  isWicket: boolean;
  wicketType: WicketType;
  teamRuns: number;
  teamWickets: number;
}

/**
 * Generates a crisp, factual, single-line delivery description strictly from ball data.
 * Used immediately so WebSocket fan-out NEVER waits on external LLM latency (<50ms budget).
 * No exclamation spam, no fabricated stats — grounded strictly in the delivery facts.
 */
export function buildInstantCommentary(ball: BallCommentaryInput): string {
  const ref = `${ball.over - 1}.${ball.ballInOver}`;
  const score = `${ball.teamRuns}/${ball.teamWickets}`;

  if (ball.isWicket) {
    const how =
      ball.wicketType === 'run_out'
        ? 'run out'
        : ball.wicketType === 'caught'
          ? 'caught'
          : ball.wicketType === 'bowled'
            ? 'bowled'
            : ball.wicketType === 'lbw'
              ? 'lbw'
              : ball.wicketType === 'stumped'
                ? 'stumped'
                : 'out';
    return `${ref} ${ball.bowler} to ${ball.striker}, WICKET (${how}). Score moves to ${score}.`;
  }

  if (ball.extraType === 'wide') {
    const runsWord = ball.runsExtras === 1 ? '1 extra' : `${ball.runsExtras} extras`;
    return `${ref} ${ball.bowler} bowls a wide (${runsWord}). Score is ${score}.`;
  }

  if (ball.extraType === 'no_ball') {
    const batNote = ball.runsBatter > 0 ? ` and ${ball.runsBatter} off the bat` : '';
    return `${ref} No ball from ${ball.bowler}${batNote}. Score is ${score}.`;
  }

  if (ball.extraType === 'bye') {
    return `${ref} ${ball.bowler} to ${ball.striker}, ${ball.runsExtras} bye${ball.runsExtras === 1 ? '' : 's'}. Score is ${score}.`;
  }

  if (ball.extraType === 'leg_bye') {
    return `${ref} ${ball.bowler} to ${ball.striker}, ${ball.runsExtras} leg bye${ball.runsExtras === 1 ? '' : 's'}. Score is ${score}.`;
  }

  if (ball.runsBatter === 6) {
    return `${ref} ${ball.bowler} to ${ball.striker}, six over the rope. Score is ${score}.`;
  }
  if (ball.runsBatter === 4) {
    return `${ref} ${ball.bowler} to ${ball.striker}, four runs through the gap. Score is ${score}.`;
  }
  if (ball.runsBatter === 0) {
    return `${ref} ${ball.bowler} to ${ball.striker}, dot ball. Score stays ${score}.`;
  }
  if (ball.runsBatter === 1) {
    return `${ref} ${ball.bowler} to ${ball.striker}, single taken. Score is ${score}.`;
  }
  return `${ref} ${ball.bowler} to ${ball.striker}, ${ball.runsBatter} runs added. Score is ${score}.`;
}
