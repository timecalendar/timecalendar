---
kind: decision
id: D10
status: approved
traces-to: [P05, P09]
---

# D10: Store little, keep it for a stated time, and delete it for good

## Context and evidence

Until now the server held no personal text. With an account it stores notes, events and tasks, some of
them about health or religion, written by people who may be 13. The published policy, the store pages
and the review notes say the opposite of what sync does: ten statements change on the same day
([R08](../research/R08-privacy-security-ops.md), section 3).

Apple requires account deletion in the app. Google Play also requires a page that works without it.

## Choice

**Legal basis:** the service the student asks for (GDPR article 6(1)(b)). The account screen states
what is stored, where, and that it is not encrypted end to end.

**Age:** the privacy policy says that an account needs 15 years or more, or the agreement of a parent. The sign-up page
does not repeat it. No date of birth.

**Never collected or done:** name, photo, school, device list, usage of the content. No reading,
indexing or model training on student text. No admin screen shows it.

**Content never leaves the database path.** It appears in no log, trace, error report, queue or push
notification. A test sends marked text through every route and searches the outputs.

| Data | Kept |
| --- | --- |
| Account and content | Until deletion, or 24 months after the last use, with an email at least 30 days before if an address works. Without one, the same 24 months. A mailbox that the mail server reports as full or disabled is tried until 24 months, then has 30 days more. After an answer of the mail server that we cannot read, the account stays until a person acts |
| Text of a deleted item | 30 days, so that a mistake can be repaired. Its id stays while the account exists |
| Memory of accepted requests | 180 days |
| Logs | 15 days, without content |
| Encrypted backups | 30 days |
| Proof that an account was deleted, in the backup storage | 40 days: a keyed hash of the sign-in identity, the random id and the date |
| Random id of a deleted account, and the date | 400 days, so that a phone that comes back late can say why sync ended. Nothing links it to a person |

The date of last use is stored from the first day, because it cannot be rebuilt later.

**Deleting an account:**

1. If Apple was used, withdraw Apple's access, with a short time limit ([D07](D07-identity.md)).
2. In one transaction, delete the row of the account, which erases the content and the links, and write its random
   id, issuer and subject in a separate table of **closed accounts**.
3. Write the deletion record to the backup storage, and only then answer the student. After
   5 seconds without success, the answer leaves anyway, and the job below takes over.
4. A job writes the record if it is missing, and deletes the Keycloak user. It repeats until both succeed.
5. A day after the Keycloak user is gone, the issuer and the subject are erased from the closed account. The id and
   the date stay 400 days.

Until step 5, nobody can start an account with this sign-in identity, whatever the date of the token. A student who
comes back has a new identity as soon as the Keycloak user is deleted.

**Every device learns it.** With a token still valid, sync answers "deleted". Later the token cannot be renewed, so the
device asks a public route whether the account with this random id was deleted, and gets yes or no. The answer no is
the same for an open account and for an id that never existed. Phones and tablets
then sign out and **keep their data**. A browser removes its copy, as at every sign-out on the web. School calendars
stay without any link to the account. Before the deletion, the student can ask us to delete them: support notes their
ids with `copy-data`, and deletes them once the account is gone, except one that another account holds. Afterwards,
only a device that still has the calendar gives its id.

**After any restore,** the deletion record is replayed before the server opens to students. It deletes the account
again and writes its random
id and date back into the closed accounts, so that late devices still learn it.

**A copy of one's data:** the student writes to support, which runs a script that produces one JSON
file. The delay is one month at most, as the law requires.

## Options considered

| Option | Why not |
| --- | --- |
| End-to-end encryption | Decided by the owner. A lost password would lose everything |
| Consent as the legal basis | Withdrawing it equals deleting the account, which already exists. It adds parental rules without adding protection |
| Ask for a date of birth | Collects more personal data in order to protect personal data |
| Delete the Keycloak user first | A failure there would block a deletion the law requires |
| Wipe the other devices | Surprises the student and contradicts "your data stays on your phone" |
| Immediate erasure of deleted items | One wrong tap, or one bug, could not be repaired |
| Self-service export at launch | A day of work for a rare request. It can be added when support receives the third one |

## Tradeoffs and consequences

- Our server can read student text. We say it plainly.
- If the backup storage is unavailable during a deletion, and the database is lost before it returns, a restore
  brings the account back. Two providers must fail within the same hours. The student has to delete it again.
- A phone that comes back more than 400 days after the deletion reads "session ended" instead of "deleted".
- The warning after 23 months reads the email address from Keycloak at that moment. Our server never stores it. It
  leaves from the sender registered with Apple, or Apple's hidden addresses would refuse it.
- The job knows only what the mail server answers at once. An email that is accepted and comes back later counts as sent.
- A failed run of this job must reach a person before the job is switched on in production.
- Support work grows by three written procedures: deletion for somebody who cannot sign in, copy of
  data, and incident.
- The privacy policy, the Apple label, the Play form, the review notes and the texts in both apps change
  together with the first build that can sign in.

## Approval

- D10: approved by advisor (Claude Opus 5.6 xhigh, task cloud-sync-gate-design-r1, round 1),
  2026-12-23, verdict `approve_with_edits`, all edits applied; mandate: "auto until the roadmap is approved";
  evidence `D10-privacy-deletion-retention.md` body sha256 `acf2982c15a9`
- T40 published texts: `approve_with_edits` by advisor (Claude Opus 5.6 xhigh, task cloud-sync-phone-1-advisor-T40C-r1, round 1),
  2026-12-25; mandate: "auto until the end"; evidence `a859b9011`
- T40 texts, erasing our copy of a timetable: `approve_with_edits` by advisor (Claude Opus 5.6 xhigh, task
  12c223ac-979c-4a2e-9f5d-60bc6d2b2533, round 1), 2026-12-25; mandate: "auto until the end"; evidence `2d326ee65`
- T40 published texts, round 2: `approve_with_edits` by advisor (Claude Opus 5.6 xhigh, task cloud-sync-phone-1-advisor-T40C-r2,
  round 2), 2026-12-25; mandate: "auto until the end"; evidence `7193c1446`
- D10, amendment (an unused account that nobody can be written to ends after the same time): approved by advisor
  (Claude Opus 5.6 xhigh, task cloud-sync-phone-1-advisor-T40C-r1, round 1), 2026-12-25, verdict
  `approve_with_edits`; mandate: "auto until the end"; evidence `a859b9011`. Its rule that any 5xx at `RCPT TO`
  starts the 30 days is replaced by the next amendment
- D10, amendment (a full or disabled mailbox has 30 days more, and an answer of the mail server that we cannot
  read waits for a person): approved by advisor (Claude Opus 5.6 xhigh, task
  cloud-sync-server-1-advisor-full-mailbox-r1, round 1), 2026-12-25, verdict `approve_with_edits`, required edits
  applied; mandate: "auto until the end"; evidence `dc276e807`
