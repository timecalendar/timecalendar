---
kind: decision
id: D05
status: approved
traces-to: [P01, P02, P08]
---

# D05: The account holds subscriptions, and removing one never deletes a shared calendar

## Context and evidence

A calendar on the server is anonymous. Whoever knows its token can read, rename and delete it, and
several people can hold the same one. The phone uses the server's id as its own key.

- `POST /v1/calendars/delete` needs only the token and deletes the row at once, for everybody
  ([V01](../research/V01-coordinator-checks.md)). It arrived with pull request #706, in
  production since 2026-12-23.
- The name is stored on the shared row, so one person's private name shows on another's phone.
- Importing the same school link on two devices gives two server calendars. For most systems the
  classes have the same ids in both; for feeds with random ids they do not
  ([X02](../research/X02-event-identity.md), section 6).
- The same link read with another school's rules gives other titles.

## Choice

**The account stores a subscription: the student's own name, visibility and colour for a calendar,
plus a link to the server calendar.**

- The subscription has its own id, created on the device. It is the record's key. The server calendar
  behind it can be replaced without changing the subscription.
- The link is a row in `account_calendar` with a foreign key to `calendar`. It is created only by
  showing a valid token for that calendar: the change that creates a subscription carries it as `link`, also when a
  device repairs a subscription after a restore. The token is never stored in a record. If the server no longer has
  that calendar, the creation is refused, and the calendar stays on this device with the sentence for a calendar that
  no longer exists. This stays so when a restore of the server brings that calendar back, until the student changes it.
- **The student's name for a calendar belongs to the subscription.** Signed in, a rename works offline and follows
  the student. Without an account a rename still changes the shared name, as today.
  Signed in, or on a phone that kept the data of an account, an import does not send the name the student typed: a new
  calendar gets an empty shared name, and one that is added again keeps at most the shared name it had. A calendar
  imported outside an account keeps the shared name it was given there.
- **Same calendar, one subscription.** Two subscriptions of one account are the same when the cleaned
  address, the school and the import settings are all equal. The older one stays, and receives the name or colour it
  never had. The server answers with its id, and the device moves its local rows to it in one transaction. The
  server remembers the merged id as long as the account lives, like a deletion, so a phone that repeats its request
  a year later cannot bring a removed calendar back. Accounts are never compared with each other.
  An edit of the merged id is sent again for the one that stays, and counts as seen what the merge wrote there. A deletion of it is not: removing the second of two equal
  calendars never removes the first.
  A student who sees two copies of a calendar and removes the older one keeps the new one: the device sends the removal
  first. If the new copy was already on its way, the account had merged the two, and the removal takes both away.
  The same happens to a copy that another device added and that the student did not see: [D02](D02-conflict-rules.md), loss 13.
- **Adding a missing calendar again keeps the subscription.** When the server no longer has the calendar, the student
  imports the link again, and the change carries the new token. The first device that does it wins: the others receive
  its calendar, and a second link is ignored. This is also true on one device, when a restore of the server or of the
  phone left a calendar in the account that the device has not heard of. A calendar that works is never replaced this way:
  one that the server has and that did not stop (see the next point). So an old request cannot bring an older one back, and
  a link that died a few days ago can stay for now: the student can then add the other link as another calendar.
  The name and the colour stay, and the calendar is shown. If the account already has that
  calendar under another subscription, this one is merged into it. In an account this action has no undo, because the
  old calendar no longer exists. After a restore, no device sends a link by itself for a subscription that the account
  still has: the student adds it again. When the account has this subscription without a calendar, and a device that
  added it again has no link to give, that creation ends. What the student typed is sent, each value with its own time.
  The student adds the calendar again. A phone gives its link whenever it holds one. Its own mark "no longer available"
  changes what the student sees, never what the account is told. When the account says that it has no calendar, the phone
  forgets the old link and keeps the classes, so a refresh cannot show the calendar as working here only. If the account
  has the calendar again, its link comes back with it.
- **A new link for a calendar that stopped keeps the subscription too.** A school can cancel a link while our server still
  has the calendar. When its refresh has failed for 5 days, on 3 different days, with no success since, it counts as
  stopped, and a change with the token of another calendar that did not stop replaces it, by the same rules. Without this,
  the phone that got the new link shows new classes, and the other devices keep the old ones for good. **It must be merged
  before accounts open on phones.**
- **A removed subscription never comes back on its own.** Adding the calendar again creates a new one.
  Only a restore of the server can bring it back, and it then takes in the one added since:
  [D02](D02-conflict-rules.md), loss 12.

**Removing a calendar never deletes it for others.** The server cannot know who else holds it, so it never deletes one
on request.

