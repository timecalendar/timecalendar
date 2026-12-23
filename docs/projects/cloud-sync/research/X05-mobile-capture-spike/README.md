# Mobile capture prototype

Two independent patches against `02f4ed27`. Apply **one**, not both. The report is [../X05-mobile-capture-spike.md](../X05-mobile-capture-spike.md).

| Patch | Capture |
| --- | --- |
| `capture-triggers.patch` (recommended) | SQLite triggers generated from an entity map |
| `capture-repositories.patch` | A wrapper called by each repository write function |

Everything else is the same: the queue, the pull, connecting an account, and hidden events moved from MMKV to rows.

## Apply

Use a throwaway copy.

```sh
git clone /path/to/timecalendar /tmp/capture-spike
cd /tmp/capture-spike
git checkout --detach 02f4ed27
git apply --whitespace=nowarn /path/to/capture-triggers.patch
pnpm install --filter mobile...
```

## Run

Node 24 is needed: the specs use `node:sqlite`.

```sh
cd mobile
node_modules/.bin/jest --runInBand \
  src/features/sync/data/capture.sqlite.test.ts \
  src/features/sync/data/apply-page.reactive.sqlite.test.tsx \
  src/features/hidden-events/data/backfill.sqlite.test.ts \
  src/features/hidden-events/data/store.test.ts \
  src/features/hidden-events/data/hooks.test.ts \
  src/db/migrate.test.ts \
  src/db/reset.test.ts
```

Expected: 52 tests pass with the triggers patch, 47 with the repositories patch.

## Where to start reading

1. `mobile/src/db/sync/entities.ts`: what is synced
2. `mobile/src/db/sync/triggers.ts` or `capture.ts`: how edits are recorded
3. `mobile/src/features/sync/data/apply-page.ts`: how a server page is written
4. `mobile/src/features/hidden-events/data/backfill.ts`: blob to rows
5. `mobile/src/features/sync/data/capture.sqlite.test.ts`: the behaviour, as specs

## Do not merge as is

- Migration `0008_sync_capture.sql` is written by hand and has no Drizzle snapshot.
- Typecheck, the full test suite and a real device were not run.
- There is no network code, no frozen request batch, no environment check and no brake on mass deletes. The report explains why the last two matter.
