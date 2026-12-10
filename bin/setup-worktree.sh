#!/usr/bin/env bash
#
# Makes a fresh git worktree workable. Worktrees check out only *tracked* files,
# so every gitignored-but-required file is missing: env files, the Firebase key,
# .husky/_/ (git's core.hooksPath points there, so a worktree that has not run this
# script runs no hooks at all, silently), and node_modules. Run this once per new
# worktree — it is the first thing to do in a fresh one. Safe to run repeatedly.
# No-op when run from the main checkout.
#
# Does, in order:
#   1. resolve the main checkout (works for sibling and nested worktrees)
#   2. symlink branch-independent secrets from main (single source of truth)
#   3. install every workspace's deps with one root `pnpm install` (the global
#      virtual store makes it a few seconds); root's `prepare` regenerates husky
#   4. compile the generated API client's types (openapi/javascript/dist/)
#
# Machine-global setup (/etc/hosts, dev cert trust) is shared across worktrees —
# that's bin/setup-dev.sh, and it does not need re-running per worktree.

set -euo pipefail

green() { printf '\033[32m%s\033[0m\n' "$*"; }
yellow() { printf '\033[33m%s\033[0m\n' "$*"; }
step() { printf '\n\033[1m%s\033[0m\n' "$*"; }

HERE="$(git rev-parse --show-toplevel)"
MAIN="$(cd "$(dirname "$(git rev-parse --git-common-dir)")" && pwd)"

if [ "$HERE" = "$MAIN" ]; then
  green "This is the main checkout, not a worktree — nothing to do."
  exit 0
fi

step "Worktree setup"
echo "  worktree: $HERE"
echo "  main:     $MAIN"

# Symlink a gitignored, branch-independent file/dir from main into this worktree.
# Skip if a real (non-symlink) file already exists; skip with a warning if the
# source is absent in main.
link_shared() {
  local rel="$1"
  local src="$MAIN/$rel"
  local dst="$HERE/$rel"

  if [ -e "$dst" ] && [ ! -L "$dst" ]; then
    green "✓ $rel already present (real file, left untouched)"
    return
  fi
  if [ ! -e "$src" ]; then
    yellow "– $rel not in main, skipping"
    return
  fi
  if [ -L "$dst" ] && [ "$(readlink "$dst")" = "$src" ]; then
    green "✓ $rel already linked"
    return
  fi

  mkdir -p "$(dirname "$dst")"
  rm -f "$dst"
  ln -s "$src" "$dst"
  green "✓ linked $rel → main"
}

# Reproducible, lockfile-preserving install of the whole pnpm workspace (web,
# server, mobile, openapi); falls back to an unlocked install when the lockfile
# is out of sync (e.g. mid-development on a branch).
install_deps() {
  if (cd "$HERE" && pnpm install --frozen-lockfile); then
    return
  fi
  yellow "  pnpm install --frozen-lockfile failed (lockfile out of sync?) — falling back to pnpm install"
  (cd "$HERE" && pnpm install)
}

step "1/4  Shared secrets (symlinked from main)"
link_shared server/.env
link_shared web/.env.local
# Symlink the key file (not the config/ dir): a dir symlink isn't matched by the
# `/config/` gitignore rule and would show up as untracked.
link_shared server/config/serviceAccountKey.json
link_shared mobile/.env
link_shared mobile/.env.local
# Expo-generated boilerplate (one `/// <reference types="expo/types" />` line) that
# pulls in CSS-module / global.css types; gitignored, so absent in a fresh worktree
# and `tsc` fails without it. Branch-independent → safe to share from main.
link_shared mobile/expo-env.d.ts

step "2/4  Install dependencies"
install_deps

# web imports @timecalendar/api-client, whose types live in its gitignored dist/.
# Web's type-aware lint (the pre-commit hook) and typecheck read them, as CI does
# after its "Build the API client types" step.
step "3/4  API client types"
(cd "$HERE" && pnpm --filter @timecalendar/api-client run tsc) && green "✓ openapi/javascript/dist built"

# The root install's `prepare` already regenerates the gitignored .husky/_/, but
# fixing the broken hooks is the whole point of this script — so install them
# explicitly too rather than leaning on a side effect. Idempotent.
#
# Note: this also writes core.hooksPath, which lives in the *shared* git config and
# is therefore one host-wide value for every worktree. See docs/agent-dev-environment.md
# §5 if a sibling worktree suddenly stops linting.
step "4/4  Git hooks (husky)"
(cd "$HERE" && pnpm exec husky) && green "✓ pre-commit hook installed"

echo
green "Worktree ready."
yellow "  Note: /etc/hosts and dev-cert trust are machine-global (bin/setup-dev.sh)"
yellow "        and shared across worktrees — no need to re-run them here."
