---
kind: project
id: cloud-sync
profile: full
status: implementable
decision: go
autonomy: end
---

# Cloud sync

## Intent

A student can sign in to TimeCalendar with Google, Apple or an email and password, and
from then on finds the same timetable, with every personal edit, on each of their devices.
The app keeps working in full without an account and without a network.

Version 4.0.0, the first public version of the new app, waits for this project and contains it. The four tickets that prepare the
launch itself are in [Before version 4](../v4-launch/README.md).

## State

- Product: `approved`, decision `go`
- Technical design: `approved`, with D01 to D12
- Roadmap: `approved`, 4 epics and 44 tickets
- Readiness: `implementable`. The setup is not finished, and only T39 waits for it, by choice
- Delivery: in progress. T05 is merged, the website with #729 and the phone with #730. The website is built and tested (E02 and
  E04). The receipts below have the state of the other tickets
- Setup in the consoles and the platform repository: in progress in a thread of its own, which also delivers T39. Only T39 waits
  for all of it

## Delivery

Four threads on T3 Code write the code, each with its own receipt. A fifth one, with the owner, does everything that touches the
real world. [roadmap.md](roadmap.md#parallel-work) has the order, the owner of each shared file, the hand-over and the reviews.

| Thread | Tickets, in order | Agents at most | Receipt |
| --- | --- | --- | --- |
| Engine and server | T50, T51, then T19, T42, T20, T16, T17, T21, T36, then T54 | 3 | `delivery/server.md` |
| Phone | T52, T58, then T09, T10, T43, T25, T26, T27, T28, T29, T30, then T55, T56, T40 | 4 | `delivery/phone.md` |
| Website, the thread "Web parity" | T11, then T12, T13, T34, T44, T45, T48, then T14, then T57 | 3 | [delivery-receipt.md](delivery-receipt.md) |
| Login, operations, texts | T53, then T22, T02, T49, T35, T37 | 2 | `delivery/operations.md` |
| Sign-in setup, with the owner | The [setup](roadmap.md#setup-before-delivery), what the other threads hand over, then T39 | 1 | `delivery/setup.md` |

T05 was delivered with [Before version 4](../v4-launch/README.md).

**The mandate** is `auto until the end` for these tickets. It covers merges to `main` and what they start by themselves: preprod and
the preview app. It does not cover production deploys, store builds, spending, secrets, external publication, mailboxes or
production data. The building threads never do or ask any of these. The setup thread asks the owner for each one.

**Every merge leaves a working app.** The preview app and preprod receive each merge at once. No unfinished screen is visible after
any single merge. Accounts stay hidden everywhere, preprod included, until T39 turns them on there.

## Approval log

- Autonomy mandate: given by human (owner), 2026-12-23, stage `roadmap`, no delivery
  backend; T3 Code thread "Local vs. Cloud Sync": "auto until the roadmap is approved"
- Product: approved by advisor (Claude Opus 5.6 xhigh, task cloud-sync-gate-product-r1, round 1),
  2026-12-23, verdict `approve_with_edits`, all edits applied; mandate: "auto until the roadmap is
  approved"; evidence `product.md` body sha256 `97c0769bb1da`
- D01: approved by advisor (Claude Opus 5.6 xhigh, task cloud-sync-gate-design-r1, round 1),
  2026-12-23, verdict `approve_with_edits`, all edits applied; mandate: "auto until the roadmap is approved";
  evidence `D01-own-protocol.md` body sha256 `dc57fbc29f00`
- D02: approved by advisor (Claude Opus 5.6 xhigh, task cloud-sync-gate-design-r1, round 1),
  2026-12-23, verdict `approve_with_edits`, all edits applied; mandate: "auto until the roadmap is approved";
  evidence `D02-conflict-rules.md` body sha256 `b4a5074b3572`
- D03: approved by advisor (Claude Opus 5.6 xhigh, task cloud-sync-gate-design-r1, round 1),
  2026-12-23, verdict `approve_with_edits`, all edits applied; mandate: "auto until the roadmap is approved";
  evidence `D03-device-memory.md` body sha256 `a11edd2e71bd`
- D04: approved by advisor (Claude Opus 5.6 xhigh, task cloud-sync-gate-design-r1, round 1),
  2026-12-23, verdict `approve_with_edits`, all edits applied; mandate: "auto until the roadmap is approved";
  evidence `D04-joining-and-leaving.md` body sha256 `7093648a3b90`
- D05: approved by advisor (Claude Opus 5.6 xhigh, task cloud-sync-gate-design-r1, round 1),
  2026-12-23, verdict `approve_with_edits`, all edits applied; mandate: "auto until the roadmap is approved";
  evidence `D05-calendars.md` body sha256 `28856d777878`
- D06: approved by advisor (Claude Opus 5.6 xhigh, task cloud-sync-gate-design-r1, round 1),
  2026-12-23, verdict `approve_with_edits`, all edits applied; mandate: "auto until the roadmap is approved";
  evidence `D06-class-identity.md` body sha256 `96d4fd6b8653`
- D07: approved by advisor (Claude Opus 5.6 xhigh, task cloud-sync-gate-design-r1, round 1),
  2026-12-23, verdict `approve`; mandate: "auto until the roadmap is approved";
  evidence `D07-identity.md` body sha256 `c62dd68c63ca`
- D08: approved by advisor (Claude Opus 5.6 xhigh, task cloud-sync-gate-design-r1, round 1),
  2026-12-23, verdict `approve_with_edits`, all edits applied; mandate: "auto until the roadmap is approved";
  evidence `D08-web-session-and-storage.md` body sha256 `5c631243d508`
- D09: approved by advisor (Claude Opus 5.6 xhigh, task cloud-sync-gate-design-r1, round 1),
  2026-12-23, verdict `approve`; mandate: "auto until the roadmap is approved";
  evidence `D09-shared-rules-and-web-parity.md` body sha256 `3c93ec391146`
- D10: approved by advisor (Claude Opus 5.6 xhigh, task cloud-sync-gate-design-r1, round 1),
  2026-12-23, verdict `approve_with_edits`, all edits applied; mandate: "auto until the roadmap is approved";
  evidence `D10-privacy-deletion-retention.md` body sha256 `acf2982c15a9`
- D10, the sentence about age stands in the privacy policy and not on the sign-up page: asked by the owner, 2026-12-24,
  after trying the sign-in pages on a phone; passed on by the thread "Sign-in setup", pages changed in #776
- D11: approved by advisor (Claude Opus 5.6 xhigh, task cloud-sync-gate-design-r1, round 1),
  2026-12-23, verdict `approve_with_edits`, all edits applied; mandate: "auto until the roadmap is approved";
  evidence `D11-restore-pause-versions.md` body sha256 `8446fad9bd96`
- D12: approved by advisor (Claude Opus 5.6 xhigh, task cloud-sync-gate-design-r1, round 1),
  2026-12-23, verdict `approve_with_edits`, all edits applied; mandate: "auto until the roadmap is approved";
  evidence `D12-where-the-account-appears.md` body sha256 `aba0c90be5b2`
- Design, with `screens.md` and `edge-cases.md`: approved by advisor (Claude Opus 5.6 xhigh, task cloud-sync-gate-design-r1, round 1),
  2026-12-23, verdict `approve_with_edits`, all edits applied; mandate: "auto until the roadmap is approved";
  evidence body sha256 of the three files `13509bcf3cca`
- Product, seven amendments (P02, P03, P05, constraints): approved by advisor
  (Claude Opus 5.6 xhigh, task cloud-sync-gate-design-r1, round 1), 2026-12-23, verdicts `approve` for 3, 5 and 7,
  `approve_with_edits` for 1, 2, 4 and 6, all edits applied; mandate: "auto until the roadmap is approved";
  evidence `product.md` body sha256 `d2bf12168abd`
- D11, amendment (sign-in switch has one value for the phones and one for the website): approved by advisor
  (Claude Opus 5.6 xhigh, task cloud-sync-gate-roadmap-r1, round 1), 2026-12-23, verdict `approve_with_edits`, edit applied;
  mandate: "auto until the roadmap is approved"; evidence `D11-restore-pause-versions.md` body sha256 `c398a239cb93`
- Design, amendment of `edge-cases.md` (cases 26 and 28): approved by advisor
  (Claude Opus 5.6 xhigh, task cloud-sync-gate-roadmap-r1, round 1), 2026-12-23, verdict `approve_with_edits`, edits applied;
  mandate: "auto until the roadmap is approved"; evidence body sha256 of the three files `520f2b5c967f`
- Roadmap, with 4 epics and 52 tickets: approved by advisor (Claude Opus 5.6 xhigh, task cloud-sync-gate-roadmap-r1, round 1),
  2026-12-23, verdict `approve_with_edits`, all required edits applied, and the optional edits of T11, T16, T19, T20 and T48;
  mandate: "auto until the roadmap is approved"; evidence `roadmap.md` body sha256 `928bf70130de`,
  files of `epics/` in order of path sha256 `9f41d6f567d8`
- D11, amendment (v4.0 carries the version header, secure storage and the sign-in address): approved by human (owner), 2026-12-23;
  T3 Code thread "Local vs. Cloud Sync":
  "yes it can carry three small additions"; evidence `D11-restore-pause-versions.md` body sha256 `cb762a949137`
- Product, two amendments (the three additions ship with version 4 in their own project, the two texts outside Settings are
  confirmed): approved by human (owner), 2026-12-23;
  T3 Code thread "Local vs. Cloud Sync": "yes it can carry three small additions" and
  "yes i'm fine"; evidence `product.md` body sha256 `853a28be45f6`
- Roadmap, with 4 epics and 48 tickets that start after version 4: approved by human (owner), 2026-12-23;
  T3 Code thread "Local vs. Cloud Sync": "approve"; evidence `roadmap.md` body sha256
  `2313dddcfa08`, files of `epics/` in order of path sha256 `6109d8889d90`
- D05, product, design and roadmap, amendment (T49, removing a calendar leaves it on the other devices, comes after version 4
  and before accounts): approved by human (owner), 2026-12-23; T3 Code thread "Local vs. Cloud Sync": "Can I move this ticket to the cloud sync project?" "yes."
- Delivery mandate for eight tickets (T03, T04, T08, T11 to T13, and the two about tasks that T14 holds): given by human (owner), 2026-12-23, stage `end`, on T3
  Code; thread "Local vs. Cloud Sync". First, about the four tickets of [Before version 4](../v4-launch/README.md): "ok you
  remember the 4 tickets? can you dispatch them in a new orchestrator thread opus 5.6 high that will dispatch itself sub
  agents to dispatch the tickets? auto until the end". Then, the same day: "also what tickets are about web parity? can we
  dispatch them now also?". The dispatching thread reads "also" as the same mode, `auto until the end`, for the web parity
  tickets and the three they depend on. It covers merges to `main` and what they start by themselves. It does not cover
  production deploys, store builds, spending, secrets, external publication, mailboxes or production data
- T03, merging #727 with the older limit of combined notifications: `approve_with_edits` by advisor (Claude Opus 5.6 xhigh,
  task web-parity-1-advisor-T03-merge-r1, round 1), 2026-12-23; mandate: "auto until the end"; evidence head `e9d0d8fb`.
  Edits: repeat the product QA on that head, state the limit in the pull request and the ticket, and propose a separate
  ticket for notifications to the owner without starting it

- T11, edits on titles longer than 300 characters keep today's key: `approve_with_edits` by advisor (Claude Opus 5.6 xhigh,
  task web-parity-1-advisor-T11-long-titles-r1, round 1), 2026-12-24; mandate: "auto until the end"; evidence head
  `d750e72b` of #735. Edits: one function for each key, the conversion of subjects written in T45, the rules for old marks
  written in T12
