# Mobile E2E (Maestro)

The native daily/manual smoke pack contains exactly three cross-platform user
journeys, executed lexically from `mobile/.maestro/*.yaml`:

1. `01-fresh-user-import.yaml` — a fresh student selects the live seeded school,
   enters a programme, pages through the export guide (the seeded school has no
   intranet URL, so Connect is skipped) into URL import, imports the harness-owned
   iCalendar URL through the real backend, then opens the synced event details.
2. `02-personal-event.yaml` — create, edit, cold-reopen, and delete a personal
   event from the shipped Calendar/Agenda surface through the real SQLite store.
3. `03-calendar-visibility.yaml` — import the seeded subscription, hide it,
   cold-reopen Agenda to prove its schedule is absent, restore it, and cold-reopen
   again to prove the schedule returns.

With accounts switched on, the same run also plays
[two phones on one account](#two-phones-on-one-account), on Android only.

Reusable YAML belongs under `.maestro/helpers/`. Helpers run only through
`runFlow`; the harness never discovers them as business journeys. The exact
three-file inventory is a baseline-CI invariant in `test_run_e2e.sh`.

Every journey reaches its first screen through `openLink` after `stopApp`
(`timecalendar-dev://onboarding`, `…/calendar`, `…/dev-import`,
`…/user-calendars`). The first-launch onboarding gate (G3-C1) pushes Welcome only
on a cold start that lands on `/` with zero calendars, so a fresh `clearState`
install never hijacks a deep-linked journey. A new journey that cold-starts on
`/` with no calendar must expect Welcome first.

Two app behaviours shape the selectors:

- The Agenda announces its first event still to come as "Up next, <title>, …".
  Android also exposes the bare title as a child node, iOS only this one label.
  Every event selector accepts the prefix, the negative ones included: without it
  they would pass on iOS whether the event is there or not.
- With no calendar, the import prompt takes the place of the Android Add button
  until it is dismissed (#677), so the personal-event journey dismisses it first.

This pack is a release-health smoke signal, not the complete release acceptance
suite. Phase 10 release candidates still receive broader human exploratory
acceptance for parity areas such as notifications, assistant behavior,
Flutter-to-React-Native migration, settings, and detailed UI behavior.

## Deterministic data

`ci/e2e-server.sh` boots and seeds NestJS, Postgres, and Redis once for the run.
The fresh-import journey submits
`http://127.0.0.1:3005/__e2e/ical/import.ics`. That endpoint is registered only
in the server test/E2E module graph, excluded from OpenAPI, and returns a
date-neutral event on the next UTC day. The backend fetches its own loopback URL,
so the journey needs no university endpoint and no emulator-specific URL for the
iCalendar source.

The visibility journey uses the existing `e2e-smoke-calendar` token through the
nested import helper. Its target and control events are both anchored on the next
UTC day, keeping the negative assertion meaningful if a job crosses midnight.

## Prerequisites and local command

- Install a release-config `development` variant on one booted simulator or
  emulator. The wrapper does not build or install the app.
- Install Maestro 2.8.0 and a JDK.
- Use Docker for the default lifecycle. `--native` is the Docker-less macOS-CI
  seam where the caller provisions Postgres and Redis.
- Build with the platform-local backend URL:
  `http://10.0.2.2:3005` for Android or `http://localhost:3005` for iOS, with
  `APP_VARIANT=development` and
  `BACKEND_ENVIRONMENT_CAPABILITY=development`.
- CI disables `apsd` in the iOS simulator with `quiesce-ios-simulator.sh`; local
  simulators do not need it.

From `mobile/`:

```bash
./e2e/run_e2e.sh
./e2e/run_e2e.sh --keep-up
./e2e/run_e2e.sh --native --startup-attempts 4
```

The wrapper boots the shared server lifecycle once, runs each top-level YAML in
a fresh Maestro process, stops at the first terminal failure, and tears the stack
down once. `--keep-up` retains the stack and prints the log/teardown commands.

## Two phones on one account

`run_two_devices.sh` plays a scenario of `two-devices/` on two Android emulators: a
short flow of `.maestro/two-devices/` on one phone, a question to the server, a flow
on the other phone. Nothing waits for a fixed time, and nothing is tried twice.

| Scenario                      | What it proves                                                                                                                                                                                |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sign-in-and-find-my-data.sh` | Phone A gives its data to an empty account. Phone B, empty, signs in and shows it. Then an edit of A shows on B, an edit of B shows on A, and an edit made in airplane mode arrives after it. |
| `sign-out-and-choose.sh`      | [Keep]: the data stays on the phone, and an edit made while signed out is in the account after the next sign-in. [Remove]: that phone is empty, the other phone and the account are not.      |
| `shared-calendar-name.sh`     | Two phones without an account rename the same shared calendar. By hand only.                                                                                                                  |

After each edit the script reads the record of the event in the database of the server
(`two-devices/lib/account.sh`), so a phone that shows its own copy cannot pass for a
sync. The nightly job then plays `tools/two-phones`: phones without screens on the
same server, for a restore of the database, a switch turned off and a deletion. A job of
its own plays a phone without a screen and a real browser on one account, with no emulator
([README](../tools/two-phones/README.md)).

Sign-in is played on Android only. GitHub's Macs are too small for two simulators and
have no Docker for the login server. The commits of #918 hold an unfinished start of a
sign-in journey on one iPhone simulator.

To play it on a computer (Linux, 16 GB):

```bash
docker compose -f server/docker-compose.worker.yml --profile login up -d postgres redis keycloak
./ci/e2e-server.sh up --native --accounts
./mobile/e2e/start_two_emulators.sh app-release.apk
./mobile/e2e/run_two_devices.sh --device-a emulator-5554 --device-b emulator-5556 \
  --record mobile/e2e/two-devices/sign-in-and-find-my-data.sh
```

The first line is for a machine of its own. Where `pnpm worker up` already runs, its
containers serve. The second line empties the database `timecalendar_test` and switches
accounts on there, and nowhere else. Before another try, run it again after
`./ci/e2e-server.sh down --native`: a scenario expects that its student has no account
yet. The app is the build of [the prerequisites](#prerequisites-and-local-command).

### The login page

Sometimes Android describes the toolbar of the browser and nothing of the login page,
although the page is on the screen. Maestro then finds no field. The cause is unknown.
Waiting 90 seconds did not help; a new browser did. So `helpers/log-in.yaml` closes the
browser and opens the page again, at most twice, before anything is typed. It keeps a
picture (`login-page-not-described.png`) and writes `REOPEN` in the job log. In run
51765728847 this happened once, and one new browser was enough.

A picture without the login page is another fault: look at the login server.

## Typed text

Every journey types its texts through `helpers/type-text.yaml`, except the password of
the login page, which cannot be read back. It treats a symptom, not a cause. Twice, on
a very slow iPhone simulator in CI, the field did not hold what Maestro typed:

- run 51320296149 (2026-12-23): `E2E Programme` became `EProgramme`;
- run 51583054242 (2026-12-24): `http://127.0.0.1:3005/__e2e/ical/import.ics`
  became `http:/127.0.0.1:3005/__e2e/ical/import.ics/`, with the cursor before the
  last `/`. The app was right to refuse that link.

In both runs the simulator logged "Keyboard queue task timeout detected" within 4
seconds of the first key. The cause is unknown: nothing shows whether the app, React
Native, iOS or Maestro loses or moves the keys.

The helper types once and waits up to 15 seconds for the exact text. If the text
is still wrong, it moves the cursor to the end, erases, and types again, at most
twice. The last check is required on the field and on the exact text, upper and
lower case included, so a wrong text always fails the journey.
A line break in the field counts as a space for Maestro; no journey types one.

A repaired journey is green, so look for the repair in the job log: search for
`RETYPE`. The line is inside the step that says which text it is, such as `Type the
calendar link`. Maestro prints a repeated command once, so one line means one or two
retypes. Only its `maestro.log`, which CI keeps for a failed run, has one "Erasing 60
characters" for each. Frequent retypes mean that the cause needs work. A failure on
the same step after `RETYPE` means that the repair did not work.

The repair was checked on an Android emulator, with damaged text typed on purpose.
It is not proven on an iPhone: there it has only the two failures above to go by.

## Retry and static integrity

Normal local runs attempt each flow once; Android CI
requests two attempts and iOS CI up to four. Retry classification is structural and reads
Maestro's per-flow `commands.json`. Assertion evidence, an independent failed
command, an evaluated assertion, or an interaction in the final restart epoch is
terminal. A missing record or a startup-only final epoch is retryable; malformed
records fail closed. Every retry starts the whole top-level journey in a new
Maestro process.

Baseline CI stays the primary feedback loop:

- Selector integrity has no static gate since `maestro-selectors.test.ts` was
  pruned (#571). When a `testID`, accessibility label or route a journey uses
  changes, grep `.maestro/` in the same PR; the daily native run is the proof.
- `test_run_e2e.sh` proves the exact inventory, lexical process-per-flow
  execution, helper exclusion, terminal stop, teardown, `--keep-up`, and the
  mutation-backed retry-classifier branches without allocating a device.
- `test_run_two_devices.sh` proves, with fake devices, the order of the steps, the
  stop at the first failure and the list of the scenarios.
- `test_quiesce_ios_simulator.sh` proves, against a fake `xcrun`, that the
  quiesce script disables `apsd` in order and fails while it is still loaded.

## Removed-flow coverage map

The reduction was audited against deterministic lower-level coverage. No valuable
uncovered behavior required a new mobile test; the only missing seam was the real
server-backed import fixture and create-path integration proof added with this
change.

| Removed native coverage                                                                   | Retained cheaper proof                                                                                                                                            |
| ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Activity pagination, unread watermark, tie ordering, current/cancelled routing            | Server `calendar-log` controller/repository/service suites; mobile `activity/data` pagination, restart, ownership, unread, and `activity-screen` component suites |
| Settings, About, changelog, appearance, notification, and timezone destinations           | `settings-screen`, `about-screen`, changelog, appearance, notification-settings, and timezone-settings component suites                                           |
| Backend environment switching and recovery                                                | `environment/data` orchestrator/session/store/switch suites and `environment-runtime-gate` / settings-control component suites                                    |
| Feedback reachability, validation, remembered email, and submit failure                   | `feedback/data`, `feedback/form`, and `feedback-screen` suites                                                                                                    |
| Shared-calendar rename and convergence                                                    | Server calendar rename/controller tests plus mobile `user-calendars/rename`, sync convergence, and rename-dialog suites                                           |
| Checklist CRUD, ordering, restart, and progress rendering                                 | `event-checklists/data` repository/restart/hooks/progress suites and checklist/progress renderer component suites                                                 |
| Per-event hide/un-hide                                                                    | `hidden-events` store/restart/hooks/component suites and calendar event-filter tests                                                                              |
| Standalone Home and Calendar reachability/rendering variants                              | `home-screen`, `calendar-screen`, agenda/timeline renderer, routing, and calendar data tests                                                                      |
| iCalendar inline validation, failure/retry/report, unlisted institution, and route wiring | `validate-url`, `ical-url-screen`, programme/connect/manual-import, and school-picker component/data suites                                                       |
| Harness recovery fixtures and UI-polish variants                                          | Device-free classifier/harness mutation fixtures, recursive selector integrity, and owning component suites                                                       |

Do not mechanically recreate a removed assertion. Add lower-level coverage only
when a valuable behavior is genuinely absent, and prefer replacing a smoke
journey over growing the daily pack. More than five top-level business journeys
requires an explicit owner decision.

## CI evidence

The native workflow runs daily on `main` and may be manually dispatched with an
explicit ref or SHA. Every run resolves one immutable commit, builds the server
image and runs both platforms against it; nothing is skipped. The Android app is built
once, for the three journeys and for the two phones, which are two jobs: a fault in one
does not hide the other. Android and iOS retain Maestro debug output and server logs on
failure. The job of the two phones always keeps its videos (`two-phones`). The one of the
phone and the browser keeps the Playwright traces and the logs of the servers when it fails
(`phone-and-browser`), and says in its summary which commit it ran. Native results are health
evidence; ordinary pull requests rely on the static and lower-level gates above.
