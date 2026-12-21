import { z } from 'zod';

// ============================================================
// Auth & Roles (M1)
// ============================================================

export const userRoleSchema = z.enum(['fan', 'admin']);
export type UserRole = z.infer<typeof userRoleSchema>;

/**
 * Public signup schema intentionally omits `role` — server ALWAYS forces 'fan'
 * to prevent privilege escalation.
 */
export const signupSchema = z
  .object({
    email: z.string().trim().toLowerCase().email('Enter a valid email address').max(254),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .max(128, 'Password must be at most 128 characters'),
    name: z
      .string()
      .trim()
      .min(2, 'Name must be at least 2 characters')
      .max(80, 'Name must be at most 80 characters'),
  })
  .strict();

export type SignupInput = z.infer<typeof signupSchema>;

export const loginSchema = z
  .object({
    email: z.string().trim().toLowerCase().email('Enter a valid email address').max(254),
    password: z.string().min(1, 'Password is required').max(128),
  })
  .strict();

export type LoginInput = z.infer<typeof loginSchema>;

export const publicUserSchema = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  name: z.string(),
  role: userRoleSchema,
  createdAt: z.string(),
});

export type PublicUser = z.infer<typeof publicUserSchema>;

export const authResponseSchema = z.object({
  token: z.string(),
  user: publicUserSchema,
});

export type AuthResponse = z.infer<typeof authResponseSchema>;

// ============================================================
// Match & Ball Events (M2, M3)
// ============================================================

export const matchStatusSchema = z.enum(['upcoming', 'live', 'innings_break', 'completed']);
export type MatchStatus = z.infer<typeof matchStatusSchema>;

export const extraTypeSchema = z.enum(['none', 'wide', 'no_ball', 'bye', 'leg_bye']);
export type ExtraType = z.infer<typeof extraTypeSchema>;

export const wicketTypeSchema = z.enum([
  'none',
  'bowled',
  'caught',
  'lbw',
  'run_out',
  'stumped',
  'hit_wicket',
]);
export type WicketType = z.infer<typeof wicketTypeSchema>;

export const ballEventSchema = z.object({
  matchId: z.string().min(1),
  matchCycle: z.number().int().positive(),
  seq: z.number().int().positive(),
  innings: z.union([z.literal(1), z.literal(2)]),
  /** 1-indexed over number (Over 1 = balls 0.1 .. 0.6) */
  over: z.number().int().positive(),
  /** Legal delivery count within this over after this ball (0..6); 0 if extra bowled before first legal ball */
  ballInOver: z.number().int().min(0).max(6),
  isLegal: z.boolean(),
  runsBatter: z.number().int().min(0).max(6),
  runsExtras: z.number().int().min(0).max(5),
  totalRuns: z.number().int().min(0).max(11),
  extraType: extraTypeSchema,
  isWicket: z.boolean(),
  wicketType: wicketTypeSchema,
  striker: z.string().min(1),
  nonStriker: z.string().min(1),
  bowler: z.string().min(1),
  commentary: z.string().nullable(),
  commentarySource: z.enum(['deterministic', 'groq', 'gemini']).default('deterministic'),
  createdAt: z.string(),
});

export type BallEvent = z.infer<typeof ballEventSchema>;

export const batterLineSchema = z.object({
  name: z.string(),
  runs: z.number().int().min(0),
  balls: z.number().int().min(0),
  fours: z.number().int().min(0),
  sixes: z.number().int().min(0),
  strikeRate: z.number().min(0),
  isOut: z.boolean(),
  dismissal: z.string().nullable(),
});

export type BatterLine = z.infer<typeof batterLineSchema>;

export const bowlerLineSchema = z.object({
  name: z.string(),
  legalBalls: z.number().int().min(0),
  overs: z.string(),
  runsConceded: z.number().int().min(0),
  wickets: z.number().int().min(0),
  economy: z.number().min(0),
});

export type BowlerLine = z.infer<typeof bowlerLineSchema>;

export const fallOfWicketSchema = z.object({
  wicketNumber: z.number().int().positive(),
  score: z.number().int().min(0),
  overs: z.string(),
  batter: z.string(),
  over: z.number().int().positive(),
  wicketType: wicketTypeSchema,
});

export type FallOfWicket = z.infer<typeof fallOfWicketSchema>;

export const overSummarySchema = z.object({
  over: z.number().int().positive(),
  runs: z.number().int().min(0),
  wickets: z.number().int().min(0),
  legalBalls: z.number().int().min(0),
  isComplete: z.boolean(),
});

export type OverSummary = z.infer<typeof overSummarySchema>;

export const ribbonBallSchema = z.object({
  seq: z.number().int().positive(),
  label: z.string(),
  outcome: z.enum(['dot', 'run', 'four', 'six', 'wicket', 'extra']),
  isLegal: z.boolean(),
});