- Direction for the roadmap: given by human (owner), 2026-12-24; T3 Code thread "Local vs. Cloud Sync". "actually we do want
  to develop the sync system before 4.0.0 [...] to what extent can we dev it and parallelize tasks?". Then, on the first answer:
  "can we build a strategy or rework the roadmap so we have less tickets, more tickets in parallel, and more "reconciliation
  tickets" because we code in parallel?", "for reviews i guess we can do 1 code review every few tickets", and about 4.0.0 "no
  worries! it can be released in a few weeks"
- Login address, sender and Cloudflare R2: approved by human (owner), 2026-12-24, same thread: "yes i approve" and "ok"
- Delivery mandate for the whole project: given by human (owner), 2026-12-24, stage `end`, on T3 Code, same thread. The proposal
  was to start the delivery threads "in auto until the end mode, and still ask you before any production deploy". The answer:
  "just rework on the roadmap before", with the computer left on for the night. This thread reads it as: the roadmap
  first, then the start. The owner can stop it with one word
- Roadmap, amendment (four threads write code only, the setup thread alone touches production, secrets and the shared login
  server, and delivers T39): approved by human (owner), 2026-12-24; T3 Code thread "Local vs. Cloud Sync": "can we do that all
  in the sign in setup? so agents write code only"
- Roadmap, with 4 epics and 44 tickets built in parallel before 4.0.0: approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-gate-parallel-roadmap-r1, round 1),
  2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end", given with "just rework on the roadmap before"; evidence #737 at `06ecb932`,
  the edits in the commits after it
