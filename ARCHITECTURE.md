# Krikbuzz Live — Architecture

This is the top-level architecture specification for **Krikbuzz Live** (requested alongside `README.md`). For the full locked decision log, see [`docs/DECISIONS.md`](docs/DECISIONS.md); for the verbatim hackathon specification, see [`docs/HACKATHON_SPEC.md`](docs/HACKATHON_SPEC.md).

---

## 1. System Overview

```mermaid
flowchart LR
    Client["Next.js Mobile-First PWA (Vercel Free)"]
    API1["API & WS Hub 1 (Fastify + ws, Render Free)"]
    API2["API & WS Hub 2 (Horizontal Scale, G1)"]
    Sim["Ball Simulator (demo 5-over loop + admin)"]
    AI["AI Router (Groq -> Gemini -> Deterministic)"]
    PG[("Supabase PostgreSQL + Drizzle ORM")]
    Redis[("Redis Cloud Pub/Sub (ioredis)")]

    Client <-->|"REST /api/* + WS /ws"| API1
    Client <-->|"REST /api/* + WS /ws"| API2
    Sim -->|"Atomic Ingest (<50ms)"| API1
    API1 <-->|"Publish / Subscribe"| Redis
    API2 <-->|"Publish / Subscribe"| Redis
    API1 -->|"ACID Storage"| PG
    API2 -->|"ACID Storage"| PG
    API1 -.->|"Non-Blocking Async"| AI
```

---

## 2. Monorepo & Layered Code Architecture

```text
Krikbuzz-Live/
├── packages/
│   └── shared/              # Single source of truth: types, Zod schemas, cricket & prediction math
│       └── src/
│           ├── schemas.ts   # API & WS request/response contracts (Zod)
│           ├── cricket.ts   # Pure CricketStateEngine (overs, extras, RR, batter/bowler stats)
│           ├── predictions.ts # Bucket math (0-5, 6-10, 11+), lock & 10/3/0 scoring
│           └── index.ts
├── apps/
│   ├── api/                 # Fastify REST API, Native WS Hub, Simulator, AI Router
│   │   ├── drizzle/         # Versioned SQL migrations
│   │   └── src/
│   │       ├── config/      # Zod-validated env loader
│   │       ├── db/          # Drizzle schema, connection pool, migrate & seed scripts
│   │       ├── repositories/# User/Match/Ball/Prediction/Chat interfaces (PG + test memory)
│   │       ├── services/    # Auth, Password (scrypt), JWT, Simulator, Predictions, AI, Moderation
│   │       ├── plugins/     # Security (Helmet/CORS/RateLimit), Auth/RBAC guards, OpenAPI /docs
│   │       ├── routes/      # Thin HTTP handlers (health, auth, matches, predictions, chat, ask, simulate)
│   │       ├── ws/          # Native ws hub, replay-before-live buffer, Redis Pub/Sub adapter
│   │       ├── app.ts       # Testable Fastify builder (works with app.inject())
│   │       └── server.ts    # Production entrypoint
│   └── web/                 # Next.js App Router + Astryx + Daylight Paper / Floodlit Pavilion PWA
├── tests/
│   └── contract/            # Contract tests & 50-client WS load benchmark
├── docs/
│   ├── DECISIONS.md         # Locked /grill-me decisions
│   ├── HACKATHON_SPEC.md    # Verbatim spec & final checklist
│   └── ARCHITECTURE.md      # Detailed failure-mode & foresight matrix
├── ARCHITECTURE.md          # This document
├── DESIGN.md                # Locked UI/UX design tokens & motion rules
├── PROGRESS.md              # Phase-by-phase build tracker
├── RULES.md                 # Engineering, security, zero-cost & anti-slop rules
└── README.md                # GitHub overview & setup
```

---

## 3. Core Subsystems & Data Flow

