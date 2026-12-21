import type { PredictionBucket } from './schemas.js';

const BUCKET_ORDER: readonly PredictionBucket[] = ['0-5', '6-10', '11+'] as const;

/** Maps total runs conceded in an over (including extras) to a prediction bucket. */
export function bucketForRuns(totalRuns: number): PredictionBucket {
  if (totalRuns <= 5) return '0-5';
  if (totalRuns <= 10) return '6-10';
  return '11+';
}

/**
 * Scores a fan prediction against actual over runs:
 * - 10 pts for exact bucket match
 * - 3 pts for adjacent bucket (0-5 <-> 6-10 or 6-10 <-> 11+)
 * - 0 pts otherwise (0-5 <-> 11+)
 */
export function scorePrediction(
  predicted: PredictionBucket,
  actualRuns: number,
): { actualBucket: PredictionBucket; points: 10 | 3 | 0 } {
  const actualBucket = bucketForRuns(actualRuns);
  const distance = Math.abs(
    BUCKET_ORDER.indexOf(predicted) - BUCKET_ORDER.indexOf(actualBucket),
  );
  if (distance === 0) return { actualBucket, points: 10 };
  if (distance === 1) return { actualBucket, points: 3 };
  return { actualBucket, points: 0 };
}

/**
 * Determines whether a target (innings, over) prediction window is locked.
 * Locked as soon as ANY delivery of targetOver has started (including a wide/no-ball),
 * or for any past over / past innings.
 */
export function isOverLocked(params: {
  matchStatus: 'upcoming' | 'live' | 'innings_break' | 'completed';
  currentInnings: 1 | 2;
  completedOvers: number;
  currentOverStarted: boolean;
  oversPerInnings: number;
  targetInnings: 1 | 2;
  targetOver: number;
}): boolean {
  const {
    matchStatus,
    currentInnings,
    completedOvers,
    currentOverStarted,
    oversPerInnings,
    targetInnings,
    targetOver,
  } = params;

  if (matchStatus === 'completed') return true;
  if (targetOver < 1 || targetOver > oversPerInnings) return true;
  if (targetInnings < currentInnings) return true;
  if (targetInnings > currentInnings) return false;

  // Same innings:
  if (targetOver <= completedOvers) return true;
  if (targetOver === completedOvers + 1 && currentOverStarted) return true;
  return false;
}
