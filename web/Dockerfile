# Build context: the repository root, which is the pnpm workspace.
# web/Dockerfile.dockerignore narrows that context to the workspace manifests,
# web/, its design system (@timecalendar/design, design/), the rules it shares
# with the phone (@timecalendar/client-core, client-core/) and the generated
# @timecalendar/api-client (openapi/javascript), which web depends on through
# workspace:*.
#
# The global virtual store links node_modules into the build user's home
# directory, and a fresh build has no warm store to reuse, so the image installs
# into a project-local store (node_modules/.pnpm) instead.

# ── Install workspace dependencies and build ─────────────────────────────────
FROM node:24.22.1-alpine AS builder
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 HUSKY=0 PNPM_CONFIG_VIRTUAL_STORE_TYPE=project
WORKDIR /app
# pnpm fetch downloads from the lockfile, so this layer survives every source
# change. The project manifests are only here so --filter can select web and the
# workspace packages it depends on, rather than every project in the workspace
# lockfile.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY web/package.json ./web/
COPY design/package.json ./design/
COPY client-core/package.json ./client-core/
COPY openapi/javascript/package.json ./openapi/javascript/
RUN corepack enable && pnpm fetch --filter @timecalendar/web...
COPY web ./web
COPY design ./design
COPY client-core ./client-core
COPY openapi/javascript ./openapi/javascript
RUN pnpm install --frozen-lockfile --offline --ignore-scripts --filter @timecalendar/web...
# The api-client's dist/ is gitignored: compile it from the committed sources.
RUN pnpm --filter @timecalendar/api-client run tsc
# TanStack Start + Nitro bundle the server and every dependency it imports into
# web/.output: the runtime image needs no node_modules.
RUN pnpm --filter @timecalendar/web run build

# ── Runtime image ────────────────────────────────────────────────────────────
FROM node:24.22.1-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production PORT=3000 HOST=0.0.0.0
RUN addgroup --system --gid 1001 nodejs \
  && adduser --system --uid 1001 --ingroup nodejs web
# VITE_BACKEND_URL and VITE_FRONTEND_URL (or the legacy NEXT_PUBLIC_* names)
# are read from the container environment at request time (see
# web/src/lib/env.ts).
COPY --from=builder --chown=web:nodejs /app/web/.output ./.output
USER web
EXPOSE 3000
CMD ["node", ".output/server/index.mjs"]