### 3.1 Authentication & RBAC (`M1`)
- Passwords hashed with Node built-in `crypto.scrypt` (`N=16384, r=8, p=1, keylen=64`) with a cryptographically random 16-byte salt per user and verified via `crypto.timingSafeEqual` (zero native C++ addon risk on Node 26 / Alpine Docker).
- Public `POST /api/auth/signup` validates strictly via Zod and **always** hardcodes `role: "fan"` (strips/ignores any caller-supplied `role`).
- Admin user is seeded exclusively from `ADMIN_EMAIL` and `ADMIN_PASSWORD` environment variables.
- Tokens are `HS256` JWTs with 24-hour expiration (`Bearer <token>`). Server hooks enforce `requireAuth` (for predictions, chat posting, and `/ask` to protect AI quotas) and `requireAdmin` (for `/simulate`).

### 3.2 Sequenced Live Feed & Cricket Scorecard (`M2`)
- Every delivery is stored with a strictly monotonically increasing integer `seq` per match (`1, 2, 3...`).
- For the always-live 5-over `demo` match (2.5s/ball, `IND vs AUS`), `seq` **never resets** when a match cycle completes and loops — instead `matchCycle` increments and the fresh scoreboard starts on `seq + 1` so reconnecting clients using `since=<seq>` never lose deliveries.
- Overs count **legal deliveries only** (`normal`, `bye`, `leg_bye`, non-extra `wicket`). `wide` and `no_ball` add `1 + extraRuns` to team total and over total, increment `seq`, and leave legal ball count unchanged.

### 3.3 Sub-500ms WebSocket Hub & Reconnect Replay (`M3`, `G1`)
- Native `ws` upgraded at `/ws?matchId=<id>&since=<seq>`.
- **Replay-before-live guarantee:** New sockets enter `REPLAYING` state with an in-memory `liveBuffer[]` queue while missed balls (`seq > since`) are queried in ascending order; DB rows flush first, buffered live balls with `seq > lastFlushedSeq` drain next, then state switches atomically to `LIVE`.
- **Single serialization (`O(1)` per ball)** + `bufferedAmount` slow-consumer guard ensures 50+ concurrent clients stay well under the 1-second contract (target `<100ms` server fan-out).
- **Horizontal scaling (`G1`):** `ioredis` Pub/Sub channel per match (`krikbuzz:match:<id>`) fans out balls/commentary/chat/leaderboard events across multiple hub instances, falling back cleanly to an in-process bus when `REDIS_URL` is unset.

### 3.4 Predictions & Leaderboard (`M4`)
- Buckets: `0-5`, `6-10`, `11+` (extras count in the over total).
- Predictions are **immutable once placed**. A composite `UNIQUE (match_id, user_id, innings, over)` constraint + server check blocks duplicates and already-started overs with `HTTP 409`.
- Scoring triggers automatically when an over completes: `10` points for exact bucket, `3` points for adjacent bucket (`0-5 ↔ 6-10` or `6-10 ↔ 11+`), `0` for `0-5 ↔ 11+`.
- Leaderboard starts strictly empty until real fans score points.

### 3.5 Fan Chat & AI Moderation (`M5`)
- Max `300` characters per message, last `50` messages returned on load.
- Sliding-window rate limit: **`5 messages / 10 seconds`** per user (`HTTP 429` + `Retry-After`).
- Dual-layer moderation (English + Hindi/Hinglish): instant deterministic slur/spam/injection filter (`<1ms`) followed by fast Groq `llama-3.1-8b-instant` JSON classifier -> blocks abuse with **`HTTP 422`**.

### 3.6 Resilient Multi-Provider AI Router (`M6`, `G2`)
- **M6a Commentary:** `"type": "ball"` emits immediately (`<50ms`) with a grounded deterministic line; Groq (`8b-instant`) / Gemini Flash asynchronously upgrades the commentary and emits `"type": "commentary"` (persisted to DB) without ever delaying live scores.
- **M6b Ask the Match:** Requires login (`6 reqs / 60s` per user). All statistics are computed deterministically from stored balls in TypeScript; LLM only phrases verified JSON facts and refuses out-of-scope or unanswerable questions without fabricating numbers. Supports English and Hindi/Hinglish queries.
- **G2 Innings Summary:** Generates 3 grounded highlights automatically when an innings concludes.

