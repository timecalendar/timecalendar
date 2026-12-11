# Build context: the repository root, which is the pnpm workspace.
# server/Dockerfile.dockerignore narrows that context to the workspace manifests
# and server/.
#
# The global virtual store links node_modules into the build user's home
# directory, and a fresh build has no warm store to reuse, so the image installs
# into a project-local store (node_modules/.pnpm) instead.
FROM node:24.22.1 AS build
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 HUSKY=0 PNPM_CONFIG_VIRTUAL_STORE_TYPE=project
WORKDIR /usr/src
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
# patchedDependencies in pnpm-workspace.yaml point here; a frozen install
# checks every patch hash, filtered or not.
COPY patches ./patches
COPY server/package.json ./server/
RUN corepack enable && pnpm install --frozen-lockfile --filter @timecalendar/timecalendar
COPY server ./server
WORKDIR /usr/src/server
RUN pnpm run build

# The runtime layout keeps the server at /usr/src/app (the chart, the compose
# overlay and CI mount config/ there) and the workspace's node_modules one level
# up, where server/node_modules' relative links point. The server sits at the
# same depth as in the workspace, so every link still resolves. The server's
# scripts run with npm, which the base image ships: `npm run` only puts
# node_modules/.bin on PATH and installs nothing.
FROM node:24.22.1
WORKDIR /usr/src/app
COPY --from=build /usr/src/node_modules /usr/src/node_modules
COPY --from=build /usr/src/server /usr/src/app
CMD ["node", "dist/main"]