export type RibbonBall = z.infer<typeof ribbonBallSchema>;

export const inningsScorecardSchema = z.object({
  innings: z.union([z.literal(1), z.literal(2)]),
  battingTeam: z.string(),
  bowlingTeam: z.string(),
  runs: z.number().int().min(0),
  wickets: z.number().int().min(0).max(10),
  legalBalls: z.number().int().min(0),
  overs: z.string(),
  runRate: z.number().min(0),
  extras: z.object({
    total: z.number().int().min(0),
    wides: z.number().int().min(0),
    noBalls: z.number().int().min(0),
    byes: z.number().int().min(0),
    legByes: z.number().int().min(0),
  }),
  currentOver: z.number().int().positive(),
  currentOverStarted: z.boolean(),
  currentOverBalls: z.array(ribbonBallSchema),
  batters: z.array(batterLineSchema),
  bowlers: z.array(bowlerLineSchema),
  fallOfWickets: z.array(fallOfWicketSchema),
  oversSummary: z.array(overSummarySchema),
});

export type InningsScorecard = z.infer<typeof inningsScorecardSchema>;

export const matchSummarySchema = z.object({
  id: z.string(),
  title: z.string(),
  teamA: z.string(),
  teamB: z.string(),
  oversPerInnings: z.number().int().positive(),
  status: matchStatusSchema,
  matchCycle: z.number().int().positive(),
  currentSeq: z.number().int().min(0),
  currentInnings: z.union([z.literal(1), z.literal(2)]),
  target: z.number().int().positive().nullable(),
  isSimulated: z.boolean(),
  resultText: z.string().nullable(),
  scorecard: inningsScorecardSchema,
  updatedAt: z.string(),
});

export type MatchSummary = z.infer<typeof matchSummarySchema>;

// ============================================================
// Predictions & Leaderboard (M4)
// ============================================================

export const predictionBucketSchema = z.enum(['0-5', '6-10', '11+']);
export type PredictionBucket = z.infer<typeof predictionBucketSchema>;

export const createPredictionSchema = z
  .object({
    innings: z.union([z.literal(1), z.literal(2)]),
    over: z.number().int().positive().max(50),
    bucket: predictionBucketSchema,
  })
  .strict();

export type CreatePredictionInput = z.infer<typeof createPredictionSchema>;

export const leaderboardEntrySchema = z.object({
  rank: z.number().int().positive(),
  userId: z.string().uuid(),
  name: z.string(),
  points: z.number().int().min(0),
  exactHits: z.number().int().min(0),
  adjacentHits: z.number().int().min(0),
  totalPredictions: z.number().int().min(0),
});

export type LeaderboardEntry = z.infer<typeof leaderboardEntrySchema>;

// ============================================================
// Fan Chat (M5)
// ============================================================

export const createChatSchema = z
  .object({
    text: z
      .string()
      .trim()
      .min(1, 'Message cannot be empty')
      .max(300, 'Message must be 300 characters or fewer'),
  })
  .strict();

export type CreateChatInput = z.infer<typeof createChatSchema>;

export const chatMessageSchema = z.object({
  id: z.string().uuid(),
  matchId: z.string(),
  userId: z.string().uuid(),
  userName: z.string(),
  text: z.string(),
  createdAt: z.string(),
});

export type ChatMessage = z.infer<typeof chatMessageSchema>;

// ============================================================
// Ask the Match (M6b)
// ============================================================

export const askQuestionSchema = z
  .object({
    question: z
      .string()
      .trim()
      .min(2, 'Enter a question about the match')
      .max(300, 'Question must be 300 characters or fewer'),
  })
  .strict();

export type AskQuestionInput = z.infer<typeof askQuestionSchema>;

export const askResponseSchema = z.object({
  answer: z.string(),
  grounded: z.boolean(),
  refused: z.boolean().default(false),
  source: z.enum(['deterministic', 'groq', 'gemini']).default('deterministic'),
});

export type AskResponse = z.infer<typeof askResponseSchema>;

// ============================================================
// Admin Simulation Controls (M1 / M2)
// ============================================================

export const simulateRequestSchema = z
  .object({
    action: z.enum(['start', 'pause', 'step', 'reset', 'set_speed']).default('step'),
    intervalMs: z.number().int().min(500).max(10000).optional(),
    customBall: z
      .object({
        runsBatter: z.number().int().min(0).max(6).default(0),
        extraType: extraTypeSchema.default('none'),
        runsExtras: z.number().int().min(0).max(5).default(0),
        isWicket: z.boolean().default(false),
        wicketType: wicketTypeSchema.default('none'),
      })
      .optional(),
  })
  .strict();

export type SimulateRequest = z.infer<typeof simulateRequestSchema>;
