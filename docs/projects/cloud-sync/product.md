---
kind: product
status: approved
decision: go
---

# Cloud sync: product

## Problem and evidence

A student's timetable is made of two things. The school's classes, which any device can fetch again
from the school's link. And what the student added by hand: calendar names, subject names, colours
and notes, hidden classes, personal events, tasks, exam marks. The second part exists on one device
only, and typing it again is the only way to have it elsewhere.

Labels used below: **observed** (seen in code, stores or live systems, with the date), **owner**
(said by the owner), **inferred** (our reading).

**What supports the project**

- The owner has decided to build it: "ideally student connects to google/apple/email-password [...]
  and everything is synced seamlessly" (owner, 2026-12-23).
- Students probably have the second device (inferred). 92% of French people aged 18 to 24 own a
  computer ([R09](research/R09-contrarian.md), section 3.1), and TimeCalendar now has a web
  calendar next to the phone app.
- The web calendar cannot hide a class, add a personal event or keep a task, and tells its users
  that it is independent from the app "pour le moment" (observed, 2026-12-23).
- Browser storage is fragile: Safari erases a site's data after seven days of Safari use without a
  visit to that site ([R08](research/R08-privacy-security-ops.md), section 4.4).
- iCloud and Android backups each stay inside their own system. They restore a new phone of the
  same kind, never the move from Android to iPhone, and never the laptop.

**What weakens it**

- Few people ask. Out of 34 French App Store reviews, one asks for sync (2023-10-25), two more
  describe trouble with a new or second device, and about 18 are about import and refresh
  (observed, 2026-12-23).
- The main alternative is importing the timetable again. It brings the classes back and loses only
  what the student added (inferred, simulated interviews, [S01](research/S01-interviews-opus.md),
  section 4.1).
- The option will never be promoted, by the owner's rule. Few students will find it.

**What the current code would do if sync were simply added on top** (observed, 2026-12-23)

- Removing a calendar on one phone erases the server copy that the student's other devices would
  use. This is in production since 2026-12-23.
- Tasks, hidden classes and exam marks point to a class by its position in the school's file. When
  the school moves the class, they can detach from it.
- Several sentences we publish would become false. The store page says that the student's data
  "restent sur votre appareil" and that there is "aucun compte".

The second hurts students who will never have an account. The first must be fixed before two
devices share a calendar. Both are part of this project.

## Users and desired outcomes

The user is a student, in secondary school or university, mostly in France. Two situations bring
them here: a second device next to the first (phone and laptop, phone and tablet), and a new phone,
above all when it runs the other system.

### P01. The same timetable on every device

**Outcome:** after signing in on a second phone, tablet or browser, the student finds their
calendars and everything they added, and later edits follow by themselves.

**Acceptance evidence:**

- A phone holding 5 calendars, 200 personal events, 500 tasks, 100 hidden classes and 60 customised
  subjects signs in. A clean second device then shows identical content, on iPhone, Android and
  web.
- An edit that one device has sent is visible on another within ten seconds of opening or returning
  to it, on a normal connection, for each of the five kinds of data.
- A recorded move from Android to iPhone, and the reverse, with no manual import.

### P02. Nothing the student typed is lost

**Outcome:** joining two devices, working offline or a failure on our side never makes the
student's work disappear. One loss is accepted: when the same field of the same item is changed on
two devices before they sync, the change made last is kept and the other is replaced without
a message. When the two were made seconds apart, or the date of a device was changed in between, the other one can stay.
When a device joins an account, the account's value is kept, and the student is told and can compare.
In one rare case, written in D02, the student is not told.

**Acceptance evidence:**

- Random scripts with several devices, offline periods, crashes, repeated requests, moved clocks
  and copied phones end with every device identical and no typed text lost, except the loss
  accepted above and the deletion case below. They run in CI.
- Before anything from a device enters an account for the first time, the student sees the sign-in
  method, the address, and what the device and the account each hold, with calendar names, and can
  refuse. This is also true when the account is empty. A device with nothing on it joins an account that already
  exists without a question.
- Data set aside when a device joins an account stays 30 days. It goes earlier only when the student puts it back, removes
  the data from the device, or accepts a sheet that says it will be replaced.
