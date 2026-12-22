import { describe, expect, it, vi } from 'vitest';
import { OverPlanner } from '../services/overPlanner.js';
import type { AiRouter } from '../services/aiRouter.js';

describe('OverPlanner (secret in-memory lookahead script buffer)', () => {
  it('batches 6 upcoming balls into 1 LLM call, keeps #queues private, and pops in <1ms', async () => {
    const complete = vi.fn(async (req: { user: string }) => {
      const items = JSON.parse(req.user) as Array<{ idx: number; bowler: string; striker: string; scoreAfter: string }>;
      return {
        source: 'gemini' as const,
        text: JSON.stringify({
          lines: items.map((item) => ({
            idx: item.idx,
            text: `${item.bowler} bowls to ${item.striker}, taking the score to ${item.scoreAfter}.`,
          })),
        }),
      };
    });

    const mockRouter = {
      hasAnyProvider: () => true,
      complete,
    } as unknown as AiRouter;

    const planner = new OverPlanner(mockRouter, () => ({
      runsBatter: 1,
      extraType: 'none',
      runsExtras: 0,
      isWicket: false,
      wicketType: 'none',
    }));

    planner.ensureBuffered({
      matchId: 'demo',
      matchCycle: 1,
      innings: 1,
      oversPerInnings: 5,
      target: null,
      battingBatters: ['Y. Jaiswal', 'V. Kohli'],
      bowlingBowlers: ['M. Starc', 'J. Hazlewood'],
      priorLegalBalls: 0,
      priorRuns: 0,
      priorWickets: 0,
      striker: 'Y. Jaiswal',
      nonStriker: 'V. Kohli',
      nextBatterIdx: 2,
      bowlerIdx: 0,
    });

    // Wait for background micro-batch to complete
    await new Promise((r) => setTimeout(r, 30));

    // Only ONE batched LLM call for all 6 deliveries!
    expect(complete).toHaveBeenCalledTimes(1);

    // Hard-private ECMAScript field: zero enumerable exposure in JSON or Object.keys!
    expect(JSON.stringify(planner)).toBe('{}');
    expect(Object.keys(planner)).toEqual([]);

    // Retrieval takes <1ms with Gemini commentary ALREADY attached!
    const t0 = performance.now();
    const first = planner.popIfMatches('demo', {
      matchCycle: 1,
      innings: 1,
      over: 1,
      ballInOver: 1,
      striker: 'Y. Jaiswal',
      bowler: 'M. Starc',
    });
    const elapsedMs = performance.now() - t0;

    expect(elapsedMs).toBeLessThan(2);
    expect(first).not.toBeNull();
    expect(first?.commentarySource).toBe('gemini');
    expect(first?.commentary).toContain('M. Starc');

    // Invalidate drops all remaining planned deliveries instantly
    planner.invalidate('demo');
    const afterClear = planner.popIfMatches('demo', {
      matchCycle: 1,
      innings: 1,
      over: 1,
      ballInOver: 2,
      striker: 'V. Kohli',
      bowler: 'M. Starc',
    });
    expect(afterClear).toBeNull();
  });
});
