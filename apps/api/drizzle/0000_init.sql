-- Krikbuzz Live Initial Schema Migration (PostgreSQL / Supabase)
-- Mirrors apps/api/src/db/schema.ts with strict unique constraints & indexes.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

DO $$ BEGIN
  CREATE TYPE user_role AS ENUM ('fan', 'admin');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE match_status AS ENUM ('upcoming', 'live', 'innings_break', 'completed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE extra_type AS ENUM ('none', 'wide', 'no_ball', 'bye', 'leg_bye');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE wicket_type AS ENUM ('none', 'bowled', 'caught', 'lbw', 'run_out', 'stumped', 'hit_wicket');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE prediction_bucket AS ENUM ('0-5', '6-10', '11+');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE prediction_status AS ENUM ('pending', 'scored');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE commentary_source AS ENUM ('deterministic', 'groq', 'gemini');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  name text NOT NULL,
  password_hash text NOT NULL,
  role user_role NOT NULL DEFAULT 'fan',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique_idx ON users (email);

CREATE TABLE IF NOT EXISTS matches (
  id text PRIMARY KEY,
  title text NOT NULL,
  team_a text NOT NULL,
  team_b text NOT NULL,
  overs_per_innings integer NOT NULL DEFAULT 5,
  status match_status NOT NULL DEFAULT 'upcoming',
  match_cycle integer NOT NULL DEFAULT 1,
  current_seq integer NOT NULL DEFAULT 0,
  current_innings integer NOT NULL DEFAULT 1,
  target integer,
  is_simulated boolean NOT NULL DEFAULT true,
  result_text text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS balls (
  id serial PRIMARY KEY,
  match_id text NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  match_cycle integer NOT NULL DEFAULT 1,
  seq integer NOT NULL,
  innings integer NOT NULL,
  over integer NOT NULL,
  ball_in_over integer NOT NULL,
  is_legal boolean NOT NULL DEFAULT true,
  runs_batter integer NOT NULL DEFAULT 0,
  runs_extras integer NOT NULL DEFAULT 0,
  total_runs integer NOT NULL DEFAULT 0,
  extra_type extra_type NOT NULL DEFAULT 'none',
  is_wicket boolean NOT NULL DEFAULT false,
  wicket_type wicket_type NOT NULL DEFAULT 'none',
  striker text NOT NULL,
  non_striker text NOT NULL,
  bowler text NOT NULL,
  commentary text,
  commentary_source commentary_source NOT NULL DEFAULT 'deterministic',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS balls_match_seq_unique_idx ON balls (match_id, seq);
CREATE INDEX IF NOT EXISTS balls_match_cycle_innings_over_idx ON balls (match_id, match_cycle, innings, over);

CREATE TABLE IF NOT EXISTS predictions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id text NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  match_cycle integer NOT NULL DEFAULT 1,
  innings integer NOT NULL,
  over integer NOT NULL,
  bucket prediction_bucket NOT NULL,
  status prediction_status NOT NULL DEFAULT 'pending',
  actual_runs integer,
  points_awarded integer,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS predictions_no_double_idx
  ON predictions (match_id, user_id, match_cycle, innings, over);
CREATE INDEX IF NOT EXISTS predictions_match_lookup_idx
  ON predictions (match_id, match_cycle, innings, over);

CREATE TABLE IF NOT EXISTS chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id text NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_name text NOT NULL,
  text text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS chat_match_created_idx ON chat_messages (match_id, created_at);

CREATE TABLE IF NOT EXISTS innings_summaries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id text NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  match_cycle integer NOT NULL DEFAULT 1,
  innings integer NOT NULL,
  highlights jsonb NOT NULL,
  summary_text text NOT NULL,
  source commentary_source NOT NULL DEFAULT 'deterministic',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS innings_summary_unique_idx
  ON innings_summaries (match_id, match_cycle, innings);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  match_id text NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  endpoint text NOT NULL,
  p256dh text NOT NULL,
  auth text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS push_endpoint_unique_idx ON push_subscriptions (endpoint);
