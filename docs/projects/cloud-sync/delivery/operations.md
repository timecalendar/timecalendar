# Delivery receipt: login, operations and texts

Run `cloud-sync-ops-1`, generation 1. Backend: T3 Code delegated tasks, at most two workers at a time. The mandate is in the
[README](../README.md#delivery). Plan revision `177b211f`.

| Ticket | Depends on | Status | Attempt | Pull request | Review | QA |
| --- | --- | --- | --- | --- | --- | --- |
| T53 | none | done | 1 | #743, repairs #747 | R1, by another model: findings fixed in #747 | none |
| T49, server | none | done | 1 | #744 | before the merge, by another model: changes needed, all settled. One of them by the advisor: a failed refresh of one calendar is logged and does not fail the answer | run over HTTP and in a terminal. The rest with the two other parts |
| T49, phone | T52, T43, T09 | done | 1 | #810 | before the merge, by another model, two rounds: 9 repairs, then 4. The last 4 were read by the orchestrator only | passed on an Android emulator beside the website: removed on one, lost on both, added again, deleted. Light, dark and large text. Not checked: iPhone, a screen reader by ear, real notifications |
| T49, website | T11, T49 server | done | 1 | #759 | before the merge, by another model, four rounds: all findings that lose data are fixed. The last small repair was read by the orchestrator only | passed in a browser on the second commit, and beside the phone with #810 |
| T02 | none | done | 1 | #752, repairs #803 | R8, first part: findings fixed in #803 | none |
| T22 | T53 | done | 1 | #756, the label of the first password #760, the way back from Apple #801, the name of the provider #805 | R7: two small findings fixed in #788 | passed on a local login server with the theme |
| T35 | none | done | 2 | #763, corrections of the advisor #766, contact messages #771 and their texts #781, #786, repairs #802 | R8, first part: sentences that were false before any account exists, fixed in #802 | none |
| T37 | T51, T17, T36 | done | 1 | lyrolab/platform#542, merged by the setup thread | before the merge, by two other models, three rounds: all findings that lose or show data are fixed. What is copied: decided by the advisor on 2026-12-24 | passed on preprod on 2026-12-25, see below |

#746 corrected the decision and the tickets about the token of Apple. Attempt 1 of T35 never started: its checkout timed out.

This thread writes code only (owner, 2026-12-24). T39, the merges in the platform and Keycloak repositories, and the runs on preprod
belong to the thread "Sign-in setup". It is told when R7 is finished with its findings fixed, because T39 waits for it.

Runs still open there: publish the image of the theme (the right to write the package), put the theme in the login image, set it on
the realms, then one real sign-up and one reset on a phone. Not verified before that: a real mail program, Safari, a screen reader.

Open for the owner before the first public 4.0.0: whether the AI of the feedback tool is turned off for our messages, and whether
the processing agreement with the company that publishes the tool is accepted. Until an answer, every text takes the AI as on and the
messages as shared. See point 5 of [published-texts.md](../published-texts.md#before-setting-the-date).

R7 is finished: T22, T34 and T25 are read, and what had to be fixed before accounts are switched on is merged. T34 is repaired in #798
by the website thread. T25 was read twice, once for its sign-in security, and repaired by the phone thread: signing out could erase the
only copy of the data (#806), and a start of the app during a sign-in could show one student's name over another student's session
(#807). The rest is in the briefs of T55 (before the real sync) and T56 (before the real deletion), each reviewed before its merge.

R8 has read T02, T35, T36 and T37. What had to be fixed in T36 is in #844 and lyrolab/platform#541, and the setup thread ran the
support commands on preprod after it: 23 runs, all as expected.

R8 is finished: T40 is read too, in three parts, on 2026-12-25. The rehearsals of a restore (#923), the published texts (#929, #937)
and the nightly run with two phones (#918) are accepted. Three runs in a row passed, with their videos. Two small
findings, a raw title and a planned run that another run could cancel, are repaired in #957. The first planned run on `main` with two
phones passed on 2026-12-26 (run 51932293531). Not proven: a sign-in on an iPhone. GitHub had no Mac for the iPhone journeys of that
run, so they were started again the same day.

The alert on a device whose position is ahead of the server, as after a wrong restore, is merged in lyrolab/platform#552.

## The first restore test

On preprod, 2026-12-25: a copy made in 2 seconds, restored into an empty database in 1 second, the whole run in 1 min 18 s. All 20
tables were the same as what the copy said. Preprod had no account, so nothing was deleted again and no account got a new epoch: those
two steps are proved by the tests on a local database only. The first scheduled run on preprod was not seen yet.

Still open, all at the setup thread:

- With accounts on in preprod (T39): the restore test again, with an account deleted after the copy; an account brought back after a
  deletion made on a real phone; the support answer "Last sync change accepted" with a real time.
- On production, before anybody outside the team signs in: a server that contains #844, a first copy by hand with its time and size
  written down, one restore by hand done by the owner, then the daily copy switched on. It is off today.
- The dashboard opened once in Grafana. Its queries were run and answer; the panels of sync are empty while nobody syncs.

The sign-in page of production already answers, so its alert is on, even while accounts are off there.

## The five other rehearsals

On 2026-12-28, on a local environment started on CI, with a real server, a real database and the local login server.
[The server job](https://github.com/timecalendar/timecalendar/actions/runs/52329790210/job/161845689385) played them from 15:52 to
15:56 UTC and found no difference. It played the server only, the phones were played by a script. The three restores with devices were
played again in the same job: no difference either.

The phone jobs of that run are red. Most steps failed on their own script, and one on a real fault: after "Sign out and remove", the
removed text could still be read in the database file of the phone. They passed in run 52337396754, with the same app, once the script
was repaired and set to report that fault without failing. #1094 repairs the fault itself. Where the red run said that the events of
two phones differ, the lines it kept differ only in `exported_at` and in the order of the JSON fields. It kept 3 of the 200 events of
the full account, two of them cut short. The green run compared all the other values and found them equal.

- **Account deletion, 2026-12-28.** The texts of the student were in a copy of the database before, and nowhere in a copy after. The
  login was erased at once. Its identifier stayed one day in `closed_account`, as [D10](../decisions/D10-privacy-deletion-retention.md)
  says, and was then erased too. The other student saw nothing.
- **Deletion with the login server stopped, 2026-12-28.** The data was erased at once. The login was written down as still to erase, and
  no new account could start on it (410, `ACCOUNT_DELETED`). Once the login server was back, the login was erased after 41 seconds,
  without anybody.
- **Sign-in outage, 2026-12-28.** With the login server stopped, `/health` stayed good and a signed-in student still synced. Only the
  renewal of the session failed. The same session was renewed after the outage.
- **Sync paused, 2026-12-28.** A sync was told 503, `SYNC_PAUSED`, and nothing was written. The rest of the server worked, and an account
  could still be deleted. The waiting edit left after the pause.
- **Return of the server to its previous version, 2026-12-28.** The server of `2bb7fcd3`, older than the last change of the database
  (`AddRefreshesInBackground1798000000000`), was healthy on the new database. It read the items, took an edit, a deletion and a new
  event, and deleted an account. The new server, back again, showed all of it.

## Login, and the order for production

The login server says which provider a sign-in came from (`identity_provider`). Checked on a local login server: the claim does not
stay from one sign-in to the next. On preprod the password case is checked, the Google case is still open at the setup thread.

Order for production: the server with #744 and #792 comes before any phone build or update with #810, because the phone now refreshes
with `POST /v1/calendars/sync`. The thread "Before version 4" has this for its release steps.

Once a phone release with #810 is out, production never goes back to a server without #744 and #792.

Task keys: `cloud-sync-ops-1-<ticket>-<role>-<n>`. Next action: none. T39 belongs to the thread "Sign-in setup".