- Product, amendment (4.0.0 waits for the project, conditions before volunteers, freeze rule, order of opening): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-gate-parallel-roadmap-r1, round 1),
  2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end", given with "just rework on the roadmap before"; evidence #737 at `06ecb932`,
  the edits in the commits after it
- Design, amendment (built and opened before 4.0.0, dates of an account, table of minimum versions): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-gate-parallel-roadmap-r1, round 1),
  2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end", given with "just rework on the roadmap before"; evidence #737 at `06ecb932`,
  the edits in the commits after it
- D03, amendment (no public build while one write path avoids the queue): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-gate-parallel-roadmap-r1, round 1),
  2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end", given with "just rework on the roadmap before"; evidence #737 at `06ecb932`,
  the edits in the commits after it
- D05, amendment (one fact: the present removal is in production): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-gate-parallel-roadmap-r1, round 1),
  2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end", given with "just rework on the roadmap before"; evidence #737 at `06ecb932`,
  the edits in the commits after it
- D09, amendment (three parts of web parity instead of a fixed order): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-gate-parallel-roadmap-r1, round 1),
  2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end", given with "just rework on the roadmap before"; evidence #737 at `06ecb932`,
  the edits in the commits after it
- D11, amendment (no separate update channel, 4.0.0 contains the queue, minimum versions in a table): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-gate-parallel-roadmap-r1, round 1),
  2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end", given with "just rework on the roadmap before"; evidence #737 at `06ecb932`,
  the edits in the commits after it
