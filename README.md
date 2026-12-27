# Krikbuzz Live

An enterprise-grade, mobile-first **real-time cricket match centre with AI** — engineered for sub-500ms live ball delivery, seamless offline/reconnect catch-up, locked over predictions, moderated fan chat, and strictly grounded match Q&A, built to run on **₹0 / $0 infrastructure**.

---

## Overview

When millions of fans open a live match at the same second, scores must update in under a second, network drops must recover without missing a single ball, and the experience should feel alive without sacrificing accuracy or security.

**Krikbuzz Live** delivers:
- **Sub-500ms Live Telemetry:** Atomic ball sequencing with native WebSocket fan-out and replay-before-live catch-up.
- **Zero-Hallucination AI:** Non-blocking 1-line ball commentary, data-grounded *"Ask the match"* Q&A with strict refusal guardrails, AI-moderated fan chat (`HTTP 422`), and end-of-innings 3-highlight summaries.
- **Over Prediction Game:** Pre-over bucket predictions (`0-5`, `6-10`, `11+`) with atomic server locking, exact/adjacent scoring (`10` / `3` pts), and live leaderboard.
- **Enterprise Hardening:** Server-enforced RBAC (`fan` / `admin`), Zod input validation, sliding-window rate limiting, WS backpressure protection, and Redis Pub/Sub horizontal scaling across instances.

---

## Architecture

```mermaid
flowchart LR
    Web["Mobile-First PWA (Next.js)"]
    API1["API & WS Hub 1 (Fastify + ws)"]
    API2["API & WS Hub 2 (Fastify + ws)"]
    Sim["Ball Simulator (demo + admin)"]
    AI["Resilient AI Router (Groq / Gemini / Local)"]
    PG[("PostgreSQL")]
    Redis[("Redis Pub/Sub")]

    Web <-->|"REST + WS /ws"| API1
    Web <-->|"REST + WS /ws"| API2
    Sim --> API1
    API1 <--> Redis
    API2 <--> Redis
    API1 --> PG
    API2 --> PG
    API1 -.->|"Async Non-Blocking"| AI
```

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for the full system design and edge-case foresight matrix, and [`DESIGN.md`](DESIGN.md) for the locked design language.

---

## Zero-Cost Tech Stack

| Layer | Technology |
| --- | --- |
| **Frontend** | Next.js (App Router, TypeScript), Custom Token CSS, `lucide-react`, PWA Service Worker, Web Speech API |
| **Backend & Realtime** | Node.js, Fastify, TypeScript, Native `ws` WebSocket Hub, Zod |
| **Database** | Supabase PostgreSQL (free tier) + Drizzle ORM |
| **Pub/Sub Scaling** | Redis Cloud (`ioredis`) for multi-instance WS fan-out + in-process fallback |
| **AI / LLM** | Groq (`8b-instant` / `70b-versatile`) + Google Gemini Flash + deterministic fallback |
| **Hosting** | Vercel Free (`apps/web`) + Render Free (`apps/api`) |
| **Push Alerts** | Standard Web Push API (`web-push` + self-generated VAPID keys) |
| **Testing** | Vitest / Node test runner (Unit, API/WS Contract, 50-client Realtime Load Test) |

---

## API & WebSocket Contract

| Endpoint / Channel | Auth | Description |
| --- | --- | --- |
| `GET /api/health` | Public | Returns `{ "status": "ok" }` |
| `POST /api/auth/signup` | Public | `{email, password, name}` -> `{ "token": "...", "user": {...} }` (`fan` role) |
| `POST /api/auth/login` | Public | `{email, password}` -> `{ "token": "...", "user": {...} }` |
| `GET /api/matches` | Public | Lists active/live matches (includes always-live `demo` match) |
| `GET /api/matches/:id/balls?since=<seq>` | Public | Returns `{ "balls": [...] }` for all deliveries after `seq` |
| `WS /ws?matchId=<id>&since=<seq>` | Public | Streams `{ "type": "ball", "seq": <int>, ... }` with ordered missed-ball replay |
| `POST /api/matches/:id/predictions` | Bearer | `{innings, over, bucket}` (`0-5`, `6-10`, `11+`), locked on over start |
| `GET /api/matches/:id/leaderboard` | Public | Live prediction leaderboard for the match |
| `POST /api/matches/:id/chat` | Bearer | `{text}` — `5 msg / 10s` rate limit + AI moderation (`422` on abuse) |
| `POST /api/matches/:id/ask` | Public/Bearer | `{question}` -> `{ "answer": "..." }` strictly grounded in stored data |
| `POST /api/matches/:id/simulate` | Admin | Admin-only simulation controls (enforced server-side) |

