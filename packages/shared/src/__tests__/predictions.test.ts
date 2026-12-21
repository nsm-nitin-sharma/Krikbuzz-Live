import { describe, expect, it } from 'vitest';
import { bucketForRuns, isOverLocked, scorePrediction } from '../predictions.js';

describe('prediction scoring', () => {
  it('maps runs boundaries into exact buckets', () => {
    expect(bucketForRuns(0)).toBe('0-5');
    expect(bucketForRuns(5)).toBe('0-5');
    expect(bucketForRuns(6)).toBe('6-10');
    expect(bucketForRuns(10)).toBe('6-10');
    expect(bucketForRuns(11)).toBe('11+');
    expect(bucketForRuns(24)).toBe('11+');
  });

  it('awards 10 for exact, 3 for adjacent, and 0 for opposite bucket', () => {
    expect(scorePrediction('0-5', 4)).toEqual({ actualBucket: '0-5', points: 10 });
    expect(scorePrediction('0-5', 7)).toEqual({ actualBucket: '6-10', points: 3 });
    expect(scorePrediction('0-5', 12)).toEqual({ actualBucket: '11+', points: 0 });
    expect(scorePrediction('6-10', 5)).toEqual({ actualBucket: '0-5', points: 3 });
    expect(scorePrediction('6-10', 8)).toEqual({ actualBucket: '6-10', points: 10 });
    expect(scorePrediction('6-10', 11)).toEqual({ actualBucket: '11+', points: 3 });
    expect(scorePrediction('11+', 3)).toEqual({ actualBucket: '0-5', points: 0 });
    expect(scorePrediction('11+', 10)).toEqual({ actualBucket: '6-10', points: 3 });
    expect(scorePrediction('11+', 16)).toEqual({ actualBucket: '11+', points: 10 });
  });

  it('locks predictions accurately including when the first delivery of an over begins', () => {
    // Before ball 1 of Over 2
    expect(
      isOverLocked({
        matchStatus: 'live',
        currentInnings: 1,
        completedOvers: 1,
        currentOverStarted: false,
        oversPerInnings: 5,
        targetInnings: 1,
        targetOver: 1,
      }),
    ).toBe(true);
    expect(
      isOverLocked({
        matchStatus: 'live',
        currentInnings: 1,
        completedOvers: 1,
        currentOverStarted: false,
        oversPerInnings: 5,
        targetInnings: 1,
        targetOver: 2,
      }),
    ).toBe(false);
    // Once even a wide starts Over 2
    expect(
      isOverLocked({
        matchStatus: 'live',
        currentInnings: 1,
        completedOvers: 1,
        currentOverStarted: true,
        oversPerInnings: 5,
        targetInnings: 1,
        targetOver: 2,
      }),
    ).toBe(true);
    // Over 3 stays open
    expect(
      isOverLocked({
        matchStatus: 'live',
        currentInnings: 1,
        completedOvers: 1,
        currentOverStarted: true,
        oversPerInnings: 5,
        targetInnings: 1,
        targetOver: 3,
      }),
    ).toBe(false);
    // Out of bounds / completed
    expect(
      isOverLocked({
        matchStatus: 'live',
        currentInnings: 1,
        completedOvers: 0,
        currentOverStarted: false,
        oversPerInnings: 5,
        targetInnings: 1,
        targetOver: 6,
      }),
    ).toBe(true);
    expect(
      isOverLocked({
        matchStatus: 'completed',
        currentInnings: 2,
        completedOvers: 5,
        currentOverStarted: false,
        oversPerInnings: 5,
        targetInnings: 2,
        targetOver: 5,
      }),
    ).toBe(true);
  });
});