- How the edit about sign-in on preprod is applied: the sign-in code of the phone, the website and the pages has one review
  together (R7), and T39 turns preprod on after it. Decided by the planning thread, 2026-12-24, inside the advisor's edit
- D07, design and roadmap, amendment (what reading the Apple token needs, and the check of the second token): approved by advisor
  (Claude Opus 5.6 xhigh, task cloud-sync-ops-1-advisor-D07-audience-r1, round 1), 2026-12-24, verdict `approve_with_edits`,
  all edits applied; mandate: "auto until the end"; evidence local commit `6598d4b5` and #743 at `dd0f24df`
- D04, D08, `screens.md` and `design.md`, amendment (one account at a time in a browser): approved by advisor (Claude Opus 5.6
  xhigh, task web-parity-1-advisor-one-account-r1, round 1), 2026-12-24, verdict `approve_with_edits`, all required edits
  applied; mandate: "auto until the end"; evidence: review R6, round 2, in the [receipt](delivery-receipt.md)
- `screens.md`, amendment (sentences of the website that were missing): written by advisor (Claude Opus 5.6 xhigh, one round),
  2026-12-24, applied word for word; mandate: "auto until the end"; evidence #784
- Sessions of the website in a small Valkey of their own, one for each environment, instead of the shared one: decided by
  advisor (Claude Opus 5.6 xhigh, one round), 2026-12-24; mandate: "auto until the end". The website must not hold the password
  of the production queues
- T10, speed target, lost exam marks, a class changed twice: approved with edits by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-phone-1-advisor-T10-r1, round 1), 2026-12-24; mandate: "auto until the end"; evidence `0cb45fe88`
- D05, `design.md` and `product.md`, amendment (the name typed at an import): `approve_with_edits` by advisor (Claude Opus 5.6
  xhigh, task cloud-sync-phone-1-advisor-R4-r1, round 1), 2026-12-24; mandate: "auto until the end"; evidence `20e5b6155`
- D04 and D08, amendment (a page shows one calendar in its whole life, and a second cookie names the student): approved by
  advisor (Claude Opus 5.6 xhigh, task web-parity-1-advisor-after-round-3-attempt-2, round 1), 2026-12-24, verdict
  `approve_with_edits`, required edits applied; mandate: "auto until the end"; evidence: review R6, round 3, in the
  [receipt](delivery-receipt.md)
- T57, amendment (the browser waits for the time the engine gives after a failure, and sends right after joining): two lines
  added by advisor (Claude Opus 5.6 xhigh), 2026-12-25; mandate: "auto until the end"; evidence #824 and #858
