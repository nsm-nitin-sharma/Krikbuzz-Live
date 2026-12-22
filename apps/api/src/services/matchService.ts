import {
  computeInningsScorecard,
  type BallEvent,
  type ExtraType,
  type InningsScorecard,
  type MatchSummary,
  type WicketType,
} from '@krikbuzz/shared';
import type { MatchRecord, MatchRepository } from '../repositories/matchRepository.js';
import type { EventBus, HubEvent } from '../ws/pubsub.js';
import { buildInstantCommentary } from './commentaryTemplates.js';
import type { OverPlanner, PlannedBallRaw, ProjectionSeed } from './overPlanner.js';
import { getSquad } from './squads.js';

export interface CustomBallInput {
  runsBatter?: number;
  extraType?: ExtraType;
  runsExtras?: number;
  isWicket?: boolean;
  wicketType?: WicketType;
}

export interface OverCompleteEvent {
  matchId: string;
  matchCycle: number;
  innings: 1 | 2;
  over: number;
  totalRuns: number;
}

export interface InningsCompleteEvent {
  matchId: string;
  matchCycle: number;
  innings: 1 | 2;
  scorecard: InningsScorecard;
}

export interface WicketEvent {
  matchId: string;
  ball: BallEvent;
  scorecard: InningsScorecard;
}

export interface MatchLifecycleHooks {
  onBallPersisted?: (ball: BallEvent, scorecard: InningsScorecard, match: MatchSummary) => void;
  onOverComplete?: (event: OverCompleteEvent) => Promise<void> | void;
  onInningsComplete?: (event: InningsCompleteEvent) => Promise<void> | void;
  onWicket?: (event: WicketEvent) => Promise<void> | void;
}

interface HotMatchState {
  record: MatchRecord;
  cycleBalls: BallEvent[];
  striker: string;
  nonStriker: string;
  nextBatterIdx: number;
  bowlerIdx: number;
  innings1Runs: number;
}

const WICKET_TYPES: readonly WicketType[] = ['caught', 'bowled', 'lbw', 'run_out', 'stumped'];

export function rollRandomBall(): Required<CustomBallInput> {
  const r = Math.random();
  if (r < 0.03) {
    return { runsBatter: 0, extraType: 'wide', runsExtras: 1, isWicket: false, wicketType: 'none' };
  }
  if (r < 0.045) {
    const nbRuns = Math.random() < 0.4 ? 1 : Math.random() < 0.5 ? 4 : 0;
    return { runsBatter: nbRuns, extraType: 'no_ball', runsExtras: 1, isWicket: false, wicketType: 'none' };
  }
  if (r < 0.055) {
    const byeType: ExtraType = Math.random() < 0.5 ? 'bye' : 'leg_bye';
    return { runsBatter: 0, extraType: byeType, runsExtras: 1, isWicket: false, wicketType: 'none' };
  }
  if (r < 0.10) {
    const wicketType = WICKET_TYPES[Math.floor(Math.random() * WICKET_TYPES.length)] ?? 'caught';
    return { runsBatter: 0, extraType: 'none', runsExtras: 0, isWicket: true, wicketType };
  }
  if (r < 0.36) {
    return { runsBatter: 0, extraType: 'none', runsExtras: 0, isWicket: false, wicketType: 'none' };
  }
  if (r < 0.66) {
    return { runsBatter: 1, extraType: 'none', runsExtras: 0, isWicket: false, wicketType: 'none' };
  }
  if (r < 0.77) {
    return { runsBatter: 2, extraType: 'none', runsExtras: 0, isWicket: false, wicketType: 'none' };
  }
  if (r < 0.79) {
    return { runsBatter: 3, extraType: 'none', runsExtras: 0, isWicket: false, wicketType: 'none' };
  }
  if (r < 0.92) {
    return { runsBatter: 4, extraType: 'none', runsExtras: 0, isWicket: false, wicketType: 'none' };
  }
  return { runsBatter: 6, extraType: 'none', runsExtras: 0, isWicket: false, wicketType: 'none' };
}

export class MatchService {
  private readonly hotCache = new Map<string, HotMatchState>();
  private readonly locks = new Map<string, Promise<unknown>>();
  private hooks: MatchLifecycleHooks = {};
  private planner: OverPlanner | null = null;

