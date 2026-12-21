import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

// ============================================================
// Enums
// ============================================================

export const userRoleEnum = pgEnum('user_role', ['fan', 'admin']);
export const matchStatusEnum = pgEnum('match_status', [
  'upcoming',
  'live',
  'innings_break',
  'completed',
]);
export const extraTypeEnum = pgEnum('extra_type', [
  'none',
  'wide',
  'no_ball',
  'bye',
  'leg_bye',
]);
export const wicketTypeEnum = pgEnum('wicket_type', [
  'none',
  'bowled',
  'caught',
  'lbw',
  'run_out',
  'stumped',
  'hit_wicket',
]);
export const predictionBucketEnum = pgEnum('prediction_bucket', ['0-5', '6-10', '11+']);
export const predictionStatusEnum = pgEnum('prediction_status', ['pending', 'scored']);
export const commentarySourceEnum = pgEnum('commentary_source', ['deterministic', 'groq', 'gemini']);

// ============================================================
// Tables
// ============================================================

export const users = pgTable(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    email: text('email').notNull(),
    name: text('name').notNull(),
    passwordHash: text('password_hash').notNull(),
    role: userRoleEnum('role').notNull().default('fan'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('users_email_unique_idx').on(table.email)],
);

export const matches = pgTable('matches', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  teamA: text('team_a').notNull(),
  teamB: text('team_b').notNull(),
  oversPerInnings: integer('overs_per_innings').notNull().default(5),
  status: matchStatusEnum('status').notNull().default('upcoming'),
  matchCycle: integer('match_cycle').notNull().default(1),
  currentSeq: integer('current_seq').notNull().default(0),
  currentInnings: integer('current_innings').notNull().default(1),
  target: integer('target'),
  isSimulated: boolean('is_simulated').notNull().default(true),
  resultText: text('result_text'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const balls = pgTable(
  'balls',
  {
    id: serial('id').primaryKey(),
    matchId: text('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    matchCycle: integer('match_cycle').notNull().default(1),
    seq: integer('seq').notNull(),
    innings: integer('innings').notNull(),
    over: integer('over').notNull(),
    ballInOver: integer('ball_in_over').notNull(),
    isLegal: boolean('is_legal').notNull().default(true),
    runsBatter: integer('runs_batter').notNull().default(0),
    runsExtras: integer('runs_extras').notNull().default(0),
    totalRuns: integer('total_runs').notNull().default(0),
    extraType: extraTypeEnum('extra_type').notNull().default('none'),
    isWicket: boolean('is_wicket').notNull().default(false),
    wicketType: wicketTypeEnum('wicket_type').notNull().default('none'),
    striker: text('striker').notNull(),
    nonStriker: text('non_striker').notNull(),
    bowler: text('bowler').notNull(),
    commentary: text('commentary'),
    commentarySource: commentarySourceEnum('commentary_source').notNull().default('deterministic'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('balls_match_seq_unique_idx').on(table.matchId, table.seq),
    index('balls_match_cycle_innings_over_idx').on(
      table.matchId,
      table.matchCycle,
      table.innings,
      table.over,
    ),
  ],
);

export const predictions = pgTable(
  'predictions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    matchId: text('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    matchCycle: integer('match_cycle').notNull().default(1),
    innings: integer('innings').notNull(),
    over: integer('over').notNull(),
    bucket: predictionBucketEnum('bucket').notNull(),
    status: predictionStatusEnum('status').notNull().default('pending'),
    actualRuns: integer('actual_runs'),
    pointsAwarded: integer('points_awarded'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('predictions_no_double_idx').on(
      table.matchId,
      table.userId,
      table.matchCycle,
      table.innings,
      table.over,
    ),
    index('predictions_match_lookup_idx').on(table.matchId, table.matchCycle, table.innings, table.over),
  ],
);

export const chatMessages = pgTable(
  'chat_messages',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    matchId: text('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    userName: text('user_name').notNull(),
    text: text('text').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('chat_match_created_idx').on(table.matchId, table.createdAt)],
);

export const inningsSummaries = pgTable(
  'innings_summaries',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    matchId: text('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    matchCycle: integer('match_cycle').notNull().default(1),
    innings: integer('innings').notNull(),
    highlights: jsonb('highlights').$type<string[]>().notNull(),
    summaryText: text('summary_text').notNull(),
    source: commentarySourceEnum('source').notNull().default('deterministic'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('innings_summary_unique_idx').on(table.matchId, table.matchCycle, table.innings),
  ],
);

export const pushSubscriptions = pgTable(
  'push_subscriptions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    matchId: text('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    endpoint: text('endpoint').notNull(),
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('push_endpoint_unique_idx').on(table.endpoint)],
);

export type UserRow = typeof users.$inferSelect;
export type NewUserRow = typeof users.$inferInsert;
