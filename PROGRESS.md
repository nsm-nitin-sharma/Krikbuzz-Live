# Krikbuzz Live — Project Progress Tracker

**Current Phase:** Phase 5 — Complete & Verified (All Mandatory M1–M7, Good-to-Have G1–G2, Bonus +30, Contract Suite, 50-Client Load Test, Live G1 Redis Test & Free Deploy Configs Complete)  
**Active Branch:** `AI` (never commit directly to `main`)  
**Budget Target:** ₹0 / $0 (100% Free-Tier & Local-First)

---

## Legend
- `[x]` Completed & Verified
- `[~]` In Progress
- `[ ]` Not Started

---

## Phase 0 — Governance, Design Language & Architecture
- [x] Initialize GitHub remote (`origin` -> `nsm-nitin-sharma/Krikbuzz-Live`) with `main` and `AI` branches
- [x] Read global UI/UX skills (`hallmark`, `unslop`, `apple-design`) & actively inspect MCP servers (`astryx` tools: `theme_list`, `docs`, `build`, `search`; `21st` guide)
- [x] Create `RULES.md` and `.agents/rules/krikbuzz.md` (engineering, security, zero-cost, anti-slop rules)
- [x] Create `DESIGN.md` (locked Broadcast Telemetry & Floodlit Pavilion design system)
- [x] Create `docs/ARCHITECTURE.md` (system design, zero-rupee infra, performance & security foresight matrix)
- [x] Create `README.md` (full hackathon & enterprise overview for GitHub)
- [x] Scaffold clean folder architecture (`apps/api`, `apps/web`, `packages/shared`, `tests/contract`)
- [x] Complete `/grill-me` design & architecture interview — locked all 24 decisions in `docs/DECISIONS.md`

---

## Phase 1 — Shared Contracts, Database Schema & Auth (M1)
- [x] Initialize monorepo workspace (`package.json`, `tsconfig.base.json`, `packages/shared`, `npm` workspaces)
- [x] Save verbatim hackathon spec (`docs/HACKATHON_SPEC.md`), root `ARCHITECTURE.md`, `.gitignore`, `.env.example`
- [x] Define Zod validation schemas & TypeScript contracts in `packages/shared`
- [x] Implement pure cricket math (`formatOvers`, `computeRunRate`, `computeInningsScorecard`, `toRibbonBall`) & prediction engine (`bucketForRuns`, `scorePrediction`, `isOverLocked`)
- [x] Design Drizzle PostgreSQL schema & migration SQL (`apps/api/src/db/schema.ts`, `drizzle/0000_init.sql`, `migrate.ts`, `seed.ts`)
- [x] Implement `GET /api/health` -> `{ "status": "ok" }`
- [x] Implement `POST /api/auth/signup`, `POST /api/auth/login`, `GET /api/auth/me` with `scrypt` (`timingSafeEqual`), 24h Bearer JWT, and server-enforced `fan` / `admin` RBAC
- [x] Implement security middleware (`@fastify/helmet`, strict CORS, rate limiting, generic `401` timing defense, `.strict()` signup blocking `role` escalation) + OpenAPI `/docs`
- [x] Passing unit & integration tests (`@krikbuzz/shared`: 7/7, `@krikbuzz/api`: 5/5) + clean `build` and `typecheck`

---

## Phase 2 — Live Feed, Ball Simulator & Sub-500ms WebSocket Hub (M2, M3, G1)
- [x] Build atomic ball ingestion pipeline (`PgMatchRepository` + `InMemoryMatchRepository`, monotonic `seq` per match, legal-ball overs, runs, wickets, run rate, batter/bowler stats, cycle pruning)
- [x] Build always-live `demo` match simulator (5-over IND vs AUS, `2.5s/ball`, looping forever with strictly monotonic `seq` across cycles)
- [x] Build admin-only `POST /api/matches/:id/simulate` endpoint (`start`, `pause`, `step`, `reset`, `set_speed`, custom deliveries)
- [x] Build `GET /api/matches`, `GET /api/matches/:id`, and `GET /api/matches/:id/balls?since=<seq>`
- [x] Build native `ws` hub at `WS /ws?matchId=<id>&since=<seq>` with:
  - [x] Atomic replay-before-live buffer (zero missed or duplicate balls on reconnect)
  - [x] `O(1)` JSON pre-serialization + backpressure guard (`bufferedAmount` protection)
  - [x] Heartbeat ping/pong dead-socket cleanup & per-IP connection cap