  constructor(
    private readonly repo: MatchRepository,
    private readonly eventBus: EventBus,
  ) {}

  setHooks(hooks: MatchLifecycleHooks): void {
    this.hooks = hooks;
  }

  setPlanner(planner: OverPlanner): void {
    this.planner = planner;
  }

  private makeProjectionSeed(matchId: string, state: HotMatchState): ProjectionSeed {
    const innings = state.record.currentInnings;
    const { battingSquad, bowlingSquad } = this.getTeamsForInnings(state.record, innings);
    const prior = state.cycleBalls.filter((b) => b.innings === innings);
    return {
      matchId,
      matchCycle: state.record.matchCycle,
      innings,
      oversPerInnings: state.record.oversPerInnings,
      target: state.record.target,
      battingBatters: battingSquad.batters,
      bowlingBowlers: bowlingSquad.bowlers,
      priorLegalBalls: prior.filter((b) => b.isLegal).length,
      priorRuns: prior.reduce((s, b) => s + b.totalRuns, 0),
      priorWickets: prior.filter((b) => b.isWicket).length,
      striker: state.striker,
      nonStriker: state.nonStriker,
      nextBatterIdx: state.nextBatterIdx,
      bowlerIdx: state.bowlerIdx,
    };
  }

  private withMatchLock<T>(matchId: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.locks.get(matchId) ?? Promise.resolve();
    const next = prev.catch(() => undefined).then(fn);
    this.locks.set(
      matchId,
      next.finally(() => {
        if (this.locks.get(matchId) === next) {
          this.locks.delete(matchId);
        }
      }),
    );
    return next;
  }

  private getTeamsForInnings(record: MatchRecord, innings: 1 | 2) {
    const battingTeam = innings === 1 ? record.teamA : record.teamB;
    const bowlingTeam = innings === 1 ? record.teamB : record.teamA;
    return {
      battingTeam,
      bowlingTeam,
      battingSquad: getSquad(battingTeam),
      bowlingSquad: getSquad(bowlingTeam),
    };
  }

  private buildFreshCrease(record: MatchRecord, innings: 1 | 2) {
    const { battingSquad } = this.getTeamsForInnings(record, innings);
    return {
      striker: battingSquad.batters[0] ?? 'Batter 1',
      nonStriker: battingSquad.batters[1] ?? 'Batter 2',
      nextBatterIdx: 2,
      bowlerIdx: 0,
    };
  }

  private deriveCreaseFromBalls(record: MatchRecord, cycleBalls: BallEvent[]): Omit<HotMatchState, 'record' | 'cycleBalls'> {
    const inn1Balls = cycleBalls.filter((b) => b.innings === 1);
    const innings1Runs = inn1Balls.reduce((sum, b) => sum + b.totalRuns, 0);
    const activeInnings = record.currentInnings;
    const activeBalls = cycleBalls.filter((b) => b.innings === activeInnings).sort((a, b) => a.seq - b.seq);
    const { battingSquad } = this.getTeamsForInnings(record, activeInnings);

    let crease = this.buildFreshCrease(record, activeInnings);
    let legalInOver = 0;

    for (const ball of activeBalls) {
      let striker = ball.striker;
      let nonStriker = ball.nonStriker;

      if (ball.isWicket) {
        striker = battingSquad.batters[crease.nextBatterIdx] ?? `Batter ${crease.nextBatterIdx + 1}`;
        crease.nextBatterIdx = Math.min(battingSquad.batters.length, crease.nextBatterIdx + 1);
      }

      const runsForSwap =
        ball.extraType === 'bye' || ball.extraType === 'leg_bye' ? ball.runsExtras : ball.runsBatter;
      if (runsForSwap % 2 === 1) {
        [striker, nonStriker] = [nonStriker, striker];
      }

      if (ball.isLegal) {
        legalInOver += 1;
        if (legalInOver >= 6) {
          legalInOver = 0;
          [striker, nonStriker] = [nonStriker, striker];
          crease.bowlerIdx += 1;
        }
      }

      crease = {
        striker,
        nonStriker,
        nextBatterIdx: crease.nextBatterIdx,
        bowlerIdx: crease.bowlerIdx,
      };
    }

    return { ...crease, innings1Runs };
  }

