# Krikbuzz Live — Engineering, Security, Design & Workflow Rules

These rules govern every line of code, configuration, and UI built in this repository. They are non-negotiable across all phases.

---

## 1. Git & Delivery Workflow
1. **Branch Discipline:** Work exclusively on the `AI` branch. Never commit or push directly to `main`.
2. **Milestone Commits:** Commit and push to `origin/AI` only after completing a meaningful, verified milestone (passing relevant tests/checks). Use clean Conventional Commits (`feat:`, `fix:`, `docs:`, `test:`, `chore:`, `perf:`, `sec:`).
3. **Progress Tracking:** Update `PROGRESS.md` at every milestone so completed, in-progress, and remaining work stays accurate.
4. **Zero Code Until Approved:** Follow the phase plan strictly; maintain clean separation of concerns across `apps/api`, `apps/web`, `packages/shared`, and `tests/`.

---

## 2. Zero-Rupee (₹0) & Portability Constraint
1. **Zero Paid Dependencies:** Every database, cache/pub-sub, LLM provider, push notification mechanism, hosting target, and build tool must operate 100% on free tiers without requiring credit cards or paid subscriptions.
2. **Local-First Parity:** The entire platform must run end-to-end locally with zero external paid accounts (Docker Postgres + Docker Redis or in-memory adapter + free-tier/local AI fallback).
3. **Free-Tier Quota Protection:**
   - Never burn finite daily API/Redis quotas on idle loops or redundant polling.
   - Use in-memory hot match state on the API server backed by async/atomic Postgres writes, and publish via Redis Pub/Sub only for cross-instance fan-out.
   - Route AI calls through a multi-provider circuit-breaker (Groq free tier -> Gemini free tier -> deterministic local engine) so rate limits never degrade core functionality.

---

## 3. Clean Folder Architecture
- `apps/api/` — Backend API, WebSocket Hub, Ball Simulator, Cricket Engine, AI Services (strictly layered: `routes -> controllers/handlers -> services -> repositories`).
- `apps/web/` — Next.js App Router mobile-first PWA client (`app/`, `components/`, `hooks/`, `lib/`, `styles/`).
- `packages/shared/` — Single source of truth for TypeScript interfaces, Zod validation schemas, cricket scoring utilities, and error codes.
- `tests/` — Contract tests (exact hackathon spec), unit tests (cricket math, prediction scoring, replay ordering, rate limiter), and concurrency load tests (50+ WS clients).
- `docs/` — Architecture specs, foresight matrices, and runbooks.
- **No circular imports.** Shared types live in `packages/shared`. No business logic inside React components or Express/Fastify route handlers.

---

## 4. Contract & Correctness Rules
1. **Exact Hackathon Contract Compliance:**
   - `GET /api/health` -> `{ "status": "ok" }`
   - `POST /api/auth/signup` & `POST /api/auth/login` -> `{ "token": "...", "user": {...} }`
   - `GET /api/matches`
   - `GET /api/matches/:id/balls?since=<seq>` -> `{ "balls": [...] }` (strictly `seq > since`, ascending)
   - `WS /ws?matchId=<id>&since=<seq>` -> JSON `{ "type": "ball", "seq": <int>, ... }`
   - `POST /api/matches/:id/predictions` `{ innings, over, bucket }` (`0-5`, `6-10`, `11+`)
   - `GET /api/matches/:id/leaderboard`
   - `POST /api/matches/:id/chat` `{ text }` (rate limit: 5 msgs / 10s; AI moderation blocks abuse with HTTP `422`)
   - `POST /api/matches/:id/ask` `{ question }` -> `{ "answer": "..." }`
   - `POST /api/matches/:id/simulate` (strictly `admin` role enforced server-side)
2. **Cricket Math Accuracy:**
   - Overs increment ONLY on legal deliveries (exclude `wide` and `no_ball` from legal ball count, while still adding their runs + extras to team total and run rate).
   - Sequence numbers (`seq`) are strictly monotonic positive integers per match (`1, 2, 3...`), assigned atomically inside a DB transaction / serialized match writer.
3. **Replay-Before-Live Guarantee:**
   - On WebSocket connect with `since=<seq>`, buffer incoming live balls for that socket while querying missed balls (`seq > since`), flush missed balls in strict ascending `seq` order, deduplicate any overlap by `seq`, then drain buffered live balls seamlessly. Never drop or reorder a ball.

---

## 5. Hardcore Security Rules
1. **Authentication & RBAC:**
   - Passwords hashed with Argon2id (or bcrypt cost >= 12). Never return password hashes in any API payload.
   - Sign JWTs with strong secret (`HS256` min 256-bit or `EdDSA`), short expiry + clean validation, strict `Bearer` token parsing.
   - Default signup role is ALWAYS `fan` — ignore any `role` field passed in public signup payloads (prevent privilege escalation).
   - Server-side middleware enforces `admin` role on `/simulate` and any privileged endpoints.