| Who removes | Effect |
| --- | --- |
| A signed-in student | The subscription ends on all their devices. The shared calendar is not touched |
| Anyone without an account, in any app version | Gone from that device. The old route answers as before and leaves the shared calendar |
| The daily job for calendars nobody opened for 365 days (it came with #706) | Deletes them, except those linked to an account |
| Support, on a written request about a personal link | Deletes the calendar, after a check that the person holds it and that no account holds it |

Deleting an account removes its links. The calendars then follow the ordinary rules.

This change to deletion is in production **before the first account can start**. Until then each calendar has one owner,
because every import creates a copy of its own, and the immediate deletion of #706 harms nobody except a student whose
old and new phone hold the same copy.

An account holds up to 30 calendars. The web's limit of 12 rises to the same number.

## Options considered

| Option | Why not |
| --- | --- |
| Use the server's calendar id as the record key | Simplest today. Every later need to replace a link (new school year, new address) would break the student's data |
| Keep the name on the shared calendar | A private name shows on other people's phones |
| Delete the shared calendar when no account links to it | People without an account hold calendars too, and the server cannot know them |
| Set the last access date back to make the existing job delete sooner | No new column, but it also stops background refresh for somebody still using the calendar |
| Delete it some months after a request, unless somebody opens it | Still takes the calendar from a person who was away, which [P08](../product.md) forbids. One more column and one more rule |
| One shared calendar per school link for everybody | Many links are personal, and it would merge strangers' data |

## Tradeoffs and consequences

- A calendar stays on our server for up to a year after its last use, even when everybody removed it. The privacy
  policy, which promises an immediate deletion since #706, says so instead.
- When a phone moves to the calendar the account already had, its classes are the same or nearly the
  same. Marks and tasks find their class again through [D06](D06-class-identity.md).
- The meaning of the old delete route changes for installed apps, in the safe direction only.
- Existing holders of a token can still read a calendar. Signing in does not make tokens private.

## Approval

- D05: approved by advisor (Claude Opus 5.6 xhigh, task cloud-sync-gate-design-r1, round 1),
  2026-12-23, verdict `approve_with_edits`, all edits applied; mandate: "auto until the roadmap is approved";
  evidence `D05-calendars.md` body sha256 `28856d777878`
- D05, amendment (the change to deletion comes after version 4 and before accounts): approved by human (owner), 2026-12-23;
  T3 Code thread "Local vs. Cloud Sync": "Can I move this ticket to the cloud sync project?" "yes."
- D05, amendment (one fact: the present removal is in production): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-gate-parallel-roadmap-r1, round 1),
  2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end", given with "just rework on the roadmap before"; evidence #737 at `06ecb932`,
  the edits in the commits after it
- D05, clarification (an edit and a deletion of a merged calendar): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-server-1-advisor-contract-r1, round 1), 2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end"; evidence #741 at `0920a76a`
- D05, amendment (adding again a calendar that the server no longer has): approved by advisor
  (Claude Opus 5.6 xhigh, task cloud-sync-server-1-advisor-calendar-link-r1, round 1), 2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end"; evidence `main` at `61ee4093` and #789
- D05, amendment (a new link replaces a calendar that stopped): approved by advisor
  (Claude Opus 5.6 xhigh, task `268e9ec1-c5d5-48d2-93a4-1db554b8c762`, round 1), 2026-12-25, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the PR"; evidence #866
- D05, amendment (removing the older of two copies of a calendar): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-server-1-advisor-simulator-findings-r1, round 1), 2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end"; evidence `5a97ef2c` in #780
- D05, amendment (a restore can bring a removed calendar back): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-server-1-advisor-restored-calendar-r1, round 1), 2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end"; evidence #824
- D05, amendment (the name typed at an import): `approve_with_edits` by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-phone-1-advisor-R4-r1, round 1), 2026-12-24; mandate: "auto until the end"; evidence `20e5b6155`
- D05, amendment (a removal can take away a copy that the student did not see): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-server-1-advisor-calendar-removal-r1, round 1), 2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end"; evidence #824
- D05, amendment (a second link for a calendar that the account has back): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-server-1-advisor-second-link-r1, round 1), 2026-12-25, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end"; evidence `bf99b9832`
- D05, amendment (a refused calendar that a restore brings back): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-server-1-advisor-refused-calendar-restore-r1, round 1), 2026-12-25, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end"; evidence `584de508a`
- D05, amendment (a calendar added again whose link the device cannot give): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-server-1-advisor-hidden-link-r1, round 1), 2026-12-25, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end"; evidence `033069584`
