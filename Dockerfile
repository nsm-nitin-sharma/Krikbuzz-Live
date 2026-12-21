# Multi-stage lean Dockerfile for Krikbuzz Live API + WebSocket Hub
# Works on Render Free, Koyeb Free, Fly.io, and Hugging Face Spaces (100% free tier)

FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/

RUN npm ci --workspace=@krikbuzz/shared --workspace=@krikbuzz/api --include-workspace-root

COPY packages/shared packages/shared
COPY apps/api apps/api

RUN npm run build --workspace=@krikbuzz/shared && npm run build --workspace=@krikbuzz/api

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

# Non-root user for hardened container security
RUN addgroup -S krikbuzz && adduser -S krikbuzz -G krikbuzz

COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/

RUN npm ci --omit=dev --workspace=@krikbuzz/shared --workspace=@krikbuzz/api --include-workspace-root \
  && npm cache clean --force

COPY --from=builder /app/packages/shared/dist packages/shared/dist
COPY --from=builder /app/apps/api/dist apps/api/dist
COPY --from=builder /app/apps/api/drizzle apps/api/drizzle

USER krikbuzz
EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 4000) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "apps/api/dist/server.js"]
