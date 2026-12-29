# The images a real clinic runs. Built by compose.prod.yaml, one target for each service.

FROM node:24-slim AS api-build
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY api/package.json api/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY api .
# The client is written from the schema file. No database is asked.
RUN DATABASE_URL=mysql://none npx prisma generate && npx nest build
USER node

# Brings the database up to date, then stops.
FROM api-build AS migrate
CMD ["npx", "prisma", "migrate", "deploy"]

FROM node:24-slim AS api-packages
WORKDIR /app
COPY api/package.json api/package-lock.json ./
# The Prisma command line comes along as an optional partner of its client. The server never runs it.
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund \
  && rm -rf node_modules/prisma node_modules/@prisma/config node_modules/@prisma/engines node_modules/effect node_modules/typescript

FROM node:24-slim AS api
ENV NODE_ENV=production
WORKDIR /app
RUN mkdir -p /data/files /data/backups && chown node:node /data/files /data/backups
COPY --from=api-packages /app/node_modules node_modules
COPY --from=api-build /app/dist dist
COPY api/package.json .
USER node
EXPOSE 4000
HEALTHCHECK --interval=10s --start-period=30s CMD ["node", "-e", "fetch('http://127.0.0.1:4000/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "dist/main.js"]

FROM node:24-slim AS web-build
WORKDIR /app
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY web .
RUN npm run build

# Serves the screens, passes /api on, and gets its own HTTPS certificate when it is given a domain.
FROM caddy:2-alpine AS web
# The ports are above 1024, so the right to open low ones is not needed.
RUN setcap -r /usr/bin/caddy && mkdir -p /data/caddy /config/caddy && chown -R 1000:1000 /data /config
COPY docker/Caddyfile /etc/caddy/Caddyfile
COPY --from=web-build /app/dist /srv
USER 1000:1000
EXPOSE 8080 8443

FROM mysql:8.4 AS backup
RUN mkdir -p /data/files /data/backups && chown 1000:1000 /data/files /data/backups
COPY --chmod=755 docker/backup /backup
USER 1000:1000
ENTRYPOINT []
CMD ["/backup/run.sh"]
