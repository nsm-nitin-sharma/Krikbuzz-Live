import { isOverLocked, type PredictionBucket } from '@krikbuzz/shared';
import type {
  PredictionRecord,
  PredictionRepository,
} from '../repositories/predictionRepository.js';
import type { EventBus } from '../ws/pubsub.js';
import type { MatchService } from './matchService.js';

export class PredictionLockedError extends Error {
  constructor(message = 'Predictions are locked for this over') {
    super(message);
    this.name = 'PredictionLockedError';
  }
}

export class PredictionService {
  constructor(
    private readonly repo: PredictionRepository,
    private readonly matchService: MatchService,
    private readonly eventBus: EventBus,
  ) {}

  async placePrediction(params: {
    matchId: string;
    userId: string;
    innings: 1 | 2;
    over: number;
    bucket: PredictionBucket;
  }): Promise<PredictionRecord> {
    const match = await this.matchService.getMatchSummary(params.matchId);
    if (!match) {
      const err = new Error('Match not found') as Error & { statusCode: number };
      err.statusCode = 404;
      throw err;
    }

    const completedOvers = Math.floor(match.scorecard.legalBalls / 6);
    const locked = isOverLocked({
      matchStatus: match.status,
      currentInnings: match.currentInnings,
      completedOvers,
      currentOverStarted: match.scorecard.currentOverStarted,
      oversPerInnings: match.oversPerInnings,
      targetInnings: params.innings,
      targetOver: params.over,
    });

    if (locked) {
      throw new PredictionLockedError(
        `Over ${params.over} (innings ${params.innings}) is already locked or invalid`,
      );
    }

    return this.repo.create({
      matchId: params.matchId,
      userId: params.userId,
      matchCycle: match.matchCycle,
      innings: params.innings,
      over: params.over,
      bucket: params.bucket,
    });
  }

  async scoreCompletedOver(params: {
    matchId: string;
    matchCycle: number;
    innings: 1 | 2;
    over: number;
    totalRuns: number;
  }): Promise<void> {
    const scored = await this.repo.scoreOver(
      params.matchId,
      params.matchCycle,
      params.innings,
      params.over,
      params.totalRuns,
    );
    if (scored > 0) {
      const leaderboard = await this.repo.getLeaderboard(params.matchId);
      await this.eventBus.publish({
        type: 'leaderboard',
        matchId: params.matchId,
        leaderboard,
      });
    }
  }

  async listUserPredictions(matchId: string, userId: string): Promise<PredictionRecord[]> {
    const match = await this.matchService.getMatchSummary(matchId);
    if (!match) return [];
    return this.repo.listForUser(matchId, userId, match.matchCycle);
  }

  async getLeaderboard(matchId: string) {
    return this.repo.getLeaderboard(matchId);
  }
}