- When a deletion made on one device throws away text typed on another, every device that held the item, the one where
  it was typed included, offers it back
  once, with one rare case written in D02. The offer lasts 30 days on that device, also after signing out with the data
  kept and after the account was deleted. Removing the data from a device ends the offer on it, and the student is told
  before confirming. It also ends when somebody else joins an account there without adding that data.
- Restoring the server from a backup, rehearsed for real, loses nothing that a device still holds, apart from the
  losses listed in [D02](decisions/D02-conflict-rules.md). When two devices then hold different values of one field,
  an older one can stay ([D02](decisions/D02-conflict-rules.md), loss 3). An item deleted since the backup can come back.

### P03. The account is an option, never a request

**Outcome:** a student who does not want an account is never asked, reminded or limited. A student
who looks for one finds it.

**Acceptance evidence:**

- The whole app and the whole website work with the identity service switched off, and contact it
  for the first time when the student opens the account screen.
- Only these places may mention the account: one row in Settings, the account screen, one item in
  the web calendar's menu, the line "J'ai déjà un compte TimeCalendar" on the school
  picker of the first launch and on the empty web calendar, the paused status of a signed-in student, what a student who
  has or had an account on this device reads about their own data (where it is saved, that removing a calendar removes it
  on all their devices, a text thrown away by a deletion, an item that cannot be saved, and that the account was deleted), and the
  support, privacy, store and deletion pages. An automated check enforces the list in the app and
  on the website. No banner, badge, notification, pop-up or interstitial is among them.
- The option is two taps from Home on the phone and one menu on the web. Five informal tries with
  real people during the beta confirm that somebody who wants it finds it.

### P04. Signing in is easy and lasts

**Outcome:** the student signs in with Google, Apple, or an email address and a password, stays
signed in through a school year, and always sees which account and method they used.

**Acceptance evidence:**

- The three methods work on iPhone, Android and web in French and English. Google and Apple ask for
  no name, password or form of ours.
- A phone left unused for a summer opens in September still signed in. Before opening, this is
  proven on preprod with shortened time limits. The first real September confirms it.
- A sign-in that creates a new account says so, names the method used, and offers to use another
  account, before anything is uploaded.
- Nobody can take over an account by registering someone else's address first. A test proves it.

### P05. The student stays in control

**Outcome:** signing out, using a shared computer and deleting the account do what the student
expects, and only that.

**Acceptance evidence:**

- Signing out on a phone asks whether to keep the data on the phone or remove it. Neither choice
  changes the account or another device. "Remove" leaves no event, widget content, reminder, alert
  or token on the phone.
- On the web, staying signed in is a choice, off by default. When it is off, the timetable is not
  stored in the browser, and the session ends on our side after 12 hours at most, even if the
  browser restores its tabs. The page says that Google or Apple may still be signed in.
- Signing out on the web always removes the student's data from that browser. If some edits were
  not sent, or the browser still offers a text thrown away by a deletion, the student is told before confirming.
- The account can be deleted in the app, on the web, and from a public page that works without the
  app. After deletion, the live database holds no account, no email address and nothing the student
  typed. School calendars that their devices still use stay, with no link to the account. One that was added outside
  the account keeps the name it was given there. Each phone and tablet
  keeps its own copy, a browser removes its copy, and each says that the account is gone if it comes back within 400
  days. For this the server keeps a random number and the date for that time, and the sign-in identity until one day
  after the sign-in is erased. The account does not come back when
  another device tries to send its data.
- A student can sign out all their other devices.

### P06. Sync never gets in the way

**Outcome:** the app opens, reads and edits at the same speed as without an account, whatever
happens to the network or to our servers.

**Acceptance evidence:**

- With the sync server or the identity service down, no feature is blocked, no error covers the
  screen, and edits leave when service returns.
- When sync has stopped and the student must act (session ended or app too old), Home and the
  account screen say so in plain words, with the date it stopped and what happens to their edits. A
  pause or outage on our side shows only on the account screen. Neither uses a notification or a
  pop-up.
- We can pause sync for everyone from the server within minutes, without a release and without
  touching the data on any device. Sign-out and deletion still work during the pause.
- One damaged or oversized item never stops the others from syncing.

### P07. The web calendar does what the phone does

**Outcome:** a student using only the website, with no account, can hide a class, add a personal
event and keep tasks, and finds them again on the next visit from the same browser, for as long as
that browser keeps the site's data.