  private async ensureLoaded(matchId: string): Promise<HotMatchState | null> {
    const cached = this.hotCache.get(matchId);
    if (cached) return cached;

    const record = await this.repo.getMatch(matchId);
    if (!record) return null;

    const cycleBalls = await this.repo.getCycleBalls(matchId, record.matchCycle);
    const crease = this.deriveCreaseFromBalls(record, cycleBalls);
    const state: HotMatchState = {
      record,
      cycleBalls,
      ...crease,
    };
    this.hotCache.set(matchId, state);
    return state;
  }

  private toSummary(state: HotMatchState): MatchSummary {
    const { record, cycleBalls } = state;
    const { battingTeam, bowlingTeam } = this.getTeamsForInnings(record, record.currentInnings);
    const scorecard = computeInningsScorecard({
      innings: record.currentInnings,
      battingTeam,
      bowlingTeam,
      balls: cycleBalls,
      oversPerInnings: record.oversPerInnings,
    });

    return {
      id: record.id,
      title: record.title,
      teamA: record.teamA,
      teamB: record.teamB,
      oversPerInnings: record.oversPerInnings,
      status: record.status,
      matchCycle: record.matchCycle,
      currentSeq: record.currentSeq,
      currentInnings: record.currentInnings,
      target: record.target,
      isSimulated: record.isSimulated,
      resultText: record.resultText,
      scorecard,
      updatedAt: record.updatedAt,
    };
  }

  async ensureDefaultMatches(): Promise<void> {
    const now = new Date().toISOString();
    const defaults: MatchRecord[] = [
      {
        id: 'demo',
        title: 'IND vs AUS · Live Simulation',
        teamA: 'IND',
        teamB: 'AUS',
        oversPerInnings: 5,
        status: 'live',
        matchCycle: 1,
        currentSeq: 0,
        currentInnings: 1,
        target: null,
        isSimulated: true,
        resultText: null,
        updatedAt: now,
      },
      {
        id: 'eng-sa-sim',
        title: 'ENG vs SA · Admin Sandbox',
        teamA: 'ENG',
        teamB: 'SA',
        oversPerInnings: 5,
        status: 'upcoming',
        matchCycle: 1,
        currentSeq: 0,
        currentInnings: 1,
        target: null,
        isSimulated: true,
        resultText: null,
        updatedAt: now,
      },
      {
        id: 'pak-nz-classic',
        title: 'PAK vs NZ · Classic Showcase',
        teamA: 'PAK',
        teamB: 'NZ',
        oversPerInnings: 5,
        status: 'completed',
        matchCycle: 1,
        currentSeq: 0,
        currentInnings: 2,
        target: null,
        isSimulated: true,
        resultText: 'NZ won by 6 runs (simulated showcase)',
        updatedAt: now,
      },
    ];

    for (const m of defaults) {
      await this.repo.upsertMatch(m);
    }
  }

  async listMatches(): Promise<MatchSummary[]> {
    const records = await this.repo.listMatches();
    const summaries: MatchSummary[] = [];
    for (const r of records) {
      const state = await this.ensureLoaded(r.id);
      if (state) summaries.push(this.toSummary(state));
    }
    return summaries;
  }

  async getMatchSummary(matchId: string): Promise<MatchSummary | null> {
    const state = await this.ensureLoaded(matchId);
    return state ? this.toSummary(state) : null;
  }

  async getBallsSince(matchId: string, sinceSeq: number): Promise<BallEvent[]> {
    return this.repo.getBallsSince(matchId, sinceSeq);
  }

  async startSecondInnings(matchId: string): Promise<MatchSummary | null> {
    return this.withMatchLock(matchId, async () => {
      const state = await this.ensureLoaded(matchId);
      if (!state) return null;

      const updated = await this.repo.updateMatchState(matchId, {
        status: 'live',
        currentInnings: 2,
        target: state.innings1Runs + 1,
        resultText: null,
      });
      if (!updated) return null;

      state.record = updated;
      const fresh = this.buildFreshCrease(updated, 2);
      state.striker = fresh.striker;
      state.nonStriker = fresh.nonStriker;
      state.nextBatterIdx = fresh.nextBatterIdx;
      state.bowlerIdx = fresh.bowlerIdx;
      this.planner?.invalidate(matchId);

      const summary = this.toSummary(state);
      await this.eventBus.publish({ type: 'match_state', matchId, match: summary });
      this.planner?.ensureBuffered(this.makeProjectionSeed(matchId, state));
      return summary;
    });
  }

