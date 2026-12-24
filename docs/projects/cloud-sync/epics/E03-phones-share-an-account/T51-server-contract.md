---
kind: ticket
id: T51
epic: E03
status: planned
traces-to: [P01, P02, P05, P06, P09, D01, D04, D05, D10, D11]
depends-on: []
size: M
confidence: medium
---

# T51: [timecalendar] The server has its tables and routes, and answers "not yet"

## Outcome

Every table and every route of accounts and sync exists, with generated clients for the phone and the website. Each route
answers that the service is not offered until its own ticket fills it.

## Scope

- One migration with the tables of [design.md](../../design.md): `account`, `closed_account`, `sync_record`,
  `account_calendar`, `sync_accepted`, `client_version_limit`. The foreign keys erase everything with the account. The dates are
  all there from the start: last use, warning sent, blocked, deletion record written, login erased.
- `sync_accepted` holds, with the result, what the change really wrote: `kind`, `record` and the version of each field.
- All the routes in the OpenAPI document with their inputs, answers and error codes. `GET /v1/client-configuration`
  answers that nothing is offered. The others answer `503` and change nothing.
- The folders `account/`, `sync/` and `client-configuration/`, with one file per kind of data in `sync/`, so that two
  tickets never edit the same file.
- How a route receives the account of the request, with a signer of test tokens. T16 brings the real check.
- The names of the metrics and of the settings, as constants. The alerts of T37 use them.
- One command that generates both clients again.
- T50 writes the same format in TypeScript. The second of the two to merge adds a test: every example of T50 is accepted by the
  OpenAPI document.

## Definition of done

- The tickets T16, T17, T20, T21 and T36 need no other migration and no change to the shape of a route.
- The anonymous routes answer as before.

## Acceptance and verification

- The migration runs on a copy with the present schema, and the previous server image runs on the result.
- A test lists the tables with an account column and fails when one is not erased with the account.
- A test lists the account routes and fails when one answers before its ticket.

## Product QA

QA: none. Nothing is offered.

## Likely work sites and reading

- `server/src/modules/`, `server/src/migrations/`, `openapi/`, `mobile/src/api/`
- [design.md](../../design.md) "Data and contracts", [C01](../../research/C01-design-smallest.md) section 4

## Size and confidence drivers

Everything is described. The generated clients of both apps change once, here.