**Acceptance evidence:**

- Each of the three can be created, changed, undone and removed on the website, with a keyboard, a
  screen reader, and a phone-sized window, in French and English.
- One plain list reaches every task, by date, with those whose class has disappeared at the end. It
  has no filter and no quick add.
- The page says that this data is saved in this browser only and that the browser can erase it. It
  does not suggest signing in.
- A student who already used the website keeps everything they had after the update.

### P08. A more reliable calendar for everyone

**Outcome:** students who never open an account gain from this project too.

**Acceptance evidence:**

- When the school moves or renames a class, the tasks, exam marks and hidden marks attached to it
  follow when the match is certain. Otherwise the tasks are listed under "Tâches sans cours", with
  the name and date of the class they came from. Tasks saved before this change, whose class had
  already gone, are listed without them. A hidden mark or exam mark with no certain match hides
  nothing and marks nothing.
- Opening the app again after 15 minutes or more shows an up-to-date timetable without a relaunch.
- Removing a calendar on one device, with any version of the app, never makes it disappear from a
  device that is not signed in to the same account. Inside one account it disappears everywhere,
  and the student is told first.
- A button that fetches the school's timetable is never called "Synchroniser".

### P09. Personal data handled honestly

**Outcome:** what we publish about the student's data is true, and their data is protected as the
only copy of someone's work deserves.

**Acceptance evidence:**

- The privacy policy, the Apple label, the Google Play form and the texts in the app and on the
  website match the shipped behaviour before the first student outside the team can sign in.
- We ask for an email address, and a password only when the student does not use Google or Apple.
  No name, birth date, school or photo. The privacy policy states how long deleted items, unused
  accounts and backups are kept.
- For every endpoint, an automated test shows that one account can neither read nor change
  another's data.
- Synced text never appears in a log, a trace, a queue or a push notification. A test proves it.
- A rehearsed restore, a written procedure for incidents and one for support requests exist before
  opening to everyone.

## Appetite and constraints

**Appetite.** One full project of an estimated 55 agent-sized pull requests, setup included, of which about a
third are P07 and P08 and need no account. About eight hours of the owner, for consoles, checks on
real devices and release decisions. If the build grows beyond this, cut in this order: the list of
tasks on the website beyond those without a class, the comforts of web parity (creating an event
from an empty slot, reordering by drag), the in-app offer to restore a text thrown away by a
deletion (the device still says what was discarded, and support can restore it for 30 days),
signing out all other devices. These cuts save only a few pull requests. If they are not enough,
the project comes back to this gate before anything the owner asked for is removed. Never cut:
account deletion, the question at sign-out, the check before two sets of data join, the restore
rehearsal.

**Set by the owner**

- The account is optional forever and never pushed.
- Google, Apple, and email with a password, through a realm on the existing Lyro Lab Keycloak.
- Web parity belongs to this project.
- No new paid subscription. A new service only if self-hosted on the Lyro Lab cluster.
- Real time is not needed. Conflicts follow established sync practice.
- Version 4.0.0 waits for this project. It is not urgent and can go out in a few weeks, so sync is built before it, with as
  many agents side by side as is useful.
- Standard server storage, no end-to-end encryption, deletion in one step
  ([strategy](../../local-cloud-sync-sharing-strategy.md)).

**Set by the outside world**

- Apple requires an equivalent private sign-in next to Google, and account deletion in the app.
  Google Play requires a deletion page that works without the app.
- An app version stays installed for years. What it sends to the server cannot be corrected later,
  so the parts that cannot change must be right before the first student signs in.
- No version of the new app is public yet. The format of the data on the phone can therefore still change, and the students of
  the Flutter app move their data once, straight to the final format.
- September, October and January are when students need their timetable most. Opening to everyone
  happens between February and June. If that window is missed, volunteers keep the feature and the
  general opening waits for the next quiet period. It never falls in September, October or January. 4.0.0 can be public
  before that with sign-in hidden.

## Scope

**What follows the student**

| Data | Includes |
| --- | --- |
| Calendars | The school link, the student's name for it, shown or hidden |
| Subjects | Custom name, colour, emoji, note |
| Hidden classes | One class, or every class with that name |
| Personal events | Title, times, place, description, colour |
| Tasks | Text, done or not, order, and the class or event they belong to |
| Exam marks | Marked as an exam, or the suggestion dismissed |