---

## Requirements & Checklist Coverage

### Core (Mandatory)
- **M1 Auth & Roles:** Secure signup/login, Bearer JWT, server-enforced `fan` and `admin` roles.
- **M2 Live Feed:** Monotonic `seq` deliveries, exact scorecard (runs, wickets, legal-ball overs, run rate).
- **M3 Realtime:** `<1s` (target `<500ms`) WS fan-out + ordered reconnect replay from `since=<seq>`.
- **M4 Predictions:** Pre-over bucket predictions (`0-5`, `6-10`, `11+`), over-start locking, 1 prediction/fan/over, `10`/`3` scoring, live leaderboard.
- **M5 Fan Chat:** Realtime chat per match, `5 msg / 10s` rate limit, AI abuse moderation (`HTTP 422`).
- **M6 AI:** Non-blocking 1-line ball commentary from ball data only + grounded *"Ask the match"* with refusal guardrails.
- **M7 Product Quality:** Mobile-first responsive UI, 4-state coverage (loading/empty/error/full), keyboard & screen-reader accessibility.

### Good to Have & Bonus
- **G1:** Horizontal WebSocket hub scaling across 2 instances via Redis Pub/Sub.
- **G2:** AI innings summary with 3 highlights upon innings completion.
- **Bonus:** Wicket Web Push notifications, offline-capable PWA scorecard, Voice *"Ask the match"*.

---

## Repository Structure

```text
Krikbuzz-Live/
├── .agents/rules/       # Workspace rules enforced by AI tooling
├── apps/
│   ├── api/             # Fastify API, WS Hub, Simulator & AI Services
│   └── web/             # Next.js Mobile-First PWA Client
├── packages/
│   └── shared/          # Shared TypeScript contracts, Zod schemas & cricket math
├── docs/                # Architecture & edge-case foresight documentation
├── tests/
│   └── contract/        # Contract, unit & 50-client WS load tests
├── DESIGN.md            # Locked design language & token specification
├── PROGRESS.md          # Live requirement & milestone tracker
├── RULES.md             # Governance, security, zero-cost & UX rules
└── README.md            # Project documentation
```

---

## Verification & Running Locally

```powershell
# 1. Install dependencies & configure .env
npm install
Copy-Item .env.example .env

# 2. Migrate & seed Supabase PostgreSQL
npm run db:migrate
npm run db:seed

# 3. Run API (port 4000) and Web PWA (port 3000)
npm run dev:api
npm run dev:web

# 4. Run full verification suite
npm run build
npm run typecheck
npm test                # 21 unit & integration tests (shared + api)
npm run test:contract   # E2E real HTTP + real WS contract & security suite
npm run test:load       # 50-client WS fan-out (<1s) + reconnect replay benchmark
npm run test:redis      # 2-instance Redis Cloud Pub/Sub verification (G1)
```

### Verified Benchmark Results
- **Unit & Integration Tests:** `21/21 passed` (`@krikbuzz/shared` 7/7, `@krikbuzz/api` 14/14).
- **E2E Contract & Security Suite (`npm run test:contract`):** `PASS` over real HTTP + real WebSocket.
- **50-Client Realtime Load (`npm run test:load`):** `50/50` clients received every ball in **6–14 ms** (`p50/p95/max < 1 ms` server broadcast); `10/10` dropped clients replayed `[6, 7, 8]` in strict order with zero gaps/duplicates.
- **2-Instance Redis Cloud Pub/Sub (`npm run test:redis`):** `seq #1` propagated Instance 1 → Instance 2 in **102 ms** with hot cache sync.

