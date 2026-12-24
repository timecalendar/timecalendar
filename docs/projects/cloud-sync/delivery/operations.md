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
| T37 | T51, T17, T36 | waits for T36 | | | what is copied: decided by the advisor on 2026-12-24. R8. Platform parts reviewed, then handed over, not merged here | none. The preprod run is done by the setup thread |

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

R8 has read T02 and T35. T36, T37 and T40 are read after their merge.

The login server says which provider a sign-in came from (`identity_provider`). Checked on a local login server: the claim does not
stay from one sign-in to the next. On preprod the password case is checked, the Google case is still open at the setup thread.

Order for production: the server with #744 and #792 comes before any phone build or update with #810, because the phone now refreshes
with `POST /v1/calendars/sync`. The thread "Before version 4" has this for its release steps.

To follow: `calendar_sync_total` counts a success before the calendar is saved.

Task keys: `cloud-sync-ops-1-<ticket>-<role>-<n>`. Next action: when a worker finishes, check its proof.