2. **Input Validation & Injection Defense:**
   - Validate 100% of request bodies, query params, and WS handshake params with strict Zod schemas. Reject unknown/malformed inputs with `400`.
   - Use parameterized SQL queries exclusively. Zero string interpolation in SQL.
   - Sanitize chat and commentary text; React/DOM escaping only (never `dangerouslySetInnerHTML`).
3. **HTTP & WebSocket Hardening:**
   - Security headers via Helmet/custom middleware (CSP, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, strict CORS allowlist).
   - Auth endpoint brute-force rate limiting (IP + account).
   - WebSocket hardening: max payload size limit (e.g., 16 KB), heartbeat/ping-pong dead-connection pruning, per-IP connection cap, graceful backpressure handling on slow consumers (`bufferedAmount` guard so one slow client never stalls the hub).
4. **AI Guardrails & Prompt-Injection Defense:**
   - Wrap user inputs (`chat`, `ask`) in explicit data delimiters; never interpolate raw user strings into system instructions.
   - "Ask the match" (`POST /api/matches/:id/ask`) MUST compute all numbers/facts in deterministic TypeScript from stored DB/memory state; the LLM only phrases the answer from verified facts and MUST refuse out-of-scope or unanswerable questions without fabricating numbers.
   - Ball commentary (`M6a`) MUST use only the single delivery's structured data (and immediate match score state) and MUST NEVER block or delay the `<500ms` WebSocket ball broadcast.

---

## 6. Performance & Load Rules
1. **Sub-500ms Broadcast Budget:** Ball commit -> WS fan-out to 50+ concurrent clients must complete well under `500ms` (target `<100ms` server-side).
2. **Non-Blocking Hot Path:** Never `await` an external LLM HTTP call inside the ball ingestion -> WS broadcast critical path.
3. **Zero N+1 Queries:** Maintain an in-memory match scoreboard & recent-ball ring buffer per active match, synchronized with Postgres transactions and Redis Pub/Sub for multi-instance fan-out.
4. **Database Discipline:** Proper composite indexes (`(match_id, seq)`, `(match_id, innings, over)`, `(user_id, match_id, innings, over)` unique constraint for 1-prediction-per-fan-per-over).

---

## 7. UI / UX Craft Rules (Zero AI Slop)
All UI must obey `DESIGN.md` plus these strict invariants derived from **Astryx** (`@astryxdesign/core` MCP), **Hallmark Floor**, **Unslop**, **Apple Design**, and **21st.dev**:
1. **No AI Slop:** Zero purple-to-blue gradients, zero glowing orbs/cards/pills, zero gradient text, zero emoji icons (`🔥`, `✨`, `🚀`), zero hype copy (`AI-powered`, `Supercharge`, `Magic`), zero tracked-uppercase labels (`NAVIGATION`, `LIVE SCORE`). Use sentence case everywhere.
2. **Astryx Component Discipline:** Prefer semantic components, rows (`Table`, `List`/`Item` with dividers) over card-wrapped dense lists, `Badge` for counts only (`StatusDot`/`Token` for live status), controlled inputs (`value` + `onChange`), and `useChatDictation` / `useStreamingText` / `ChatLayoutScrollButton` where appropriate. Never invent props — verify with `astryx component <Name>` first.
3. **Token Discipline:** Every color, radius, spacing step (4px grid), typography scale, and motion curve must reference `DESIGN.md` tokens (`--color-*`, `--space-*`, `--radius-*`). No arbitrary `mt-[13px]` or inline hex codes.
4. **Tabular Numerals:** Every score, over, run rate, sequence number, timer, and leaderboard point uses `font-variant-numeric: tabular-nums`.
5. **4-State Completeness:** Every data-driven region implements **Loading** (shaped skeleton), **Empty** (clear context + next action), **Error** (actionable retry), and **Full** states.
6. **Fluid, Accessible Motion:**
   - Instant press feedback (`pointerdown`), `44px` minimum mobile touch targets, `:focus-visible` ring on every interactive control.
   - Animate `transform` and `opacity` only (`never transition: all`, never animate `width`/`height`/`top`/`left`).
   - Full `@media (prefers-reduced-motion: reduce)` support.
   - Icons from a single set (`lucide-react`), `16px`/`18px`, `1.5` stroke width.

---

## 8. Testing & Verification Standards
1. **Contract Test Suite:** Automated tests verifying every endpoint, auth role boundary, replay ordering, prediction locking/scoring, chat 5/10s rate limit + `422` moderation, and grounded AI refusal.
2. **50-Client Realtime Benchmark:** Automated WS load script proving 50+ concurrent clients receive every ball `<1s` (target `<500ms`) and reconnect replay has zero gaps or duplicates.
3. **Zero Unverified Claims:** Only mark items `[x]` in `PROGRESS.md` after running and observing passing tests/checks.