### Deployment (₹0 Free Tier)
See [`docs/DEPLOY.md`](docs/DEPLOY.md) for step-by-step free deployment using **Vercel** (`apps/web`), **Render Free Docker** (`Dockerfile` + `render.yaml`), **Supabase PostgreSQL**, **Redis Cloud**, and **cron-job.org** keep-alive.

---

## Branching Model

- `main` — Production-ready stable branch (merged by owner after verification).
- `AI` — Active development branch where verified milestones are committed and pushed.

---

## Live Deployment

- **Web Client (Vercel):** https://krikbuzz-live-six-mocha.vercel.app/
- **API & WebSocket Hub (Render):** https://krikbuzz-live-api-l03a.onrender.com
- **Health Check:** https://krikbuzz-live-api-l03a.onrender.com/api/health
- **Readiness (`pubsub: "redis"`, `aiEnabled: true`):** https://krikbuzz-live-api-l03a.onrender.com/api/ready

---

## Test Logins & Roles

- **Fan account:** Create any account instantly via the UI (`Sign in` → `Sign up`) or `POST /api/auth/signup`. The server always enforces `role: "fan"`.
- **Admin account:** Configured exclusively via `ADMIN_EMAIL` and `ADMIN_PASSWORD` environment variables (never hardcoded or committed to git).

---

## Feature Status

| Requirement | Status | Notes |
| --- | --- | --- |
| **M1** Auth & Roles | Complete | Signup/login, Bearer JWT, server-enforced `fan`/`admin` RBAC |
| **M2** Live Feed & Scorecard | Complete | Always-live `demo` match (2.5s loop), legal-ball overs, monotonic `seq` |
| **M3** Realtime & Replay | Complete | Verified **50/50** live WS clients (`11–18 ms` spread) + ordered `?since=<seq>` replay |
| **M4** Predictions & Leaderboard | Complete | `0-5`, `6-10`, `11+`, locked on over start, `10/3/0` scoring, no duplicates |
| **M5** Fan Chat | Complete | Realtime WS chat, `5/10s` rate limit (`429`), AI + heuristic moderation (`422`) |
| **M6** AI Commentary & Ask | Complete | Live Gemini commentary (`OverPlanner` batching) + grounded Ask with refusal guardrails |
| **M7** Product Quality | Complete | Responsive mobile-first UI, 4 states, keyboard shortcuts, ARIA basics |
| **G1** Redis Pub/Sub Scaling | Complete | Live Redis Cloud Pub/Sub verified (`pubsub: "redis"`) |
| **G2** AI Innings Summary | Complete | Auto-generated 3-highlight `Gemini summary` on innings completion |
| **Bonus** Offline PWA | Complete | Service Worker caches app shell & `/api/matches` JSON |
| **Bonus** Wicket Web Push | Complete | VAPID-signed push enabled live (`/api/push/vapid-public-key` → `enabled: true`) |
| **Bonus** Voice Ask | Complete | Web Speech API (`en-IN`) mic input in Ask AI panel |

---

## AI Usage Log

- **Runtime AI (in-app):** Google Gemini (`gemini-3.5-flash-lite`) via `apps/api/src/services/aiRouter.ts` with Groq + deterministic fallback for:
  1. Pre-planned, non-blocking 1-line ball commentary (`overPlanner.ts` batches upcoming randomized deliveries into 1 call using private `#` RAM fields).
  2. Grounded *"Ask the match"* Q&A (stats computed deterministically from Postgres; LLM only phrases verified JSON facts with strict refusal guardrails).
  3. Fan chat moderation (instant heuristic + AI classifier blocking abuse and prompt injection with `HTTP 422`).
  4. End-of-innings 3-highlight summaries (`summaryService.ts`).
- **Development assistance:** AI coding assistance (Antigravity) was used to scaffold modules, write unit/contract/load tests, iterate on UI/UX polish, and debug deployment/build issues. All architecture decisions, API contracts, security guardrails, and live production deployments were verified through automated tests (`22/22` unit tests, E2E contract suite, and live 50-client WS load benchmark).
