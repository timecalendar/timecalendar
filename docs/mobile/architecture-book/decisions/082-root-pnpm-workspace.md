# 082 — One root pnpm 12 workspace with the global virtual store

## Status

Accepted. Supersedes the "standalone project" placement in [runtime.md](../runtime.md),
whose revisit trigger ("the repo moves to pnpm") fired on 2026-12-10.

## Context

The repository installed with three package managers' worth of lockfiles: npm for the root
workspace (`web`, `openapi/javascript`), npm again for `server/`, and pnpm for `mobile/`. A fresh
worktree ran three installs, CI cached three ways, and `mobile/` stayed outside the workspace only
because npm workspaces hoist one `react` for Next and Expo, which pin different versions.

pnpm links every project's dependencies in isolation, so Expo's exact `react` and the web app's
own `react` resolve independently from one lockfile. The company's reference monorepo already
runs pnpm 12 with `virtualStoreType: global`.

## Decision

- **One root `pnpm-workspace.yaml`** listing `web`, `server`, `mobile`, `openapi/javascript` and
  `openapi/scripts`, one root `pnpm-lock.yaml`, and `"packageManager": "pnpm@12.8.1"` in the root
  `package.json`. `allowBuilds`, `overrides`, `packageExtensions` and `minimumReleaseAgeExclude`
  live there for every app.
- **`virtualStoreType: global`**: `node_modules` link into one machine-wide store, so a worktree
  installs in seconds. A package can then resolve only what it declares, so
  `packageExtensions` declares the imports packages leave undeclared (crashlytics → `promise`,
  `@types/react` peers), and `overrides` drop the optional peers that close `@nestjs/core`'s
  dependency cycles (`@nestjs/core` reaches `@nestjs/platform-express` through the `NODE_PATH`
  `pnpm run` / `pnpm exec` set).
- **Docker images use a project store** (`PNPM_CONFIG_VIRTUAL_STORE_TYPE=project`) with a filtered
  `pnpm install --frozen-lockfile` from the repository-root build context.
- CI installs from the root lockfile with `--filter <project>` per job.

## Consequences

- Phantom dependencies npm hoisting hid now fail to resolve: `server/` declares `express` and
  `@types/pg`. A new undeclared import fails Metro, TypeScript or Node and needs a real
  dependency or a `packageExtensions` entry.
- Running `node` directly in `server/` outside pnpm needs `NODE_PATH` (see `ci/e2e-server.sh`).
- Packages whose type declarations import `react` without peering on `@types/react` get an
  optional `@types/react` peer in `packageExtensions`; otherwise TypeScript cannot reach it from
  the global store and their types degrade to `any` or break JSX.
- The pnpm store must sit outside any `node_modules/` directory, or Jest's
  `transformIgnorePatterns` skip every package. CI sets `PNPM_CONFIG_STORE_DIR`, because
  `pnpm/action-setup` puts `PNPM_HOME` (pnpm's default store parent) under `node_modules/.bin`.
- Any change to `pnpm-lock.yaml` or `pnpm-workspace.yaml` triggers the mobile CI gate and a
  playtest install.

## Revisit if

The global virtual store breaks an Expo prebuild, autolinking or a store build that a project
store would not, or pnpm stops supporting `virtualStoreType: global`.
