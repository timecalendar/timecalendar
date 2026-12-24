---
kind: ticket
id: T36
epic: E03
status: planned
traces-to: [P06, P09, D10, D11]
depends-on: [T51]
size: M
confidence: medium
---

# T36: [timecalendar] Support can help without reading a student's notes

## Outcome

From an email address or a support code, the operator sees the state of an account without its content, and can block it, restart a deletion, or produce the student's copy of their data.

## Scope

- Server commands: look up, block and unblock, restart a deletion, copy of data as one JSON file, start a new epoch after a restore and add it to the list of restores, bring back an item deleted less than 30 days ago.
- Protected workflows in the platform repository to run them. They record who ran what. The copy goes to an encrypted file, never to a log.
- Written procedures: lost notes, impossible sign-in, deletion request, copy of data, incident.

**Depends on:** the commands act on the tables of T51. Restarting a deletion calls T17: whichever merges second connects them.

## Definition of done

- No command prints a text written by a student.

## Acceptance and verification

- A test of each command. The marked text test covers their output.
- The scripts of the workflows are tested on the pull request. GitHub starts a new workflow by hand only once it is on the default branch, so the setup thread runs each one once on preprod after the merge and adds the links to the pull request. The ticket does not wait for these runs.

## Product QA

QA: none. No student sees it.

## Likely work sites and reading

- `server/src/scripts/`, `platform/.github/workflows/inventory-<sister-app>-keycloak.yml` as a model, `platform/docs/runbooks/`
- [R11](../../research/R11-testing-rollout.md) section 8.2

## Size and confidence drivers

Simple commands. Two repositories.