**What stays on each device:** theme, zoom, view, start screen, language, notification settings,
class reminders, read or unread changes, recent searches. Good values differ between a phone and a
laptop, and a synced reminder would ring twice.

**What a reader may expect and will not find**

- Changes appearing live while both screens are open. A device updates when it opens, comes back to
  the front, or edits.
- End-to-end encryption. The privacy text says plainly that our server can read the data.
- A list of signed-in devices, a trash screen, a history of versions.
- Sharing a timetable with other people.
- Several accounts, or several people, on one device.
- An alert for a changed class can still arrive when that class is hidden. This is today's
  behaviour and stays so. The screen that hides a class says so.

## Assumptions and unknowns

| # | Assumption | How it is tested | If it is false |
| --- | --- | --- | --- |
| 1 | Enough students have personal edits worth carrying | The migration reports of version 4 count personal events, tasks and hidden classes per upgrading phone. One query by the owner four weeks after launch, before the reports expire at 180 days | See kill criteria |
| 2 | Enough students use both the phone and the web | A client version header gives totals by platform. No client sends one today, and phones that stop updating before it exists will never be counted. It gives totals, not how many students use both | The web half still stands alone. The account loses its first use |
| 3 | A student who wants the option finds it without being told | Simulated sessions so far. Five short tries with real people in the beta | Change the wording or the place, never add a prompt |
| 4 | The usual second device already holds the same timetable, imported by hand | Server totals: how often a first sign-in finds data on both sides, and accounts with the same school twice | Improve the recognition of identical calendars |
| 5 | School files keep enough stable detail for tasks to follow their class | Measured on real files for the main systems ([X02](research/X02-event-identity.md)). To repeat on production calendars | Tasks still stay visible under "Tâches sans cours" |
| 6 | Keycloak can offer Apple sign-in with a public extension, unmodified | Not tried with real Apple credentials yet: the keys belong to the owner ([X04](research/X04-keycloak-spike.md), section 6). First thing proven on preprod | Open with email and password alone, since Apple's rule forbids Google without an equivalent private sign-in on iPhone |

The simulated interviews found confusing wording and wrong predictions. They say nothing about how
many students want this, and nobody should quote them as demand.

The weakest premise is 1 combined with 3: that enough students both have something to carry and
find an option nobody mentions. The owner accepts that risk by deciding to build before 4.0.0 is public, so before anything can be counted. About a third of
the work is useful without an account, and the freeze rule below limits what follows.

## Alternatives

| Alternative | What it gives | Why it is not the choice |
| --- | --- | --- |
| Do nothing | No cost, no personal data on our servers | The laptop and the change of system stay unsolved, and the web keeps its gap |
| Web parity and P08 only | About a third of the work, useful to everyone | Creates a second place to edit that never meets the first. It is the first stage of this plan and a sound place to stop |
| Move data once with a QR code | No account. Solves the new phone | A copy, not a sync. The laptop drifts from the next day |
| Pair two devices without an account | No email address | Losing both devices loses everything, and a recovery code would be lost too |
| Read the timetable on the web, edit on the phone | Half the protocol | Contradicts the owner's request for editing on the web |
| iCloud and Google Drive storage | No server of ours | Two systems that never meet, and nothing for the web |
| The transfer between iPhone and Android offered by both systems | No account | Covers only the day the phone is replaced. Worth a separate ticket outside this project |
| One sign-in method at launch | Less identity work | The owner asked for the three. Apple's rule ties Google to an Apple button |

## Risks and kill criteria

| Risk | What limits it |
| --- | --- |
| A bug deletes data on every device at once | Absence never means deletion, deleted content is kept 30 days, random tests, pause from the server, opening in steps |
| The feature costs attention that import reliability needs | No volunteer is invited while a bug blocks imports, and the count four weeks after 4.0.0 |
| 4.0.0 changes much at once: a new app, new storage and accounts | Everything about accounts is switched off by default, two weeks with the team, two with volunteers, then a staged release |
| A shared Keycloak serves other Lyro Lab apps. A change for us can hurt them | A realm of our own, one careful change at a time, the outage case of P06. |
| One person operates it | Few alerts, written procedures, no service to run beyond our API |
| A student under 15 signs up | No date of birth asked, a plain sentence in the privacy policy, the full app without an account |
| An unpromoted option is found by almost nobody | Accepted. A small number of accounts is never a reason to add prompts. The freeze rule limits what we spend on it |

