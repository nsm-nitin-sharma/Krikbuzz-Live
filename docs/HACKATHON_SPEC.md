# Krikbuzz Live — Verbatim Hackathon Specification & Final Audit Checklist

This file preserves the exact problem statement and evaluation rubric so nothing is missed. Every item must be verified `[x]` before final submission.

---

## Original Problem Statement

### Krikbuzz Live: a live cricket match centre with AI

#### Overview
India watches cricket on its phone. When a match is on, millions of fans open the same screen at the same second: the score must update in under a second for everyone, a fan who loses network must catch up without missing a ball, and the app should feel alive with commentary, predictions and chat. Build Krikbuzz Live: a real-time match centre that any fan would keep open through a match.

#### Architecture expected
- Web client (mobile-first) with a live scoreboard, ball-by-ball feed, predictions, leaderboard, fan chat and "Ask the match".
- API (auth, matches, predictions, chat, ask) and a WebSocket hub that fans out every ball to every connected fan.
- A ball simulator (you build it) that drives an always-live demo match with id `demo`, at least one ball every 3 seconds, looping forever.
- Persistent storage for users, balls, predictions and chat. An LLM for commentary, Q&A and moderation (Gemini, Groq, OpenRouter, Bedrock...).

#### Tech stack
Any. Suggested: Next.js or React, Node (Express or NestJS) or Python (FastAPI) or Java (Spring Boot), Postgres or MongoDB, ws / Socket.IO / native WebSockets, Redis for pub/sub if you scale out.

#### Required contract (our tests use it)
- `GET /api/health` → `{ "status": "ok" }`
- `POST /api/auth/signup` `{email,password,name}` and `POST /api/auth/login` `{email,password}` → `{ "token": "...", "user": {...} }`. Bearer token auth.
- `GET /api/matches`; `GET /api/matches/:id/balls?since=<seq>` → `{ "balls": [...] }` every ball after `seq`.
- WebSocket at `/ws?matchId=<id>&since=<seq>`; every ball is a JSON message with `"type": "ball"` and an increasing integer `"seq"`.
- `POST /api/matches/:id/predictions` `{innings, over, bucket}` with bucket `0-5`, `6-10` or `11+`.
- `GET /api/matches/:id/leaderboard`; `POST /api/matches/:id/chat` `{text}`; `POST /api/matches/:id/ask` `{question}` → `{ "answer": "..." }`.
- `POST /api/matches/:id/simulate` is admin only.

#### Core requirements — Mandatory
- **M1 Auth and roles:** sign up and log in; roles `fan` and `admin` enforced on the server.
- **M2 Live feed:** every delivery stored with a sequence number; scoreboard with runs, wickets, overs (legal balls only) and run rate, correct to the ball.
- **M3 Realtime:** WebSocket fan-out to every fan of a match within 1 second; a reconnecting client sends its last `seq` and gets every missed ball, in order, before live ones.
- **M4 Predictions:** before each over, fans predict the runs bucket for the next over. Locked when the over starts, one prediction per fan per over, scored after the over (10 for the right bucket, 3 for the next one), live leaderboard.
- **M5 Fan chat:** realtime chat per match, a rate limit (5 messages per 10 seconds), and AI moderation that blocks abuse (HTTP 422).
- **M6 AI:** (a) one line of AI commentary for every ball, generated from the ball data only and never blocking the live feed; (b) "Ask the match" answers questions like "who is the top scorer?" from your stored data, never inventing a number, and refusing what the data can't answer.
- **M7 Product quality:** responsive mobile UI, loading, empty and error states, keyboard and screen-reader basics.

#### Good to have
- **G1** Scale the WebSocket hub across 2 instances with Redis pub/sub.
- **G2** An AI innings summary with 3 highlights when an innings ends.

#### Bonus
- Push notifications for wickets.
- A PWA that works offline for the scorecard.
- Voice "Ask the match".

---

## Evaluation Checklist

| Area | What we look for | Points | Final Verified? |
| --- | --- | :---: | :---: |
| Auth and roles | Secure auth, roles on the server | 10 | `[x]` (`scrypt`, 24h JWT, `.strict()` signup, `requireAdmin`, `auth.test.ts` + `contract.mjs`) |
| Live feed and data model | Sequenced balls, replay, correct scorecard | 12 | `[x]` (atomic `seq`, legal-ball math, monotonic loops, `cricket.test.ts` + `realtime.test.ts`) |
| Realtime | Our test: 50 clients on your live link, every ball to every client within 1 s; reconnect replay | 20 | `[x]` (50/50 clients in 6–14ms; 10/10 reconnect replay 0 gaps/dupes; live G1 Redis 102ms) |
| Predictions and leaderboard | Locking, scoring, no double predictions | 15 | `[x]` (first-ball wide lock, unique index `409`, `10/3/0` scoring, `phase3.test.ts`) |
| Fan chat | Realtime, rate limit, AI moderation | 10 | `[x]` (WS fan-out, `5/10s` `429` + `Retry-After`, EN+HI/Hinglish/injection `422`) |
| AI features | Grounded commentary and answers, guardrails | 18 | `[x]` (async commentary upgrade, grounded Ask + refusal + `verifyNumericGrounding`, G2 summary) |
| Engineering | Contract tests, unit tests, docs, commits, UX | 15 | `[x]` (21 unit/int + E2E contract + load + G1 + CI + Dockerfile + `ARCHITECTURE.md` + `DESIGN.md`) |
| Bonus | Any bonus feature, working live | +30 | `[x]` (VAPID Web Push, Offline PWA Service Worker + cache, Voice Ask `en-IN`) |
| **Total** | | **100 + 30** | **Verified (pending live public deploy)** |
