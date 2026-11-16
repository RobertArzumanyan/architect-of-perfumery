# Architect of Perfumery API (also used for the worker: `node src/jobs/worker.js`)
FROM node:22-alpine AS deps
WORKDIR /app
COPY backend/package.json backend/package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci --omit=dev; else npm install --omit=dev; fi

FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
RUN addgroup -S aop && adduser -S aop -G aop
COPY --from=deps /app/node_modules ./node_modules
COPY backend/ ./
COPY database/ /database/
ENV MIGRATIONS_DIR=/database/migrations SEEDS_DIR=/database/seeds UPLOAD_DIR=/data/uploads
RUN mkdir -p /data/uploads && chown -R aop:aop /data
USER aop
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:4000/health || exit 1
CMD ["node", "src/server.js"]
