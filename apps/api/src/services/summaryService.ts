import type { InningsScorecard } from '@krikbuzz/shared';
import type {
  InningsSummaryRecord,
  SummaryRepository,
} from '../repositories/summaryRepository.js';
import type { EventBus } from '../ws/pubsub.js';
import type { AiRouter } from './aiRouter.js';

function buildDeterministicSummary(scorecard: InningsScorecard): {
  highlights: string[];
  summaryText: string;
} {
  const topBatter = [...scorecard.batters].sort((a, b) => b.runs - a.runs)[0];
  const topBowler = [...scorecard.bowlers].sort(
    (a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded,
  )[0];
  const bestOver = [...scorecard.oversSummary].sort((a, b) => b.runs - a.runs)[0];

  const h1 = `${scorecard.battingTeam} posted ${scorecard.runs}/${scorecard.wickets} in ${scorecard.overs} overs (run rate ${scorecard.runRate}).`;
  const h2 =
    topBatter && topBatter.runs > 0
      ? `Top scorer: ${topBatter.name} with ${topBatter.runs} off ${topBatter.balls} balls (${topBatter.fours} fours, ${topBatter.sixes} sixes).`
      : `Extras contributed ${scorecard.extras.total} runs to the innings total.`;
  const h3 =
    topBowler && topBowler.wickets > 0
      ? `Best bowler: ${topBowler.name} claimed ${topBowler.wickets}/${topBowler.runsConceded} in ${topBowler.overs} overs.`
      : bestOver
        ? `Highest-scoring over: Over ${bestOver.over} produced ${bestOver.runs} runs.`
        : `No wickets were credited to bowlers in this innings.`;

  return {
    highlights: [h1, h2, h3],
    summaryText: `${h1} ${h2} ${h3}`,
  };
}

/**
 * G2: Generates & broadcasts an innings summary with exactly 3 grounded highlights
 * whenever an innings completes.
 */
export class SummaryService {
  constructor(
    private readonly repo: SummaryRepository,
    private readonly aiRouter: AiRouter,
    private readonly eventBus: EventBus,
  ) {}

  async generateAndSave(params: {
    matchId: string;
    matchCycle: number;
    innings: 1 | 2;
    scorecard: InningsScorecard;
  }): Promise<InningsSummaryRecord> {
    const base = buildDeterministicSummary(params.scorecard);
    let highlights = base.highlights;
    let summaryText = base.summaryText;
    let source: 'deterministic' | 'groq' | 'gemini' = 'deterministic';

    if (this.aiRouter.hasAnyProvider()) {
      const res = await this.aiRouter.complete({
        tier: 'smart',
        jsonMode: true,
        maxTokens: 320,
        temperature: 0.2,
        timeoutMs: 10000,
        system:
          'Summarize this cricket innings using ONLY the provided facts JSON. Return strictly JSON: {"highlights": [string, string, string], "summaryText": string}. Exactly 3 short factual highlights. Never invent numbers, shots, or events. No exclamation marks or emojis.',
        user: JSON.stringify({
          battingTeam: params.scorecard.battingTeam,
          bowlingTeam: params.scorecard.bowlingTeam,
          runs: params.scorecard.runs,
          wickets: params.scorecard.wickets,
          overs: params.scorecard.overs,
          runRate: params.scorecard.runRate,
          extras: params.scorecard.extras,
          batters: params.scorecard.batters.slice(0, 6),
          bowlers: params.scorecard.bowlers.slice(0, 5),
          oversSummary: params.scorecard.oversSummary,
        }),
      });

      if (res) {
        try {
          const rawJson = res.text.replace(/^```(?:json)?\s*|\s*```$/gi, '').trim();
          const parsed = JSON.parse(rawJson) as {
            highlights?: unknown;
            summaryText?: unknown;
          };
          if (
            Array.isArray(parsed.highlights) &&
            parsed.highlights.length === 3 &&
            parsed.highlights.every((x) => typeof x === 'string' && x.trim().length > 0) &&
            typeof parsed.summaryText === 'string' &&
            parsed.summaryText.trim().length > 0
          ) {
            highlights = parsed.highlights.map((x) => (x as string).trim());
            summaryText = parsed.summaryText.trim();
            source = res.source;
          }
        } catch {
          // Keep verified deterministic summary on parse error
        }
      }
    }

    const saved = await this.repo.save({
      matchId: params.matchId,
      matchCycle: params.matchCycle,
      innings: params.innings,
      highlights,
      summaryText,
      source,
    });

    await this.eventBus.publish({
      type: 'innings_summary',
      matchId: params.matchId,
      matchCycle: saved.matchCycle,
      innings: params.innings,
      highlights: saved.highlights,
      summaryText: saved.summaryText,
      source: saved.source,
    });

    return saved;
  }

  async listForMatch(matchId: string, matchCycle?: number): Promise<InningsSummaryRecord[]> {
    return this.repo.listForMatch(matchId, matchCycle);
  }
}
