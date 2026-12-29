# Delivery receipt: setup of the sign-in

What the thread "Sign-in setup" did in the consoles, the platform and the login server, for the list
["Setup before delivery"](../roadmap.md#setup-before-delivery). State on 2026-12-28. No secret is written here, only names.

**Accounts are on in preprod since 2026-12-26, and off in production.** The production server has its settings since 2026-12-28, and
no switch: `GET /v1/client-configuration` says there that sync, sign-in and new accounts are off.

## Done

| Part | State |
| --- | --- |
| Login server | Keycloak 26.8.4 with the Apple extension and the theme, on two copies. `sso.timecalendar.app` answers for the two realms only |
| Realms | `timecalendarpreprod` and `timecalendarproduction`, with the values of [D07](../decisions/D07-identity.md) |
| Mail | `noreply@mail.timecalendar.app` through Amazon SES in production. Preprod mail stays in a test mailbox |
| Apple | Two Services IDs, one key, the sender registered for hidden addresses |
| Google | Two projects, one client each, branding accepted |
| Secrets of the server | The five names of `timecalendar-env-secret`, on both environments |
| Secrets of the website | `timecalendar-frontend-secrets`: `OIDC_CLIENT_SECRET`, `WEB_SESSION_KEY`, `REDIS_URL` and `REDIS_PASSWORD`, on both |
| Sessions of the website | In the Redis of the server, in a database of their own for each environment (owner, 2026-12-25) |
| Settings of preprod | The server, the website with `VITE_ACCOUNT_SIGN_IN`, and the four switches |
| Settings of the production server | All, except `UNUSED_ACCOUNTS_CRON`, empty until an alert tells that a run failed |
| Settings of the production website | **None, on purpose.** `OIDC_ISSUER` and `OIDC_CLIENT_ID` alone make the public page `/account-deletion` offer to sign in. They come with `VITE_ACCOUNT_SIGN_IN` the day accounts open |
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
| Google | pass, by the owner, in the app on an iPhone | the page and the return address only |
| Apple, hidden address | pass, by the owner, in the app on an iPhone | the page and the return address only |
| Apple, real address | pass, by the owner, in the app on an iPhone and on the website in Safari | the page and the return address only |
| Google, then Apple with the same address | pass: the two are linked by a link in a mail, and open one account | not tried |
| Closing the page of Google or Apple half-way | pass, by the owner | not tried |
| Our mail to a hidden address of Apple | the login server and our server use a test mailbox here | arrives in the inbox (2026-12-28), sent by the production server with a test text. The first one, on 2026-12-24, went to spam |
| Withdrawal at Apple | pass, by the owner, twice: after "Delete account" with Apple in the app, Apple asks again which address to give | the key is accepted by Apple |
| Clients `app` and `account-deletion` with their secret | pass | pass |
| Deletion record written and removed with the address the server receives | pass | pass |
| Each R2 key refused on the other buckets | pass | pass |
| Backup user reads, and is refused a change and the other environment | pass | pass |
| Preview build on the simulator: Maestro taps through the welcome screens, and the schools of preprod appear | pass | |
| An unused session ends at its limit, a used one goes on | pass, with a limit of 3 minutes on a temporary client ([X08](../research/X08-real-login-preprod.md)) | not tried |
| Restart of the login server for other products | | about 1,100 requests in two restarts, none failed |

## T39, line by line

Done on 2026-12-29. The pull requests named here are in the platform repository, except the last line.

| Asked | Seen |
| --- | --- |
| The sign-in pages of the other products are unchanged | The public login pages of the 12 realms, read before and after each new image. Last time on 2026-12-29 (#564): the same status, theme and title |
| The two realms differ by a short list of values | See below. A plan of 2026-12-27 says "No changes": the login server is what the code says. The public configuration of the two is the same, apart from the order of a list |
| Plan before the merge, apply after | #546, the last change of the realms: 2 to add, applied on 2026-12-25 |
| Preprod: an email account signs in from a preview build and from the website | From a preview build on an iPhone simulator, before the shorter pages. From the website, again with the shorter pages on 2026-12-28 |
| Preprod: Google and Apple with the owner | On an iPhone, with the TestFlight build of the preview channel, and with Apple on the website |
| Production: the login page answers, and sign-in is not offered | Read on 2026-12-29 for web, ios and android: sync, sign-in and new accounts are off |
| Production values of the server and the website | The server has them (#565). The website waits on purpose, see "Done" above: its secrets are ready, three settings come the day accounts open |

What differs between the realms: the name, the address of the website, the return address of the development build (preprod only), the
Google client, the Services ID of Apple, and the mail (a test mailbox on preprod, Amazon SES in production).

Not tried: email sign-in on a preview build with the shorter pages, and any sign-in on a real Android phone.

## Left

- The mail to a hidden address with its final text, by the daily job for unused accounts.
- Not tried with the real Google and Apple: another person who answers while a deletion is confirmed, or after an unfinished sign-in.
  The first is proven on the local login server (#902).
- The day accounts open in production: the settings of the website, then the switches. The conditions are in
  ["Before accounts open"](server.md#before-accounts-open).
