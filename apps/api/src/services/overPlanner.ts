import type { ExtraType, WicketType } from '@krikbuzz/shared';
import type { AiRouter } from './aiRouter.js';
import { buildInstantCommentary } from './commentaryTemplates.js';

export interface PlannedBallRaw {
  runsBatter: number;
  extraType: ExtraType;
  runsExtras: number;
  isWicket: boolean;
  wicketType: WicketType;
}

export interface PlannedDeliveryEntry {
  matchCycle: number;
  innings: 1 | 2;
  over: number;
  ballInOver: number;
  striker: string;
  bowler: string;
  raw: PlannedBallRaw;
  commentary: string;
  commentarySource: 'deterministic' | 'groq' | 'gemini';
}

export interface ProjectionSeed {
  matchId: string;
  matchCycle: number;
  innings: 1 | 2;
  oversPerInnings: number;
  target: number | null;
  battingBatters: readonly string[];
  bowlingBowlers: readonly string[];
  priorLegalBalls: number;
  priorRuns: number;
  priorWickets: number;
  striker: string;
  nonStriker: string;
  nextBatterIdx: number;
  bowlerIdx: number;
}

/**
 * Server-Only Secret Lookahead Over Planner.
 *
 * Security & Performance Design:
 * - Queues live strictly inside an ECMAScript hard-private RAM field (`#queues`),
 *   completely inaccessible outside this class instance (zero DB storage before a ball
 *   is bowled, zero REST/WS/Redis exposure, zero debug logs of upcoming outcomes).
 * - Retrieval is O(1) in-memory `.shift()` (~0.005 ms).
 * - Batches up to 6 upcoming randomized deliveries into ONE Gemini JSON request,
 *   cutting LLM calls & tokens by ~83% and eliminating visible "fallback -> Gemini" swaps.
 */
export class OverPlanner {
  readonly #queues = new Map<string, PlannedDeliveryEntry[]>();
  readonly #inFlight = new Set<string>();
  readonly #lowWatermark = 2;
  readonly #batchSize = 6;
  readonly #aiRouter: AiRouter;
  readonly #rollBall: () => PlannedBallRaw;

  constructor(
    aiRouter: AiRouter,
    rollBall: () => PlannedBallRaw,
  ) {
    this.#aiRouter = aiRouter;
    this.#rollBall = rollBall;
  }

  /** Pops the next pre-planned delivery ONLY if its context still matches live state. */
  popIfMatches(
    matchId: string,
    expected: {
      matchCycle: number;
      innings: 1 | 2;
      over: number;
      ballInOver: number;
      striker: string;
      bowler: string;
    },
  ): PlannedDeliveryEntry | null {
    const q = this.#queues.get(matchId);
    if (!q || q.length === 0) return null;

    const head = q[0]!;
    const matches =
      head.matchCycle === expected.matchCycle &&
      head.innings === expected.innings &&
      head.over === expected.over &&
      head.ballInOver === expected.ballInOver &&
      head.striker === expected.striker &&
      head.bowler === expected.bowler;

    if (!matches) {
      // State diverged (e.g. cycle/manual override) — drop stale plan silently
      this.#queues.delete(matchId);
      return null;
    }

    q.shift();
    if (q.length === 0) {
      this.#queues.delete(matchId);
    }
    return head;
  }

  /** Invalidates any queued future deliveries immediately (reset / customBall / innings transition). */
  invalidate(matchId: string): void {
    this.#queues.delete(matchId);
  }