**No volunteer is invited while**

- a bug that loses data or blocks imports is open, or
- account deletion does not work end to end on preprod.

**Four weeks after 4.0.0 is public,** the freeze rule below applies at once if

- the migration reports show that fewer than one upgrading phone in ten holds any personal event,
  task or hidden class (one query), or
- more than half of new reviews and support messages are
  about import or refresh, counted on at least ten of them. Below ten, the owner decides from
  failed imports on the server.

**Stop and redesign during the build if**

- a student must choose between two versions of the same item, or
- the design needs an always-on service beside our API, a paid plan, or a modified login server
  that we have to maintain, or
- a typed text is lost in a case this document does not accept, or
- account deletion cannot be shown working end to end on preprod.

**Freeze the feature** (only security and data loss fixes, existing accounts keep working) if, in
the first full October after opening to everyone, fewer than 1% of monthly active students have an
account, or fewer than three accounts in ten have been used on two devices in the last 90 days. The
server counts sets of calendars, not people, so 1% is a rough line.

**Pause sync** at the first incident that loses or exposes personal data, until it is fixed and the
students concerned are told. **Remove it** at the second. Removal is announced, new changes stop,
and downloads stay open for 60 days so that each device can get a full copy. Then the server data
is deleted.

Sign-ups are counted and never targeted, because a target would push towards prompts.

## Recommendation

`go`, built at once and opened in steps:

1. **Built in parallel, before 4.0.0:** what everybody gains (P07, P08) and the account side by side. Each part is on `main` as
   soon as it is ready, and accounts are switched off everywhere. Preprod is switched on when the code of sign-in and of the server is reviewed.
2. **Opened** to the team, then to volunteers, then to everyone with 4.0.0, between February and June.

What everybody gains is worth its cost on its own. Accounts can stay hidden, or be removed later with notice. That makes a feature
with modest proven demand a reasonable bet.

Two texts show the account outside Settings. The owner confirmed both:

- The school picker of the first launch carries a plain line "J'ai déjà un compte TimeCalendar".
  Without it, a student with a new phone has to import everything again to reach the account.
- A signed-in student who must act for sync to restart sees "Synchronisation en pause" next to the
  last update time on Home. Nobody else ever sees it.

## Approval

- Product: approved by advisor (Claude Opus 5.6 xhigh, task cloud-sync-gate-product-r1, round 1),
  2026-12-23, verdict `approve_with_edits`, all edits applied; mandate: "auto until the roadmap is
  approved"; evidence `product.md` body sha256 `97c0769bb1da`
- Product, seven amendments (P02, P03, P05, constraints): approved by advisor
  (Claude Opus 5.6 xhigh, task cloud-sync-gate-design-r1, round 1), 2026-12-23, verdicts `approve` for 3, 5 and 7,
  `approve_with_edits` for 1, 2, 4 and 6, all edits applied; mandate: "auto until the roadmap is approved";
  evidence `product.md` body sha256 `d2bf12168abd`
- Product, two amendments (the three additions ship with version 4 in their own project, the two texts outside Settings are
  confirmed): approved by human (owner), 2026-12-23;
  T3 Code thread "Local vs. Cloud Sync": "yes it can carry three small additions" and
  "yes i'm fine"; evidence `product.md` body sha256 `853a28be45f6`
- Product, amendment (4.0.0 waits for the project, conditions before volunteers, freeze rule, order of opening): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-gate-parallel-roadmap-r1, round 1),
  2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end", given with "just rework on the roadmap before"; evidence #737 at `06ecb932`,
  the edits in the commits after it
- Product, amendment (a copy set aside stays when a device joins, and only [Ne pas ajouter] replaces it): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-phone-1-advisor-R4-r1, round 1), 2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end"; evidence `main` at `20e5b615`
- Product, amendment (P02 and P03: the offers of a device that kept its data): approved by advisor
  (Claude Opus 5.6 xhigh, task cloud-sync-server-1-advisor-offers-leaving-r1, round 1), 2026-12-24, verdict
  `approve_with_edits`, required edits applied; mandate: "auto until the end"; evidence `8f9244446`
