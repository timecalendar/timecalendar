---
kind: ticket
id: T37
epic: E03
status: done
traces-to: [P02, P06, P09, D10, D11]
depends-on: [T51, T17, T36]
size: L
confidence: medium
---

# T37: [platform] Accounts are right after a restore of the database, and we know when sync is broken

## Outcome

After a restore of the database, deleted accounts stay deleted and every device repairs what the copy misses. The alerts of [design.md](../../design.md) reach the operator, and one page shows the state of sync.

## Scope

*After a restore*

The copies of the database and how they are made are not part of this project. The page starts when a copy is in a new database.

- The background jobs run inside the server. Every step is finished before a server is connected to the restored database.
- The deletions are replayed, which also fills the closed accounts again, then every account gets a new epoch.
- Count the calendars without a timetable. Only those being created during the copy may be there. If there are more, stop.
- If the copy is less than 2 days old, leave notifications on. A student may be told again about a recent change, but a class cancelled during the outage is not missed.
- If the copy is older, or if timetables are missing, set the cursor of `notify_fanout_cursor` one day ahead. Changes found in between stay in the activity screen and send nothing.
- Known losses: calendars added since the copy, and notification settings changed since the copy.

*Alerts*

- Alerts, dashboard and a probe of the login page, as code, on the names of T51. A pause on purpose raises nothing.

**Depends on:** the names of T51, the command of T17 that replays the deletions, and the one of T36 that starts a new epoch.

## Definition of done

- The page says step by step what to run, what to compare and when to stop.
- Each alert has a sentence that says what to do.

## Acceptance and verification

- Tests of the rules with sample series, or the checks the repository already runs.
- A test checks that every metric named by a rule or by the dashboard is one the server publishes.

## Product QA

QA: none. The journey with phones ahead of the backup belongs to T40.

## Likely work sites and reading

- `platform/docs/runbooks/timecalendar-restore.md`
- `platform/terraform/envs/observability/timecalendar.tf`, `<sister-app>.tf:95` as a model, `vmagent/values.yaml`
- [R08](../../research/R08-privacy-security-ops.md) sections 5.2 and 6.5, [R11](../../research/R11-testing-rollout.md) sections 8.2 and 8.3

## Size and confidence drivers

Models exist for another product.