  /**
   * Starts a fresh match cycle while keeping `seq` strictly monotonically increasing forever!
   * Prunes archived cycles older than 3 games to keep free-tier Postgres footprint small.
   */
  async startNextCycle(matchId: string): Promise<MatchSummary | null> {
    return this.withMatchLock(matchId, async () => {
      const state = await this.ensureLoaded(matchId);
      if (!state) return null;

      const nextCycle = state.record.matchCycle + 1;
      const updated = await this.repo.updateMatchState(matchId, {
        status: 'live',
        matchCycle: nextCycle,
        currentInnings: 1,
        target: null,
        resultText: null,
      });
      if (!updated) return null;

      state.record = updated;
      state.cycleBalls = [];
      state.innings1Runs = 0;
      const fresh = this.buildFreshCrease(updated, 1);
      state.striker = fresh.striker;
      state.nonStriker = fresh.nonStriker;
      state.nextBatterIdx = fresh.nextBatterIdx;
      state.bowlerIdx = fresh.bowlerIdx;
      this.planner?.invalidate(matchId);

      // Best-effort pruning of old cycles (never blocks live broadcast)
      void this.repo.pruneOldCycles(matchId, 3).catch(() => undefined);

      const summary = this.toSummary(state);
      await this.eventBus.publish({ type: 'match_state', matchId, match: summary });
      this.planner?.ensureBuffered(this.makeProjectionSeed(matchId, state));
      return summary;
    });
  }