---

## 4. Database Schema (Supabase PostgreSQL + Drizzle ORM)

| Table | Key Columns & Constraints |
| --- | --- |
| `users` | `id` (uuid PK), `email` (unique, indexed), `name`, `password_hash`, `role` (`fan` \| `admin`), `created_at` |
| `matches` | `id` (text PK, e.g. `demo`), `title`, `team_a`, `team_b`, `overs_per_innings`, `status`, `match_cycle`, `current_seq`, `innings`, `is_simulated`, `updated_at` |
| `balls` | `id` (serial PK), `match_id` (FK), `match_cycle`, `seq` (unique per `match_id`), `innings`, `over`, `ball_in_over`, `is_legal`, `runs_batter`, `runs_extras`, `total_runs`, `extra_type`, `is_wicket`, `wicket_type`, `striker`, `non_striker`, `bowler`, `commentary`, `commentary_source`, `payload` (jsonb), `created_at` |
| `predictions` | `id` (uuid PK), `match_id` (FK), `user_id` (FK), `match_cycle`, `innings`, `over`, `bucket`, `status`, `actual_runs`, `points_awarded`, `UNIQUE(match_id, user_id, match_cycle, innings, over)` |
| `chat_messages` | `id` (uuid PK), `match_id` (FK), `user_id` (FK), `user_name`, `text`, `created_at` (indexed `(match_id, created_at DESC)`) |
| `innings_summaries` | `id` (uuid PK), `match_id` (FK), `match_cycle`, `innings`, `highlights` (jsonb), `summary_text`, `created_at` |
| `push_subscriptions` | `id` (uuid PK), `user_id` (FK), `match_id`, `endpoint` (unique), `p256dh`, `auth`, `created_at` |

---

## 5. Key Engineering Trade-Offs

| Decision | Trade-Off & Rationale |
| --- | --- |
| **Native `ws` + Redis Pub/Sub vs Socket.IO** | Lower per-message overhead and exact `/ws?matchId=<id>&since=<seq>` contract control; Redis Pub/Sub enables multi-instance fan-out (`G1`) while falling back to in-memory locally. |
| **Pre-planned over buffer (`OverPlanner`) vs per-ball LLM call** | Uses 1 Gemini call per over instead of 6 (~83% fewer tokens/calls) and eliminates visible fallback→Gemini flicker, while ECMAScript hard-private `#` fields keep upcoming deliveries inaccessible in RAM (`<0.01 ms` pop). |
| **Deterministic cricket math + LLM phrasing vs pure LLM Q&A** | Zero hallucinated stats — TypeScript computes runs/overs/SR/top scorer strictly from stored balls, and `verifyNumericGrounding` rejects fabricated numbers at the cost of narrower out-of-scope refusal. |
| **Node built-in `crypto.scrypt` vs `bcrypt`** | Zero native C++ build failures across Windows and Alpine Docker containers while preserving strong salted hashing with `timingSafeEqual`. |
| **Free-tier split (Vercel + Render + Supabase + Redis Cloud)** | Meets the strict ₹0 budget with no credit card; mitigated Render Free sleep via a 10-minute `cron-job.org` `GET /api/health` ping and added offline PWA caching for resilience. |

---

## 6. Security & Zero-Cost Controls

- **Hardening:** Helmet security headers, strict CORS allowlist, Zod validation on 100% of inputs, parameterized Drizzle SQL, auth brute-force rate limit, WS payload cap (16 KB) & heartbeat pruning.
- **Zero-Rupee Budget:** Vercel Free (`apps/web`), Render Free (`apps/api` with keep-alive cron), Supabase Free Postgres, Redis Cloud Free (30MB, no daily command cap), Groq + Gemini free tiers, self-generated VAPID Web Push.
- For detailed edge-case mitigations, see [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).
