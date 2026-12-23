---
kind: ticket
id: T01
epic: E01
status: planned
traces-to: [P01]
depends-on: []
size: S
confidence: high
---

# T01: [timecalendar] The server knows which app is calling

## Outcome

Each request of the phone and the website names the app, its version, the platform and the channel, and we can count
requests by version.

## Scope

- Header `TimeCalendar-Client: TimeCalendar/4.0.0 (ios; build=57; channel=production)` from the phone's request layer and
  from the website.
- The website calls the API from the browser, so the header causes a preflight request. The server lets browsers keep that
  answer for two hours. CORS is enabled in two places today: keep one.
- The server parses the header without ever refusing a request. A missing or strange value counts as `unknown`, and unknown
  parts between the brackets are ignored.
- One metric by platform and version. No identifier.
- The sentence of the privacy policy about server logs also names the app version and the platform, in French and English.

## Definition of done

- Every call of both apps carries the header.

## Acceptance and verification

- Unit tests of the parser: missing, empty, very long, unknown platform, unknown part.
- A test in each app that fails when a request leaves without the header.
- A test that a version number invented by a caller cannot create an unlimited number of metric series.

## Product QA

QA: deferred-to-epic E01. Nothing visible changes. The journeys of the epic show that no request is refused.

## Likely work sites and reading

- `mobile/src/api/mutator.ts:146`, the only place where the phone sends a request
- `mobile/src/features/about/data/application-info.ts`, version and build
- `web/src/lib/api.ts`
- `server/src/main.ts:38`, `server/src/config/configure-main-app.ts:32`, `server/src/config/observability/meter.ts`
- `web/src/locales/*/privacyPolicy.json`, key `logs`

## Size and confidence drivers

One request layer in each app, and one metric.
