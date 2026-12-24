# Keycloak spike: how to rerun

Evidence for [X04-keycloak-spike.md](../X04-keycloak-spike.md). Everything runs on your machine, on 127.0.0.1. No real Google or Apple account is involved. All passwords and client secrets in the scripts are throwaway values.

## Run it

You need Docker, Node 24 and about 1.3 GB of free memory. Work on a copy, so nothing is installed in the repository:

```sh
cp -r docs/projects/cloud-sync/research/X04-keycloak-spike /tmp/kc-spike
cd /tmp/kc-spike
npm install                      # playwright-core only
scripts/up.sh                    # Keycloak, PostgreSQL, Mailpit, mock Google and Apple
node scripts/00-smoke.mjs        # quick check
scripts/run-all.sh               # every test, about 3 minutes
scripts/10-local-cost.sh         # optional: start time and memory of a local Keycloak
scripts/down.sh                  # removes the containers and the network
```

Results are written to `out/`. The ones in `results/` are from 2026-12-23.

| Address | What |
| --- | --- |
| http://localhost:38180 | Keycloak, `admin` / `admin` |
| http://127.0.0.1:38125 | Mailpit |
| http://127.0.0.1:38190 | Mock Google and Apple |

| Variable | Use |
| --- | --- |
| `KC_IMAGE` | Another Keycloak image, to check an upgrade |
| `CHROME` | Path to a Chromium binary, needed by `06-verify-browser` |
| `TC_SERVER` | Path to `server/` with its packages installed, needed by `09-tokens` |

## Against the login server of the repository

`04-linking`, `04b-idp-link` and `04c-attacker` also run against the local login
server of `pnpm worker up`, with its own realm file. Run them from the repository.
They write `out/` in the current folder, and remove their realms at the end:

```sh
LOGIN_SERVER=local node docs/projects/cloud-sync/research/X04-keycloak-spike/scripts/04-linking.mjs
```

## What is here

| File | Topic |
| --- | --- |
| `01-offline-idle` | How long an offline session lasts |
| `02-rotation` | Token reuse 0, 1 and 2 |
| `03-survival`, `03a-browser-session`, `03b-restart` | What ends a session |
| `04-linking`, `04b-idp-link`, `04c-attacker` | Same address, linking from the app, hostile sign-up |
| `05-names` | Hidden names, missing email |
| `06-verify-browser` | Verification link in another browser, real Chromium, with `results/shots/` |
| `06b-old-form` | The older sign-up form, and the account takeover it allows |
| `06c-link-life`, `06d-reload-sheet` | Link lifetime, mail scanners, reloading the waiting page |
| `07-deletion` | Deleting a user |
| `08-prompt`, `08b-switch-account` | Forcing a sign-in, changing account |
| `09-tokens` | Claims, and the real `JwtAuthGuard` |
| `10-local-cost.sh`, `10b-many-realms` | A local Keycloak for `pnpm worker up` |
| `11-recommended` | The recommended realm, checked and exported to `realm-export.json` |
| `lib.mjs`, `mock-idp.mjs` | Shared helpers, mock provider |

`realm-export.json` is a partial export. Keycloak masks the secrets, and the providers point at the mock.

`results/10-local-cost.txt` was put together by hand from two runs, because the first many-realms run failed.
