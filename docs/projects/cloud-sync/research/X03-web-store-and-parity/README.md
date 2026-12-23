# X03 web store: how to rerun

Throwaway code behind [`../X03-web-store-and-parity.md`](../X03-web-store-and-parity.md). It is not production code and is not type checked.

## Contents

| Path | What it is |
| --- | --- |
| `src/dexie.ts`, `src/dexieStore.ts` | The store on IndexedDB, one record per item |
| `src/blob.ts` | The present store of the website, for comparison |
| `src/migrate.ts`, `h-migrate.mjs` | Moving from the present store to the new one |
| `src/sync.ts`, `packages/sync-core/` | A small shared client, on Dexie and on SQLite |
| `ctl/index.ts`, `core-ctl.mjs` | The same client with a planted bug, to prove that the test finds it |
| `c-tabs.mjs`, `e-signout.mjs`, `f-online.mjs` | Several tabs, sign-out while another tab works, a tab closed at once |
| `lib.mjs`, `server.mjs`, `build.mjs` | Browsers, a small server, the bundle |

## Run it

1. Copy this folder outside the repository, then run `npm install`. The browsers of Playwright are installed separately.
2. In `src/blob.ts`, point the two absolute imports at `web/src/` of a checkout of `02f4ed27`.
3. `lib.mjs` and `wkenv.sh` name the browser folders of the machine that ran the tests. Change them.
4. Follow the table at the end of the report.
