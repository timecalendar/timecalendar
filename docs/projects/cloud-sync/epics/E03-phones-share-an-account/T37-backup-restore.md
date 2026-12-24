---
kind: ticket
id: T37
epic: E03
status: planned
traces-to: [P02, P06, P09, D10, D11]
depends-on: [T51, T17, T36]
size: L
confidence: medium
---

# T37: [platform] The database can be restored without the provider's help, and we know when sync is broken

## Outcome

An encrypted copy of the TimeCalendar database is made every day outside the cluster, and a workflow proves on demand that it can be restored. The six alerts of [design.md](../../design.md) reach the operator, and one page shows the state of sync.

## Scope

*Backups*

- Daily job for preprod and production, encrypted with `age`, kept 30 days, with the age, the size and the duration of the last good copy in metrics. The production private key is never in the cluster nor in GitHub.
- The copy holds every table. Three are copied without their rows: `calendar_log`, `subscriber_calendar_log` and `calendar_failure`. The list is written once, for the job and the workflow. A new table is copied by default. Timetables are copied, because without them a phone shows an empty timetable until the school answers, and for ever when its address is dead.
- The copy goes straight to the storage, in several parts, without a file on disk. If one step fails, the copy fails. It starts at 01:00 UTC, before the cleanup of 03:00, and is stopped after 60 minutes. No server version with a database migration is deployed while it runs.
- The job reads the database with a user that can only read this database.
- Workflow that takes the last preprod copy, restores it into an empty Postgres in a container of the workflow, replays the deletions, which also fills the closed accounts again, starts a new epoch for every account, counts and compares, then removes everything. It fails if one of the three tables is absent or has rows, if a copied table refers to one of them, or if a table that had rows at the time of the copy is empty.
- The version of Postgres is one value, the same for the job, the workflow and the server. The owner's move to the latest version changes that value.
- `BACKUP.md` for production: the size, the duration and the limits of the first copy, and the procedure step by step.

*What the procedure says*

- Use the provider's copy first when it exists, because it loses minutes. The daily copy can lose a day.
- The background jobs run inside the server. Every step is finished before a server is connected to the restored database.
- Count the calendars without a timetable. Only those being created during the copy may be there. If there are more, stop.
- If the copy is less than 2 days old, leave notifications on. A student may be told again about a recent change, but a class cancelled during the outage is not missed.
- If the copy is older, or if timetables are missing, set the cursor of `notify_fanout_cursor` one day ahead, and back to the present time when the first refreshes are done. Changes found in between stay in the activity screen and send nothing.
- Known losses: calendars added since the copy, the activity history on the server, and notification settings changed since the copy.

*Alerts*

- Alerts, dashboard and a probe of the login page, as code, on the names of T51. A pause on purpose raises nothing.

**Depends on:** the names of T51, the command of T17 that replays the deletions, and the one of T36 that starts a new epoch.

## Definition of done

- The workflow passes with a local Postgres and stand-ins for storage and keys. No step can write to the running database.
- What the setup thread runs on preprod after the merge is written step by step, with the place for the duration.
- What the setup thread does with the first production copy is written too: measure it, compare it with the limits, then restore it once by hand into a separate database, with the time it takes, before anybody outside the team signs in. The workflow proves only the small preprod copy.
- Each alert has a sentence that says what to do.

## Acceptance and verification

- The scripts are tested on the pull request with a local Postgres of the same version, as in `<sister-app>-restore-drill.yml`. The setup thread runs it on preprod after the merge and links the run in the pull request. The ticket does not wait for it.
- Tests of the rules with sample series, or the checks the repository already runs. A failure of the backup on purpose raises its metric.
- A test checks that every metric named by a rule or by the dashboard is one the server publishes.

## Product QA

QA: none. The journey with phones ahead of the backup belongs to T40.

## Likely work sites and reading

- `platform/docs/backup-strategy.md`, `.github/workflows/<sister-app>-restore-drill.yml` as a model
- `platform/terraform/envs/observability/timecalendar.tf`, `<sister-app>.tf:95` as a model, `vmagent/values.yaml`
- [R08](../../research/R08-privacy-security-ops.md) sections 5.2 and 6.5, [R11](../../research/R11-testing-rollout.md) sections 8.2 and 8.3

## Size and confidence drivers

Models exist for another product.
