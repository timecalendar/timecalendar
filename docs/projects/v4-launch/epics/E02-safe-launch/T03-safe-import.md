---
kind: ticket
id: T03
epic: E02
status: planned
traces-to: [P02]
depends-on: []
size: M
confidence: high
---

# T03: [timecalendar] An imported link cannot reach our own network

## Outcome

A link given for import can only make our server read a public address. School links keep working.

## Scope

- Resolve the name, refuse private, loopback, link-local, cluster and metadata addresses, IPv4 and IPv6, and connect to the address that was checked.
- Repeat the check at each redirect, with 5 redirects at most.
- Limit the size of the file and the total time.
- Count refusals by reason. The student sees the existing message for a link that cannot be imported.
- Apply the same rule to every place where the server opens an address typed by a student.
- Loopback stays allowed only when `NODE_ENV` is `test` or `development`, because the phone journeys import `http://127.0.0.1:3005/__e2e/ical/import.ics`. A test proves that a server started with `production`, as on preprod and production, cannot allow it.
- The existing relay for blocked schools and the existing time budget keep working.

## Definition of done

- No route can make the server open a private address, directly or after a redirect.
- Links of all schools in the test set still import.

## Acceptance and verification

- Tests with a local server: private address, name that resolves to one, redirect to one, name that changes between check and connection, endless file, 6 redirects.
- The existing import tests pass unchanged.
- `ci-mobile-e2e` started by hand on the branch passes the import step.

## Product QA

QA: required. Import three real public school links on preprod: one direct, one with a redirect, one `webcal`.

## Likely work sites and reading

- `server/src/modules/fetch/fetchers/ical-fetcher.ts:90` and `:169` (`maxRedirects: 99`)
- `server/src/modules/calendar-sync/services/calendar-sync.service.ts`
- `server/src/e2e/e2e-ical-fixture.controller.ts`, `mobile/.maestro/01-fresh-user-import.yaml:67`
- [R08](../../../cloud-sync/research/R08-privacy-security-ops.md) section 4.7

## Size and confidence drivers

Known place, known attack. The connection must use the checked address, which needs a custom agent.
