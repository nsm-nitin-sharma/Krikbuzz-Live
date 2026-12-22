import type { BallEvent, InningsScorecard } from '@krikbuzz/shared';
import type { AiRouter } from './aiRouter.js';
import type { MatchService } from './matchService.js';

/**
 * M6a: Async, non-blocking 1-line AI commentary upgrade.
 * Runs AFTER `"type": "ball"` is already broadcast (<50ms) and upgrades via `"type": "commentary"`.
 * Strictly grounded in single-delivery JSON data only.
 */
export class CommentaryService {
  private lastCallMs = 0;
  private inFlight = 0;
  private readonly minIntervalMs = 4000; // Free-tier RPM protection

  constructor(
    private readonly aiRouter: AiRouter,
    private readonly matchService: MatchService,
  ) {}

  scheduleUpgrade(ball: BallEvent, scorecard: InningsScorecard): void {
    if (!this.aiRouter.hasAnyProvider()) return;
    // Skip deliveries already pre-scripted by OverPlanner before broadcast (zero duplicate calls!)
    if (ball.commentarySource !== 'deterministic') return;

    const now = Date.now();
    // Always prioritize wickets & boundaries; throttle routine dots to respect free-tier RPM
    const isHighlight = ball.isWicket || ball.runsBatter >= 4;
    if (this.inFlight >= (isHighlight ? 3 : 2)) return;
    if (!isHighlight && now - this.lastCallMs < this.minIntervalMs) {
      return;
    }
    this.lastCallMs = now;
    this.inFlight += 1;

    void this.generateAndPush(ball, scorecard)
      .catch(() => undefined)
      .finally(() => {
        this.inFlight = Math.max(0, this.inFlight - 1);
      });
  }

  private async generateAndPush(ball: BallEvent, scorecard: InningsScorecard): Promise<void> {
    const facts = {
      delivery: `${ball.over - 1}.${ball.ballInOver}`,
      bowler: ball.bowler,
      striker: ball.striker,
      runsOffBat: ball.runsBatter,
      extraType: ball.extraType,
      runsExtras: ball.runsExtras,
      totalRuns: ball.totalRuns,
      isWicket: ball.isWicket,
      wicketType: ball.wicketType,
      scoreAfter: `${scorecard.runs}/${scorecard.wickets}`,
      oversAfter: scorecard.overs,
    };

    const res = await this.aiRouter.complete({
      tier: 'fast',
      maxTokens: 80,
      temperature: 0.3,
      timeoutMs: 9000,
      system:
        'Write exactly ONE crisp, factual broadcast cricket commentary sentence (max 22 words). Use ONLY the JSON delivery facts provided. Use player names exactly as spelled in the JSON; never expand initials. Never invent shot types, speeds, stadium atmosphere, player history, or future events. No exclamation marks or emojis.',
      user: JSON.stringify(facts),
    });

    if (!res) return;
    const cleaned = res.text.replace(/[\r\n]+/g, ' ').replace(/["`]+/g, '').replace(/!+/g, '.').trim();
    if (!cleaned || cleaned.length > 180) return;

    // Grounding sanity check: must mention either bowler or striker or the score
    const mentionsFact =
      cleaned.includes(ball.bowler.split(' ').pop() ?? ball.bowler) ||
      cleaned.includes(ball.striker.split(' ').pop() ?? ball.striker) ||
      cleaned.includes(`${scorecard.runs}/${scorecard.wickets}`);
    if (!mentionsFact) return;

    await this.matchService.updateCommentary(ball.matchId, ball.seq, cleaned, res.source);
  }
}