- [x] **G1:** Add Redis Pub/Sub adapter (`ioredis`) enabling horizontal scaling across 2+ WS hub instances (with automatic in-memory fallback when `REDIS_URL` is unset)
- [x] Passing tests (`@krikbuzz/api`: 10/10 including 50-client `<500ms` WS fan-out, reconnect replay, and 2-instance Pub/Sub)

---

## Phase 3 — Predictions, Leaderboard, Fan Chat & AI Services (M4, M5, M6, G2)
- [x] **M4 Predictions & Leaderboard:**
  - [x] `POST /api/matches/:id/predictions` (`0-5`, `6-10`, `11+`), server-side over-locking (including first-ball wide lock), DB unique constraint rejecting duplicates with `HTTP 409`, `GET /api/matches/:id/predictions/me`
  - [x] Automated over-end scoring (`10` exact / `3` adjacent / `0` miss) & live `GET /api/matches/:id/leaderboard` (strictly empty initially) + WS leaderboard push
- [x] **M5 Fan Chat:**
  - [x] `GET /api/matches/:id/chat` (last 50) & `POST /api/matches/:id/chat` with exact sliding-window rate limit (`5 messages / 10 seconds`, `HTTP 429` + `Retry-After`)
  - [x] Dual-layer moderation (de-obfuscated English + Hindi/Hinglish local filter + Groq/Gemini JSON classifier) blocking abuse/links/injection with `HTTP 422`
  - [x] Real-time chat fan-out over WS
- [x] **M6 & G2 AI Engine (Resilient Router: Groq -> Gemini -> Deterministic Fallback + Circuit Breaker):**
  - [x] **M6a:** Non-blocking 1-line ball commentary upgrade (`"type": "commentary"`) generated strictly from single-delivery JSON data
  - [x] **M6b:** `POST /api/matches/:id/ask` (auth-gated + `6 reqs / 60s` quota shield) — deterministic stats + Hindi/Hinglish support + refusal guardrails + `verifyNumericGrounding` hallucination blocker
  - [x] **G2:** AI innings summary with 3 grounded highlights auto-generated on innings end (`GET /api/matches/:id/summaries` + WS push)
- [x] Passing tests (`@krikbuzz/shared`: 7/7, `@krikbuzz/api`: 14/14) + clean `build` and `typecheck`

---

