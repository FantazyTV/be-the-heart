# Be the Heart in one container: the website, the class rooms and the results.
#
#   docker compose up                       build it and run it on http://localhost:8787
#   docker build --target test .            run the unit tests in a clean machine
#
# It runs Cloudflare's own open-source runtime (workerd), so a room behaves here as it does online.

# ---- everything needed to build and test -----------------------------------------------------------
FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY . .
RUN npm run build

FROM build AS test
RUN npm run types && node --test test/*.test.mjs

# ---- only what the server needs --------------------------------------------------------------------
FROM node:24-bookworm-slim AS server-packages
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --omit=dev --no-audit --no-fund

FROM node:24-bookworm-slim AS app
LABEL org.opencontainers.image.title="Be the Heart" \
      org.opencontainers.image.description="A CPR lesson and class game in the browser, in English and French" \
      org.opencontainers.image.source="https://github.com/FantazyTV/be-the-heart" \
      org.opencontainers.image.licenses="MIT"
ENV NODE_ENV=production CI=1 WRANGLER_SEND_METRICS=false WRANGLER_HIDE_BANNER=true WRANGLER_LOG_PATH=/tmp/wrangler
WORKDIR /app
# The runtime refuses to start without the system's list of trusted certificates.
RUN apt-get update && apt-get install --yes --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/* \
  && mkdir /data && chown node:node /app /data
COPY --chown=node:node --from=server-packages /app/node_modules node_modules
COPY --chown=node:node package.json wrangler.jsonc ./
COPY --chown=node:node shared shared
COPY --chown=node:node worker worker
COPY --chown=node:node --from=build /app/dist/site dist/site
USER node
# Rooms and shared answers live here. Mount a volume to keep them.
VOLUME /data
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --start-interval=2s \
  CMD ["node", "-e", "fetch('http://127.0.0.1:8787/api/evidence').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "node_modules/wrangler/bin/wrangler.js", "dev", "--ip", "0.0.0.0", "--port", "8787", "--persist-to", "/data", "--log-level", "warn", "--show-interactive-dev-session=false"]
