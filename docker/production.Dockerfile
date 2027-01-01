# The images a real clinic runs. Built by compose.prod.yaml, one target for each service, and by scripts/images.sh.

FROM node:24-alpine AS node
RUN apk upgrade --no-cache
WORKDIR /app

FROM node AS api-build
RUN apk add --no-cache openssl
COPY api/package.json api/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund
COPY api .
# The client is written from the schema file. No database is asked.
RUN DATABASE_URL=mysql://none npx prisma generate && npx nest build

# Brings the database up to date, then stops.
FROM node AS migrate
LABEL org.opencontainers.image.title="Kids Clinic: brings the database up to date" org.opencontainers.image.source="https://github.com/Zack-River/kids-clinic-app" org.opencontainers.image.licenses="LicenseRef-All-Rights-Reserved"
COPY LICENSE /LICENSE
RUN apk add --no-cache openssl
COPY api/package.json api/package-lock.json ./
# The version of Prisma the project is tested with, and nothing else of it. Two of its libraries have known holes, so the fixed ones go in.
RUN --mount=type=cache,target=/root/.npm v=$(node -p "require('./package-lock.json').packages['node_modules/prisma'].version") \
  && rm package.json package-lock.json && npm init -y >/dev/null \
  && npm pkg set 'overrides.mysql2=>3.24.6' 'overrides.effect=>3.22.0 <4' && npm install --no-audit --no-fund "prisma@$v"
COPY api/prisma.config.ts ./
COPY api/prisma ./prisma
COPY --chmod=755 docker/with-keys.sh /usr/local/bin/
USER node
CMD ["node_modules/.bin/prisma", "migrate", "deploy"]

FROM node AS api-packages
COPY api/package.json api/package-lock.json ./
# The Prisma command line comes along as an optional partner of its client. The server never runs it.
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev --omit=optional --omit=peer --ignore-scripts --no-audit --no-fund \
  && rm -rf node_modules/prisma node_modules/@prisma/config node_modules/@prisma/engines node_modules/effect node_modules/typescript \
  # The client carries an engine for every kind of database. This one is MySQL.
  && find node_modules/@prisma/client/runtime \( -name '*postgresql*' -o -name '*sqlite*' -o -name '*sqlserver*' -o -name '*cockroachdb*' -o -name '*.map' \) -delete

FROM node AS api
LABEL org.opencontainers.image.title="Kids Clinic: the server" org.opencontainers.image.source="https://github.com/Zack-River/kids-clinic-app" org.opencontainers.image.licenses="LicenseRef-All-Rights-Reserved"
COPY LICENSE /LICENSE
ENV NODE_ENV=production
RUN mkdir -p /data/files /data/backups && chown node:node /data/files /data/backups \
  && rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx /opt/yarn*
COPY --from=api-packages /app/node_modules node_modules
COPY --from=api-build /app/dist dist
COPY api/package.json .
# Only compose.run.yaml uses these. A real clinic gives its own secrets.
COPY --chmod=755 docker/keys.sh docker/with-keys.sh /usr/local/bin/
USER node
EXPOSE 4000
HEALTHCHECK --interval=10s --start-period=30s CMD ["node", "-e", "fetch('http://127.0.0.1:4000/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "dist/main.js"]

FROM node AS web-build
COPY web/package.json web/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund
COPY web .
RUN npm run build

# Serves the screens, passes /api on, and gets its own HTTPS certificate when it is given a domain.
FROM caddy:2-alpine AS web
LABEL org.opencontainers.image.title="Kids Clinic: the screens and the door to the server" org.opencontainers.image.source="https://github.com/Zack-River/kids-clinic-app" org.opencontainers.image.licenses="LicenseRef-All-Rights-Reserved"
COPY LICENSE /LICENSE
RUN apk upgrade --no-cache
# The ports are above 1024, so the right to open low ones is not needed.
RUN setcap -r /usr/bin/caddy && mkdir -p /data/caddy /config/caddy && chown -R 1000:1000 /data /config
COPY docker/Caddyfile /etc/caddy/Caddyfile
COPY --from=web-build /app/dist /srv
USER 1000:1000
EXPOSE 8080 8443

FROM mysql:8.4 AS backup
LABEL org.opencontainers.image.title="Kids Clinic: an encrypted backup each day" org.opencontainers.image.source="https://github.com/Zack-River/kids-clinic-app" org.opencontainers.image.licenses="LicenseRef-All-Rights-Reserved"
COPY LICENSE /LICENSE
RUN mkdir -p /data/files /data/backups && chown 1000:1000 /data/files /data/backups
COPY --chmod=755 docker/backup /backup
COPY --chmod=755 docker/with-keys.sh /usr/local/bin/
USER 1000:1000
ENTRYPOINT []
CMD ["/backup/run.sh"]
