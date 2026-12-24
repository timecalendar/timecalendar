---
kind: ticket
id: T34
epic: E03
status: planned
traces-to: [P04, P05, P09, D07, D08, D10]
depends-on: [T51, T53]
size: L
confidence: medium
---

# T34: [timecalendar] The website signs in safely, and a public page deletes an account without the app

## Outcome

On `timecalendar.app/account-deletion`, in French and English, a student reads what is deleted, signs in, confirms, and the account is gone. The session behind it is the one the web calendar uses.

## Scope

- Sign-in on the website with a session on our server: random id in a cookie, tokens encrypted in Redis, `offline_access` so that the login service leaves no session of its own in the browser, protection against cross-site requests.
- Two lengths: 12 hours at most, enforced by our server, or 30 days without use when the student ticks "Rester connecté sur cet ordinateur". The deletion page always uses the first.
- Calls to the account routes go through our web server, which adds the access token and refreshes it once per session.
- The page, the confirmation, the Apple step, the result, and what to write to support when sign-in is impossible.
- The sign-out route names the person of the page that asks (`person`, [design.md](../../design.md)): a stale tab cannot end the session of the next person.
- Account answers are never stored by the browser or by the edge. Signing out ends the session at the login service too.
- Without its settings the page only says how to write to support. Until the texts of T35 are live, no page links to it and search engines are told to ignore it. Signing in there starts no account.

**Depends on:** the client of T51 and the login server of T53. The deletion of T17 is replaced by a stand-in until it is merged, and connected in T57 at the latest.

## Definition of done

- A page of another site cannot trigger a deletion.
- No token reaches the browser.

## Acceptance and verification

- Playwright against the local login server, in three browsers: both lengths, 12 hours passed, sign-out.
- A test fails when the protection against cross-site requests is missing.

## Product QA

QA: required. The page is public. On a local environment.

## Likely work sites and reading

- `web/src/app/support/`, `privacy-policy/` as models, server side of `web/`
- [R05](../../research/R05-auth.md) section 11.2, [D08](../../decisions/D08-web-session-and-storage.md)
- `platform/kubernetes/clusters/do-fra1-cluster01/20-apps/timecalendar-preprod/values.yaml` for Redis, in a pull request of its own that is handed over to the setup thread. Without this setting the website works as it does today

## Size and confidence drivers

The first session of the website.