  /** Triggers non-blocking background planning when the queue drops below watermark. */
  ensureBuffered(seed: ProjectionSeed): void {
    if (!this.#aiRouter.hasAnyProvider()) return;
    const q = this.#queues.get(seed.matchId);
    if ((q?.length ?? 0) > this.#lowWatermark) return;
    if (this.#inFlight.has(seed.matchId)) return;

    this.#inFlight.add(seed.matchId);
    void this.#buildAndEnqueue(seed)
      .catch(() => undefined)
      .finally(() => {
        this.#inFlight.delete(seed.matchId);
      });
  }

  async #buildAndEnqueue(seed: ProjectionSeed): Promise<void> {
    // Advance seed past any deliveries already buffered in RAM so the new batch continues seamlessly
    const existing = this.#queues.get(seed.matchId) ?? [];
    let legalBalls = seed.priorLegalBalls;
    let runs = seed.priorRuns;
    let wickets = seed.priorWickets;
    let striker = seed.striker;
    let nonStriker = seed.nonStriker;
    let nextBatterIdx = seed.nextBatterIdx;
    let bowlerIdx = seed.bowlerIdx;

    const applyStep = (raw: PlannedBallRaw) => {
      const extraType: ExtraType = raw.extraType ?? 'none';
      const isLegal = extraType !== 'wide' && extraType !== 'no_ball';
      let runsBatter = raw.runsBatter ?? 0;
      let runsExtras = raw.runsExtras ?? 0;
      if (extraType === 'wide') {
        runsBatter = 0;
        runsExtras = Math.max(1, runsExtras);
      } else if (extraType === 'no_ball') {
        runsExtras = Math.max(1, runsExtras);
      } else if (extraType === 'bye' || extraType === 'leg_bye') {
        runsBatter = 0;
        runsExtras = Math.max(1, runsExtras);
      } else {
        runsExtras = 0;
      }

      const isWicket = Boolean(raw.isWicket);
      const wicketType: WicketType = isWicket
        ? raw.wicketType && raw.wicketType !== 'none'
          ? raw.wicketType
          : 'caught'
        : 'none';
      if (isWicket && extraType === 'none') runsBatter = 0;

      const over = Math.floor(legalBalls / 6) + 1;
      const legalSoFar = legalBalls % 6;
      const ballInOver = isLegal ? legalSoFar + 1 : legalSoFar;
      const bowler = seed.bowlingBowlers[bowlerIdx % seed.bowlingBowlers.length] ?? 'Bowler';
      const curStriker = striker;
      const totalRuns = runsBatter + runsExtras;
      runs += totalRuns;
      wickets = Math.min(10, wickets + (isWicket ? 1 : 0));
      if (isLegal) legalBalls += 1;

      const out: PlannedDeliveryEntry = {
        matchCycle: seed.matchCycle,
        innings: seed.innings,
        over,
        ballInOver,
        striker: curStriker,
        bowler,
        raw: { runsBatter, extraType, runsExtras, isWicket, wicketType },
        commentary: buildInstantCommentary({
          over,
          ballInOver,
          bowler,
          striker: curStriker,
          runsBatter,
          runsExtras,
          extraType,
          isWicket,
          wicketType,
          teamRuns: runs,
          teamWickets: wickets,
        }),
        commentarySource: 'deterministic',
      };

      // Mirror exact crease rotation math from MatchService
      let nextStriker = striker;
      let nextNonStriker = nonStriker;
      if (isWicket && wickets < 10) {
        nextStriker = seed.battingBatters[nextBatterIdx] ?? `Batter ${nextBatterIdx + 1}`;
        nextBatterIdx += 1;
      }
      const swapRuns = extraType === 'bye' || extraType === 'leg_bye' ? runsExtras : runsBatter;
      if (swapRuns % 2 === 1) {
        [nextStriker, nextNonStriker] = [nextNonStriker, nextStriker];
      }
      if (isLegal && ballInOver === 6) {
        [nextStriker, nextNonStriker] = [nextNonStriker, nextStriker];
        bowlerIdx += 1;
      }
      striker = nextStriker;
      nonStriker = nextNonStriker;

      return { entry: out, runsAfter: runs, wicketsAfter: wickets, legalAfter: legalBalls };
    };

    for (const item of existing) {
      applyStep(item.raw);
    }

    const maxLegal = seed.oversPerInnings * 6;
    const planned: Array<{ entry: PlannedDeliveryEntry; scoreAfter: string; oversAfter: string }> = [];

    for (let i = 0; i < this.#batchSize; i += 1) {
      if (legalBalls >= maxLegal || wickets >= 10) break;
      if (seed.innings === 2 && seed.target !== null && runs >= seed.target) break;

      const step = applyStep(this.#rollBall());
      planned.push({
        entry: step.entry,
        scoreAfter: `${step.runsAfter}/${step.wicketsAfter}`,
        oversAfter: `${Math.floor(step.legalAfter / 6)}.${step.legalAfter % 6}`,
      });
    }

    if (planned.length === 0) return;

    // Single batched LLM call for ALL upcoming planned deliveries (saves ~83% quota!)
    const promptPayload = planned.map((p, idx) => ({
      idx,
      delivery: `${p.entry.over - 1}.${p.entry.ballInOver}`,
      bowler: p.entry.bowler,
      striker: p.entry.striker,
      runsOffBat: p.entry.raw.runsBatter,
      extraType: p.entry.raw.extraType,
      runsExtras: p.entry.raw.runsExtras,
      totalRuns: p.entry.raw.runsBatter + p.entry.raw.runsExtras,
      isWicket: p.entry.raw.isWicket,
      wicketType: p.entry.raw.wicketType,
      scoreAfter: p.scoreAfter,
      oversAfter: p.oversAfter,
    }));

    const aiRes = await this.#aiRouter.complete({
      tier: 'fast',
      jsonMode: true,
      maxTokens: 480,
      temperature: 0.35,
      timeoutMs: 12_000,
      system:
        'Generate exactly ONE crisp, varied broadcast cricket commentary sentence (max 20 words) for each ball in the JSON array. Use ONLY the facts provided for that ball. Use player names exactly as spelled in the JSON; never expand initials. Never invent shot types, speeds, stadium atmosphere, or future events. No exclamation marks or emojis. Reply strictly as JSON: {"lines":[{"idx":0,"text":"..."}]}',
      user: JSON.stringify(promptPayload),
    });

    if (aiRes) {
      try {
        const cleanJson = aiRes.text.replace(/^```(?:json)?\s*|\s*```$/gi, '').trim();
        const parsed = JSON.parse(cleanJson) as { lines?: Array<{ idx?: number; text?: string }> };
        if (Array.isArray(parsed.lines)) {
          for (const line of parsed.lines) {
            if (typeof line?.idx !== 'number' || typeof line?.text !== 'string') continue;
            const target = planned[line.idx];
            if (!target) continue;
            const cleaned = line.text.replace(/[\r\n]+/g, ' ').replace(/["`]+/g, '').replace(/!+/g, '.').trim();
            if (!cleaned || cleaned.length < 8 || cleaned.length > 180) continue;
            const bowlerLast = target.entry.bowler.split(' ').pop() ?? target.entry.bowler;
            const strikerLast = target.entry.striker.split(' ').pop() ?? target.entry.striker;
            if (
              cleaned.includes(bowlerLast) ||
              cleaned.includes(strikerLast) ||
              cleaned.includes(target.scoreAfter)
            ) {
              target.entry.commentary = cleaned;
              target.entry.commentarySource = aiRes.source;
            }
          }
        }
      } catch {
        // Keep deterministic scripts if LLM JSON parse fails
      }
    }

    // Abort enqueue if match transitioned/reset while LLM was in flight
    const curQueue = this.#queues.get(seed.matchId);
    if (curQueue && curQueue.length > 0 && curQueue[0]!.matchCycle !== seed.matchCycle) {
      return;
    }
    this.#queues.set(seed.matchId, [
      ...(curQueue ?? []),
      ...planned.map((p) => p.entry),
    ]);
  }
}
