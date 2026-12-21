# Krikbuzz Live — ₹0 Free-Tier Production Deployment Guide

Deploy the entire platform publicly with **zero credit card** and **₹0 cost**.

---

## 1. Prerequisites (Free Accounts — Already Done for DB/Redis)
- **Supabase PostgreSQL:** Free tier (500 MB) — copy the **Session pooler** URI (`port 5432`).
- **Redis Cloud:** Free 30 MB database (no daily command cap) — copy `redis://default:<password>@<endpoint>`.
- **LLM Keys:** Free-tier keys from [console.groq.com](https://console.groq.com) and [aistudio.google.com](https://aistudio.google.com).
- **VAPID Keys (Bonus Wicket Push Alerts):** Run locally once:
  ```powershell
  npx web-push generate-vapid-keys
  ```

---

## 2. Backend API + WebSocket Hub (`apps/api`) on Render Free

1. Push your verified `AI` branch (or merge `AI` → `main` once ready).
2. Go to [render.com](https://render.com) → **New + → Blueprint** (or **Web Service → Docker**).
3. Select `nsm-nitin-sharma/Krikbuzz-Live` (uses [`render.yaml`](../render.yaml) and [`Dockerfile`](../Dockerfile)).
4. Fill in the secret environment variables in the Render dashboard:
   - `JWT_SECRET` — **rotate** to a fresh 48-byte secret:
     ```powershell
     node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
     ```
   - `DATABASE_URL` — Supabase Session Pooler URI
   - `REDIS_URL` — Redis Cloud URI
   - `ADMIN_EMAIL`, `ADMIN_PASSWORD` — strong admin credentials (min 8 chars)
   - `CORS_ORIGIN` — your Vercel URL (e.g. `https://krikbuzz-live.vercel.app`)
   - `GROQ_API_KEY`, `GEMINI_API_KEY`
   - `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (`mailto:you@domain.com`)
5. Deploy and verify:
   - `https://<your-render-app>.onrender.com/api/health` → `{ "status": "ok" }`
   - `https://<your-render-app>.onrender.com/api/ready` → confirms `"pubsub": "redis"` & `"aiEnabled": true`
   - `https://<your-render-app>.onrender.com/docs` → interactive OpenAPI UI

### Keep-Alive Cron (Free — Prevents Render Sleep During Judging)
1. Sign up free at [cron-job.org](https://cron-job.org).
2. Create an HTTP `GET` job hitting `https://<your-render-app>.onrender.com/api/health` every **10 minutes**.

---

## 3. Frontend Mobile-First PWA (`apps/web`) on Vercel Free

1. Go to [vercel.com](https://vercel.com) → **Add New → Project** → import `Krikbuzz-Live`.
2. **Important:** Set **Root Directory** to `apps/web`.
3. Add Environment Variables:
   - `NEXT_PUBLIC_API_URL` = `https://<your-render-app>.onrender.com`
   - `NEXT_PUBLIC_WS_URL` = `wss://<your-render-app>.onrender.com/ws` *(note **`wss://`**!)*
   - `NEXT_PUBLIC_VAPID_PUBLIC_KEY` = same public VAPID key as Render
4. Deploy! Then copy the final Vercel domain back into Render's `CORS_ORIGIN`.

---

## 4. Verify the Live Deployment Against the Hackathon Contract

Run our exact automated contract suite and 50-client WS load benchmark against your live URLs:

```powershell
$env:TARGET_URL="https://<your-render-app>.onrender.com"
$env:ADMIN_EMAIL="your-admin-email"
$env:ADMIN_PASSWORD="your-admin-password"
npm run test:contract
npm run test:load
```

---

## 5. Security Checklist Before Final Submission
- [ ] Rotate `JWT_SECRET` and set a strong `ADMIN_PASSWORD` in Render (never reuse dev values shared in chat).
- [ ] Confirm `.env` is NOT tracked in Git (`git ls-files .env` returns empty).
- [ ] Confirm `CORS_ORIGIN` is locked to your exact Vercel domain (not `*`).
- [ ] Confirm `GROQ_API_KEY` and `GEMINI_API_KEY` are set only on Render (never `NEXT_PUBLIC_*`).