- `screens.md`, D04 and D08, amendment (what the account screens of the website say and offer, after the integrated test): approved by
  advisor (Claude Opus 5.6 xhigh, one round), 2026-12-25, verdict `approve_with_edits`, the edits for "before opening" applied;
  mandate: "auto until the end"; evidence #908 and #932, and the integrated test in the [receipt](delivery-receipt.md)
- `screens.md`, amendment (twelve account texts say what the code does): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-phone-1-adv-texts-r1, round 1), 2026-12-28, verdict `approve_with_edits`, all edits applied; mandate:
  "auto until the end"; evidence `main` at `6d530be68`

## Owner constraints

Answered by the owner on 2026-12-23, in the same thread:

1. The account is optional forever, and the app never pushes anyone to sign in. Signing in is
   an option a student finds, presented the way T3 Code presents T3 Connect.
2. Sharing a timetable with other people is out of scope.
3. Web gains hidden events, personal events and checklists in this project.
4. A new service is acceptable only if it is self-hosted on the Lyro Lab cluster, with no new
   paid subscription.
5. Interviews with real students do not block the work. Simulated user interviews inform it.
6. Signing out on a phone asks whether to keep the data on that phone or remove it.
7. Real-time updates are not needed. Conflict handling is delegated, with a preference for
   established sync practice over invention.
8. The version header, secure storage and the sign-in address are small additions of their own, in
   [Before version 4](../v4-launch/README.md).
9. The two texts outside Settings are confirmed: "J'ai déjà un compte TimeCalendar" on the first launch, and
   "Synchronisation en pause" on Home for a signed-in student.
10. The move to the latest Postgres version is a project of its own.

Answered on 2026-12-24, in the same thread:

11. Sync is built before 4.0.0, which is not urgent and can be released in a few weeks.
12. Fewer tickets, more of them at the same time, and tickets whose work is to join what was built in parallel.
13. One code review for a few tickets is enough.
14. The login address, the sender and Cloudflare R2 are confirmed.
15. The building threads write code only. Production and secrets are handled in one place, the setup thread.

Working instruction, same date: research runs until 04:00 UTC on 2026-12-23 before any planning
gate starts, and the research folder keeps plenty of material documentation.

## Residual risks and caveats

**The three most likely ways this plan fails**

| Failure | What the plan does about it |
| --- | --- |
| Parts built side by side do not fit when they meet, and T54 or T55 grows | One contract with example messages that both sides run, stand-ins for the rest, one owner for each shared file, and five tickets whose only work is to join. T55 may start with the kinds of data that are ready |
| A check that no agent can run, so a ticket is closed on weak proof | School changes and switches are tested on a local environment. iPhone journeys still need the simulators of the Mac mini, or the owner |
| Outside systems stop the setup: Apple extension on the shared login server, Apple and Google consoles | Everything is built against a local login server. Only T39 waits, and email with a password alone is an acceptable opening |

**What an implementer still has to find out**

| Ticket | Question |
| --- | --- |
| T02 | Which tool records and replays the requests of installed versions |
| T26 | How the release and update workflows read the list of write paths that avoid the queue |
| T29 | How the phone comes back from the browser after the Apple confirmation |
| T17 | Whether one offline session can be ended alone. The ticket has a fallback |
| T39 | Who approves the visual check of the other products' sign-in pages |
| T40 | Whether one CI runner can hold two emulators and a login server |
| T45 | How to simulate restored tabs in three browsers |

**Low confidence:** T40. No documented way exists to make two devices wait for each other. It begins with a short search
that decides.

**Not verified while planning**

- Production settings, read from the repositories and never on the live system.
- Any real Apple or Google credential. Both are proven in the setup.
- Demand from real students. The interviews in `research/` are simulated.
- The share of students who have something to sync. It can only be read four weeks after 4.0.0 is public, so the project is built
  before it is known.

**Accepted**

- About 55 pull requests, setup included.
- One review for a group of tickets, after they are merged to `main`. Preprod and the preview app can hold a fault for a few hours,
  on the phones of testers included. What cannot be undone is read before its merge, and production receives nothing unread.
- Tickets are larger than one screen or one route. Fewer, larger tickets make the longest chain five instead of eleven.
- A hidden class can still send an alert.
- After a restore of the server, when two devices hold different values of one field, an older one can stay
  ([D02](decisions/D02-conflict-rules.md), loss 3).
- Releases stay from `main`. 4.0.0 changes much at once for a student of the Flutter app. The stages of the opening and the staged
  release limit it.
- If Flipt is enabled for TimeCalendar, the switches of T16 must exist there first.
