---
kind: ticket
id: T37
epic: E03
status: planned
traces-to: [P02, P09, D10, D11]
depends-on: [T36]
size: M
confidence: medium
---

# T37: [platform] The database can be restored without the provider's help

## Outcome

An encrypted copy of the TimeCalendar database is made every day outside the cluster, and a workflow proves on demand that it can be restored.

## Scope

- Daily job for preprod and production, encrypted with `age`, kept 30 days, with the age of the last good copy in a metric. The production private key is never in the cluster nor in GitHub.
- Workflow that takes the last preprod copy, restores it into a new empty database, replays the deletions, which also fills the closed accounts again, starts a new epoch for every account, counts and compares, then removes everything.
- `BACKUP.md` for production, and the procedure step by step.

**Depends on:** the restore runs the commands of T36: replay of deletions and new epoch.

## Definition of done

- The workflow passes on preprod, with its duration written down.
- No step can write to the running database.

## Acceptance and verification

- The scripts are tested on the pull request with a local Postgres of the same version, as in `<sister-app>-restore-drill.yml`. The run on preprod follows the merge and is linked in the pull request.
- A failure on purpose raises the metric used by T38.

## Product QA

QA: none. The journey with phones ahead of the backup belongs to T40.

## Likely work sites and reading

- `platform/docs/backup-strategy.md`, `.github/workflows/<sister-app>-restore-drill.yml` as a model
- [R08](../../research/R08-privacy-security-ops.md) sections 5.2 and 6.5

## Size and confidence drivers

A model exists for another product. The Postgres version differs.