  /**
   * Bowls a single delivery atomically, updates hot scorecard state, and publishes
   * `"type": "ball"` to the WS hub IMMEDIATELY (<50ms) without awaiting any LLM call.
   */
  async bowlDelivery(
    matchId: string,
    customBall?: CustomBallInput,
  ): Promise<{ ball: BallEvent; match: MatchSummary } | null> {
    return this.withMatchLock(matchId, async () => {
      const state = await this.ensureLoaded(matchId);
      if (!state) return null;

      if (state.record.status === 'innings_break') {
        const summary = this.toSummary(state);
        return { ball: state.cycleBalls[state.cycleBalls.length - 1]!, match: summary };
      }

      if (state.record.status === 'completed') {
        return null;
      }

      const innings = state.record.currentInnings;
      const { battingTeam, bowlingTeam, battingSquad, bowlingSquad } = this.getTeamsForInnings(
        state.record,
        innings,
      );

      const priorInningsBalls = state.cycleBalls.filter((b) => b.innings === innings);
      const priorLegalBalls = priorInningsBalls.filter((b) => b.isLegal).length;
      const priorRuns = priorInningsBalls.reduce((sum, b) => sum + b.totalRuns, 0);
      const priorWickets = priorInningsBalls.filter((b) => b.isWicket).length;

      const expectedOver = Math.floor(priorLegalBalls / 6) + 1;
      const expectedLegalSoFar = priorLegalBalls % 6;
      const expectedBowler = bowlingSquad.bowlers[state.bowlerIdx % bowlingSquad.bowlers.length] ?? 'Bowler';
      const striker = state.striker;
      const nonStriker = state.nonStriker;

      // Never merge random wicket/extra rolls under an explicit admin/test customBall!
      let plannedHit: ReturnType<OverPlanner['popIfMatches']> = null;
      let raw: PlannedBallRaw;
      if (customBall) {
        this.planner?.invalidate(matchId);
        raw = {
          runsBatter: 0,
          extraType: 'none' as ExtraType,
          runsExtras: 0,
          isWicket: false,
          wicketType: 'none' as WicketType,
          ...customBall,
        };
      } else {
        // Check hard-private RAM queue first (~0.005ms); fall back cleanly to live roll if empty
        plannedHit =
          this.planner?.popIfMatches(matchId, {
            matchCycle: state.record.matchCycle,
            innings,
            over: expectedOver,
            ballInOver: expectedLegalSoFar + 1,
            striker,
            bowler: expectedBowler,
          }) ??
          this.planner?.popIfMatches(matchId, {
            matchCycle: state.record.matchCycle,
            innings,
            over: expectedOver,
            ballInOver: expectedLegalSoFar,
            striker,
            bowler: expectedBowler,
          }) ??
          null;
        raw = plannedHit ? plannedHit.raw : rollRandomBall();
      }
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
      if (isWicket && extraType === 'none') {
        runsBatter = 0;
      }

      const totalRuns = runsBatter + runsExtras;
      const over = expectedOver;
      const ballInOver = isLegal ? expectedLegalSoFar + 1 : expectedLegalSoFar;
      const bowler = expectedBowler;

      const newTeamRuns = priorRuns + totalRuns;
      const newTeamWickets = Math.min(10, priorWickets + (isWicket ? 1 : 0));

      const commentary =
        plannedHit && plannedHit.commentary
          ? plannedHit.commentary
          : buildInstantCommentary({
              over,
              ballInOver,
              bowler,
              striker,
              runsBatter,
              runsExtras,
              extraType,
              isWicket,
              wicketType,
              teamRuns: newTeamRuns,
              teamWickets: newTeamWickets,
            });
      const commentarySource = plannedHit ? plannedHit.commentarySource : 'deterministic';

      const persistedBall = await this.repo.appendBallAtomic(matchId, {
        matchCycle: state.record.matchCycle,
        innings,
        over,
        ballInOver,
        isLegal,
        runsBatter,
        runsExtras,
        totalRuns,
        extraType,
        isWicket,
        wicketType,
        striker,
        nonStriker,
        bowler,
        commentary,
        commentarySource,
      });

      state.record.currentSeq = persistedBall.seq;
      state.record.status = 'live';
      state.record.updatedAt = persistedBall.createdAt;
      state.cycleBalls.push(persistedBall);

      // Update crease state for next delivery
      let nextStriker = striker;
      let nextNonStriker = nonStriker;
      if (isWicket && newTeamWickets < 10) {
        nextStriker = battingSquad.batters[state.nextBatterIdx] ?? `Batter ${state.nextBatterIdx + 1}`;
        state.nextBatterIdx += 1;
      }

      const swapRuns = extraType === 'bye' || extraType === 'leg_bye' ? runsExtras : runsBatter;
      if (swapRuns % 2 === 1) {
        [nextStriker, nextNonStriker] = [nextNonStriker, nextStriker];
      }

      const overCompleted = isLegal && ballInOver === 6;
      if (overCompleted) {
        [nextStriker, nextNonStriker] = [nextNonStriker, nextStriker];
        state.bowlerIdx += 1;
      }

      state.striker = nextStriker;
      state.nonStriker = nextNonStriker;

      const scorecard = computeInningsScorecard({
        innings,
        battingTeam,
        bowlingTeam,
        balls: state.cycleBalls,
        oversPerInnings: state.record.oversPerInnings,
      });

      // Check innings / match completion transitions
      const inningsBallsExhausted = scorecard.legalBalls >= state.record.oversPerInnings * 6;
      const allOut = scorecard.wickets >= 10;
      const targetChased =
        innings === 2 && state.record.target !== null && scorecard.runs >= state.record.target;

      let inningsEnded = false;
      if (innings === 1 && (inningsBallsExhausted || allOut)) {
        inningsEnded = true;
        state.innings1Runs = scorecard.runs;
        const updated = await this.repo.updateMatchState(matchId, {
          status: 'innings_break',
          target: scorecard.runs + 1,
        });
        if (updated) state.record = updated;
      } else if (innings === 2 && (targetChased || inningsBallsExhausted || allOut)) {
        inningsEnded = true;
        const target = state.record.target ?? state.innings1Runs + 1;
        let resultText: string;
        if (scorecard.runs >= target) {
          resultText = `${battingTeam} won by ${10 - scorecard.wickets} wicket${10 - scorecard.wickets === 1 ? '' : 's'}`;
        } else if (scorecard.runs === target - 1) {
          resultText = 'Match tied';
        } else {
          const margin = target - 1 - scorecard.runs;
          resultText = `${bowlingTeam} won by ${margin} run${margin === 1 ? '' : 's'}`;
        }
        const updated = await this.repo.updateMatchState(matchId, {
          status: 'completed',
          resultText,
        });
        if (updated) state.record = updated;
      }

      const summary = this.toSummary(state);

      // HOT PATH: emit immediately (<50ms budget), never wait on LLM!
      await this.eventBus.publish({
        type: 'ball',
        matchId,
        seq: persistedBall.seq,
        ball: persistedBall,
        scoreboard: scorecard,
        match: summary,
        sentAt: Date.now(),
      });

      // Non-blocking background lifecycle hooks (AI commentary, prediction scoring, G2 summary, Push)
      queueMicrotask(() => {
        if (inningsEnded) {
          this.planner?.invalidate(matchId);
        } else {
          this.planner?.ensureBuffered(this.makeProjectionSeed(matchId, state));
        }
        this.hooks.onBallPersisted?.(persistedBall, scorecard, summary);
        if (isWicket && this.hooks.onWicket) {
          void Promise.resolve(this.hooks.onWicket({ matchId, ball: persistedBall, scorecard })).catch(
            () => undefined,
          );
        }
        if (overCompleted && this.hooks.onOverComplete) {
          const overRuns = scorecard.oversSummary.find((o) => o.over === over)?.runs ?? 0;
          void Promise.resolve(
            this.hooks.onOverComplete({
              matchId,
              matchCycle: state.record.matchCycle,
              innings,
              over,
              totalRuns: overRuns,
            }),
          ).catch(() => undefined);
        }
        if (inningsEnded && this.hooks.onInningsComplete) {
          void Promise.resolve(
            this.hooks.onInningsComplete({
              matchId,
              matchCycle: state.record.matchCycle,
              innings,
              scorecard,
            }),
          ).catch(() => undefined);
        }
      });

      return { ball: persistedBall, match: summary };
    });
  }

