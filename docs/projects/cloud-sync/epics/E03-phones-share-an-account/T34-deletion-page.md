---
kind: ticket
id: T34
epic: E03
status: planned
traces-to: [P05, P09, D07, D08, D10]
depends-on: [T17]
size: L
confidence: medium
---

# T34: [timecalendar] A public page to delete an account without the app

## Outcome

On `timecalendar.app/account-deletion`, in French and English, a student reads what is deleted, signs in, confirms, and the account is gone.

## Scope

- Sign-in on the website with a session on our server: random id in a cookie, tokens encrypted in Redis, `offline_access` so that the login service leaves no session of its own in the browser, 12 hours, protection against cross-site requests.
- The page, the confirmation, the Apple step, the result, and what to write to support when sign-in is impossible.
- Account answers are never stored by the browser or by the edge.
- Signing out ends the session at the login service too.
- Without its settings the page only says how to write to support. Until the texts of T35 are live, no page links to it and search engines are told to ignore it. Signing in there starts no account.

**Depends on:** it calls the route of T17.

## Definition of done

- A page of another site cannot trigger a deletion.
- No token reaches the browser.

## Acceptance and verification

- Playwright against the local login server, in three browsers.
- A test fails when the protection against cross-site requests is missing.

## Product QA

QA: required. The page is public. On preprod with an email account made for this test, whose mail is read in the platform's Mailpit. Never with `PREPROD_STUDENT_1` to `PREPROD_STUDENT_3`: a deletion also erases the login.

## Likely work sites and reading

- `web/src/app/support/`, `privacy-policy/` as models, server side of `web/`
- [R05](../../research/R05-auth.md) section 11.2
- `platform/kubernetes/clusters/do-fra1-cluster01/20-apps/timecalendar-preprod/values.yaml` for Redis, in a pull request of its own that is merged first

## Size and confidence drivers

The first session of the website. E04 builds on it.
