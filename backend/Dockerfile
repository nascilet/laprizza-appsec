# syntax=docker/dockerfile:1
# SEC-09: exact base image (a tag that moves would change the image without a
# commit) on a supported Alpine release. Dependabot proposes the updates.
ARG NODE_IMAGE=node:22.24.0-alpine3.25

# --- Dependencies: installed with npm, which does not reach the runtime image.
FROM ${NODE_IMAGE} AS dependencies
WORKDIR /app

# SEC-08: production dependencies only, from the lock file, without running
# install scripts of third-party packages (sharp ships prebuilt binaries).
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund && npm cache clean --force

# --- Runtime
FROM ${NODE_IMAGE}

# SEC-07: secure defaults; the deployment's .env may override them.
ENV NODE_ENV=production

# SEC-09: OS packages at their latest fixes, and no package managers at run time:
# npm, npx, corepack and yarn carry their own dependencies (and CVEs) and the
# application never uses them.
RUN apk upgrade --no-cache \
    && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
        /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
        /opt/yarn* /usr/local/bin/yarn /usr/local/bin/yarnpkg

WORKDIR /app

# Application files stay owned by root and read-only for the runtime user.
COPY --from=dependencies /app/node_modules ./node_modules
COPY package.json ./
COPY src ./src
COPY openapi.yaml ./

USER node
EXPOSE 3000

HEALTHCHECK --interval=10s --timeout=5s --start-period=15s --retries=5 \
    CMD ["wget", "-qO-", "http://127.0.0.1:3000/api/health"]

CMD ["node", "src/server.js"]