## Phase 4 — Mobile-First Enterprise Web Client & PWA (M7, Bonus)
- [x] Consult global `astryx` & `21st` MCPs + `DESIGN.md` / Hallmark / Unslop / Apple Design before building UI
- [x] Scaffold Next.js 15 App Router PWA (`apps/web`) with Light-first **Daylight Paper** + Dark **Floodlit Pavilion** toggle (`globals.css`, `layout.tsx`, `manifest.json`, `sw.js`, `icon.svg`)
- [x] Build sticky translucent Live Scoreboard & animated **Live Over Ribbon** (`ScoreboardHeader.tsx`, `tabular-nums`, offline cache banner)
- [x] Build Ball-by-Ball Commentary Feed + G2 3-highlight Innings Summary card (`BallFeed.tsx`)
- [x] Build Batting/Bowling Scorecard, Fall of Wickets & inline SVG Manhattan chart (`ScorecardPanel.tsx`)
- [x] Build Over Prediction Lock Card & empty-by-default Live Leaderboard (`PredictionsPanel.tsx`)
- [x] Build Real-Time Fan Chat with scroll-jump button, rate-limit countdown & `422` moderation feedback (`FanChatPanel.tsx`)
- [x] Build Login-gated *"Ask the match"* with RAF-smoothed `useStreamingText` + **Bonus: Voice *"Ask the match"*** (`useVoiceDictation`, `en-IN` Web Speech API)
- [x] Build server-role-gated Admin Match Control drawer (`AdminDrawer.tsx`, fixed `customBall` random-wicket bleed bug)
- [x] **Bonus:** Offline-capable PWA scorecard caching (`sw.js` + `localStorage` snapshot hydration)
- [x] **Bonus:** Free Web Push Notifications for wickets (`pushRepository.ts`, `pushService.ts`, `routes/push.ts`, `sw.js` push handler, header bell toggle)
- [x] Optional synthesized Web Audio + haptic cues on Wicket/6/4 (`sound.ts`, muted by default)
- [x] Passes `next build` (29.2 kB `/` route), `typecheck`, **21/21 tests**, and Hallmark `sloplint.mjs` (**0 FAIL, 0 REFLEX**)

---

## Phase 5 — Verification, Contract Suite, Load Test & Docs (Evaluation Checklist)
- [x] Enterprise audit fixes: CORS `403` status code, resilient `RedisEventBus.publish()` fallback, multi-instance `MatchService.syncExternalEvent()` cache coherence (`G1`), and `/api/ready` readiness endpoint
- [x] Automated E2E Contract & Security Test Suite (`tests/contract/contract.mjs`, `npm run test:contract`) — **PASS** over real HTTP + real WebSocket (auth, RBAC, legal-ball math, replay, predictions lock/score/no-double, chat 5/10s `429` + English/Hinglish/injection `422`, Ask grounding & refusal, push VAPID, SQLi-safe paths)
- [x] **Realtime Load Test (`npm run test:load`):** 50 concurrent WS clients × 5 rounds — **100% delivered in 6–14 ms end-to-end** (`p50/p95/max < 1 ms` server serialization-to-socket), **10/10 forced-disconnect clients replayed `[6, 7, 8]` in strict order (0 gaps, 0 dupes)**
- [x] **Multi-Instance Redis Pub/Sub Test (`npm run test:redis`):** 2 separate Fastify+WS hub instances over live Redis Cloud delivered `seq #1` from Instance 1 → Instance 2 in **102 ms** with hot cache synced (`G1`)
- [x] Free-tier deployment & CI artifacts: `Dockerfile` (non-root Node 22 Alpine), `.dockerignore`, `render.yaml`, `.github/workflows/ci.yml`, and `docs/DEPLOY.md` (Vercel + Render + Supabase + Redis Cloud + cron-job.org)
- [x] Final verbatim hackathon spec audit updated in `docs/HACKATHON_SPEC.md`

---

## Evaluation Checklist Coverage Map
| Area | Points | Status | Target Phase |
| --- | :---: | :---: | --- |
| Auth & roles (server RBAC) | 10 | `[x]` | Phase 1 & 5 |
| Live feed & data model (seq, replay, scorecard) | 12 | `[x]` | Phase 2 & 5 |
| Realtime (50 clients <1s, reconnect replay) | 20 | `[x]` | Phase 2 & 5 |
| Predictions & leaderboard (lock, score, no double) | 15 | `[x]` | Phase 3 & 5 |
| Fan chat (realtime, 5/10s limit, AI mod 422) | 10 | `[x]` | Phase 3 & 5 |
| AI features (grounded commentary, Q&A, guardrails) | 18 | `[x]` | Phase 3 & 5 |
| Engineering (contract/unit tests, docs, commits, UX) | 15 | `[x]` | Phase 0–5 |
| Bonus (Wicket Push, Offline PWA, Voice Ask) | +30 | `[x]` | Phase 4 & 5 |
| **Total** | **130** | **130/130 ready** | |