  async updateCommentary(
    matchId: string,
    seq: number,
    commentary: string,
    source: 'deterministic' | 'groq' | 'gemini',
  ): Promise<void> {
    await this.repo.updateBallCommentary(matchId, seq, commentary, source);
    const cached = this.hotCache.get(matchId);
    const ball = cached?.cycleBalls.find((b) => b.seq === seq);
    if (ball) {
      ball.commentary = commentary;
      ball.commentarySource = source;
    }
    await this.eventBus.publish({
      type: 'commentary',
      matchId,
      seq,
      commentary,
      source,
    });
  }

  /**
   * Keeps hot in-memory cache coherent across multiple hub instances (G1 Redis Pub/Sub).
   * Idempotent: ignores any ball whose seq is already applied locally.
   */
  syncExternalEvent(event: HubEvent): void {
    const cached = this.hotCache.get(event.matchId);
    if (!cached) return;

    if (event.type === 'ball') {
      if (event.seq <= cached.record.currentSeq) return;
      if (event.match.matchCycle > cached.record.matchCycle) {
        cached.cycleBalls = [];
        cached.innings1Runs = 0;
      }
      cached.record = {
        ...cached.record,
        status: event.match.status,
        matchCycle: event.match.matchCycle,
        currentSeq: event.seq,
        currentInnings: event.match.currentInnings,
        target: event.match.target,
        resultText: event.match.resultText,
        updatedAt: event.match.updatedAt,
      };
      if (!cached.cycleBalls.some((b) => b.seq === event.seq)) {
        cached.cycleBalls.push(event.ball);
      }
      if (event.ball.innings === 1) {
        cached.innings1Runs = cached.cycleBalls
          .filter((b) => b.innings === 1)
          .reduce((sum, b) => sum + b.totalRuns, 0);
      }
      return;
    }

    if (event.type === 'commentary') {
      const ball = cached.cycleBalls.find((b) => b.seq === event.seq);
      if (ball) {
        ball.commentary = event.commentary;
        ball.commentarySource = event.source;
      }
      return;
    }

    if (event.type === 'match_state') {
      if (event.match.matchCycle > cached.record.matchCycle) {
        cached.cycleBalls = [];
        cached.innings1Runs = 0;
      }
      cached.record = {
        ...cached.record,
        status: event.match.status,
        matchCycle: event.match.matchCycle,
        currentSeq: Math.max(cached.record.currentSeq, event.match.currentSeq),
        currentInnings: event.match.currentInnings,
        target: event.match.target,
        resultText: event.match.resultText,
        updatedAt: event.match.updatedAt,
      };
    }
  }
}
