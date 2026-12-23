---
kind: ticket
id: T48
epic: E04
status: planned
traces-to: [P09, D08]
depends-on: [T44]
size: S
confidence: medium
---

# T48: [timecalendar] An injected script cannot reach the account

## Outcome

The website runs only our own scripts, and reports attempts without personal data.

## Scope

- Strict content security policy, enforced at once. Playwright is the proof, not a period of reports. TanStack Start adds inline scripts, so the policy uses a nonce.
- Reports counted, without addresses or content.

**Depends on:** it protects the session of T44.

## Definition of done

- No page of the website is broken with the policy enforced.

## Acceptance and verification

- Playwright over every public page with the policy on: no violation.
- An injected script in a test page is blocked.

## Product QA

QA: required. Public pages, school pages, calendar, printing.

## Likely work sites and reading

- `web/src/app/__root.tsx`, server side of `web/`
- [R08](../../research/R08-privacy-security-ops.md) section 4.4

## Size and confidence drivers

Inline styles of the component library are the unknown.
