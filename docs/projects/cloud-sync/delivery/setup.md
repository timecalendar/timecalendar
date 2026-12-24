# Delivery receipt: setup of the sign-in

What the thread "Sign-in setup" did in the consoles, the platform and the login server, for the list
["Setup before delivery"](../roadmap.md#setup-before-delivery). State on 2026-12-24. No secret is written here, only names.

**Accounts are off everywhere.** The server and the website have their secrets, and none of the settings that switch accounts on. T39
does that on preprod, after the reviews R2 and R7 and their repairs.

## Done

| Part | State |
| --- | --- |
| Login server | Keycloak 26.8.4 with the Apple extension and the theme, on two copies. `sso.timecalendar.app` answers for the two realms only |
| Realms | `timecalendarpreprod` and `timecalendarproduction`, with the values of [D07](../decisions/D07-identity.md), except the two lines below |
| Mail | `noreply@mail.timecalendar.app` through Amazon SES in production. Preprod mail stays in a test mailbox |
| Apple | Two Services IDs, one key, the sender registered for hidden addresses |
| Google | Two projects, one client each, branding accepted |
| Secrets of the server | The five names of `timecalendar-env-secret`, on both environments |
| Secrets of the website | `timecalendar-frontend-secrets`: `OIDC_CLIENT_SECRET`, `WEB_SESSION_KEY`, `REDIS_URL` and `REDIS_PASSWORD`, on both |
| Sessions of the website | A Valkey of their own on preprod. In production the secret is ready and the Valkey is not deployed |
| Backup storage | Four buckets, one key for each, and one key that only reads preprod |
| Backup database users | One per environment. It reads its own database and nothing else |
| Backup keys | Two `age` key pairs, public halves in the platform repository. They are post-quantum, so they need age 1.3.0 or newer |
| iPhone simulator | An iPhone 17 with iOS 27.0 on the Mac mini, a preview and a development build of `d9d7d40e5`, and Maestro 2.8.0. The steps are in the README of the simulator folder on that Mac |
| Test students | `PREPROD_STUDENT_1` to `PREPROD_STUDENT_3`, each a JSON with `email` and `password` |

Decided on the way:

- A password has at least **8** characters, and the theme reads that number from the realm (owner).
- A link for a new password lives 1 hour, and the link that confirms an address 24 hours.
- An R2 key opens a whole bucket, never a folder. The deletion records therefore have buckets of their own, so that the server cannot
  reach a backup.
- The restore test uses a Postgres inside its workflow. No database user can create a database.

The secrets are sealed by the workflow `prepare-timecalendar-account-secrets.yml` of the platform repository. It can run again after
a new Apple key. The key that hashes the deletion records must never change.

## Tried for real

| Check | Preprod | Production |
| --- | --- | --- |
| Email sign-up, link in the mail, password, return to the app | pass, in a phone-size browser and by the owner on an iPhone | pass, by the owner, with the page before our theme |
| Forgotten password, wrong password | pass | not tried |
| Google | pass, by the owner | the page and the return address only |
| Apple, hidden address | pass, by the owner | the page and the return address only |
| Apple, real address | not tried. Pass on a test server, by the owner | the page and the return address only |
| Our mail to a hidden address of Apple | arrives, in the spam folder with a test text | not tried |
| Withdrawal at Apple | pass on a test server. The key is accepted by Apple | the key is accepted by Apple |
| Clients `app` and `account-deletion` with their secret | pass | pass |
| Deletion record written and removed with the address the server receives | pass | pass |
| Each R2 key refused on the other buckets | pass | pass |
| Backup user reads, and is refused a change and the other environment | pass | pass |
| Preview build on the simulator: Maestro taps through the welcome screens, and the schools of preprod appear | pass | |
| Restart of the login server for other products | | about 1,100 requests in two restarts, none failed |

## Left

- On the preprod realm: Apple with a real address, a refresh after a shortened idle limit, the withdrawal at Apple, and the mail to a
  hidden address with its final text.
- The next image of the theme, for #788.
- T39.
