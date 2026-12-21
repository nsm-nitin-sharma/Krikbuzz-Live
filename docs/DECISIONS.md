# Krikbuzz Live — Locked Product & Architecture Decisions

All decisions resolved during the pre-build `/grill-me` review (2026-12-21). Every phase must follow these without drift.

| # | Area | Locked Decision |
| --- | --- | --- |
| 1 | **Target Deployment** | Live free-tier public URL (Vercel Free + Render Free w/ keep-alive cron); add optional Docker/local startup if helpful |
| 2 | **Backend Stack** | Node.js (v26) + TypeScript + **Fastify** + native **`ws`** + OpenAPI **`/docs`** |
| 3 | **Package Manager** | **npm workspaces** (pre-installed, zero extra setup) |
| 4 | **Frontend Stack** | **Next.js** (App Router, TypeScript) + **Astryx** (`@astryxdesign/core`) + custom `DESIGN.md` tokens |
| 5 | **Database & ORM** | **Supabase PostgreSQL** (free tier, no card) + **Drizzle ORM** |
| 6 | **Pub/Sub (`G1`)** | **Redis Cloud** free tier (30MB, no daily cmd cap) via `ioredis` + automatic in-memory fallback when `REDIS_URL` is unset |
| 7 | **LLM Providers** | **Groq** (`llama-3.1-8b-instant` / `llama-3.3-70b-versatile`) + **Google Gemini** Flash fallback + deterministic local safety net |
| 8 | **Commentary (`M6a`)** | Emit `"type": "ball"` immediately (`<50ms`) with grounded instant line; push `"type": "commentary"` async when Groq/Gemini upgrades it (saved to DB) |
| 9 | **Demo Match (`demo`)** | **5-over mini T20** per innings at **2.5s/ball** (~2.5 min/innings), **IND vs AUS** (clearly labeled Live Simulation) |
| 10 | **`seq` Across Loops** | Keep `seq` **strictly increasing forever** across match cycles (prune old archived cycles) so `since=<seq>` replay never breaks |
| 11 | **Seeded Matches** | 3 matches: `demo` (always-live IND vs AUS), `eng-sa-sim` (manual admin sandbox), `pak-nz-classic` (completed showcase w/ summary) |
| 12 | **Auth & Access (`M1`)** | Guests view live score, feed, leaderboard, chat history. **Login required** for Predictions, posting Chat, AND **Ask the Match** (protects AI quotas). **Admin** required for `/simulate` |
| 13 | **JWT & Admin Seed** | **24h** signed Bearer JWT; min 8-char password; admin seeded exclusively from `ADMIN_EMAIL` / `ADMIN_PASSWORD` env vars (never via signup) |
| 14 | **Predictions (`M4`)** | **Immutable once placed** (`HTTP 409` on duplicates & already-started overs); extras count in over total; `10` exact / `3` adjacent |
| 15 | **Leaderboard Init** | Strictly **empty** until real fans sign up and score points (zero fabricated data) |
| 16 | **Fan Chat (`M5`)** | English + **Hindi/Hinglish** abuse moderation (Layer 1 local + Layer 2 Groq 8B -> `HTTP 422`), max `300` chars, sender name shown, load last `50` msgs |
| 17 | **Rate Limits** | Chat: `5 msgs / 10s` (`HTTP 429 + Retry-After`). Ask: `6 reqs / 60s` per user |
| 18 | **Bonus (+30 pts)** | Build **all three**: Wicket Web Push (VAPID), Offline PWA Scorecard, Voice *"Ask the match"* (`useChatDictation` / Web Speech API) |
| 19 | **Theme Default** | **Light-first ("Daylight Paper")** default + Dark toggle ("Floodlit Pavilion") persisted in `localStorage` |
| 20 | **Scorecard & Chart** | Compact live header + full Batting/Bowling table + Fall of Wickets + 1 inline SVG **Runs-per-Over (Manhattan)** chart |
| 21 | **Sound & Haptics** | Off by default with quiet header toggle; synthesized Web Audio (no MP3 files) + vibrate on Wicket / 6 / 4 |
| 22 | **Admin UI** | In-app **Admin Control Drawer** (gated by `user.role === "admin"`, server-enforced) for start/pause/speed/custom balls |
| 23 | **Language** | English UI & commentary; Hindi/Hinglish supported in chat moderation & Ask query understanding |
| 24 | **Tests & Commit Cadence** | Unit + Contract + 50-client WS load test (`npm run test:load`) + OpenAPI `/docs`; push to `origin/AI` at the end of each verified phase (Phases 1–5) |
