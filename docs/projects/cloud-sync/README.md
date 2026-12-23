---
kind: project
id: cloud-sync
profile: full
status: shaping
decision: go
autonomy: end
---

# Cloud sync

## Intent

A student can sign in to TimeCalendar with Google, Apple or an email and password, and
from then on finds the same timetable, with every personal edit, on each of their devices.
The app keeps working in full without an account and without a network.

This project starts when version 4 is out, except for the eight tickets of [Delivery](#delivery), which the owner
asked to start on 2026-12-23, and T05, which ships in version 4. What has to happen before that launch is in [Before version 4](../v4-launch/README.md).

## State

- Product: `approved`, decision `go`
- Technical design: `approved`, with D01 to D12
- Roadmap: `approved`, 4 epics and 49 tickets
- Readiness: `not-implementable`. The plan is complete. What is missing is the setup of [roadmap.md](roadmap.md),
  which needs the owner
- In delivery, before version 4: T03, T04, T08 and T11 to T15. See [Delivery](#delivery)
- In delivery with [Before version 4](../v4-launch/README.md), because it ships in 4.0.0: T05, on the phone and the website
- Can start as soon as version 4 is out: T01, T02, T06, T07 and T49
- Not authorised by a delivery mandate: the 40 other tickets

## Delivery

| | |
| --- | --- |
| Run | `web-parity-1`, generation 1, on T3 Code, thread "Web parity: deliver the 8 tickets" |
| Mandate | `auto until the end` for T03, T04, T08, T11, T12, T13, T14 and T15 only. See the approval log |
| Phase | Delivery |
| Plan revision | `de01c2ed`, with the changes of the pull request that adds this block |
| Backend receipt | [delivery-receipt.md](delivery-receipt.md) |
| Active epic | E02. E01 stays open: its other tickets are not part of this run |
| Blockers | None |
| Last verified `main` | `6eeecfdf`, on preprod |
| Last action | T03 and the website part of T04 merged, T08 and T11 dispatched |
| Next action | Review T08 and T11, then dispatch T12 and T13 |

**Until version 4 is in the stores, nothing that ships in the phone app changes, with one exception: T05.** Releases are built from `main`, so:

- `client-core/` is created from the phone's rules and the website uses it. The phone keeps its own copy.
- One table of examples runs against both copies, so that a difference fails a test. The test that reads the phone's
  files lives in `client-core/`: a push to `main` that changes any file under `mobile/` other than Markdown, a test
  included, starts the mobile update workflow, which publishes to the preview app while automatic preview updates are on.
- Each pull request shows that no file of the phone app changed and that the native fingerprints are the same.
- The phone half of T04, T08, T13 and T14 is written in each ticket under "Remaining step: the phone". It waits for the
  owner to say that version 4 is out. Such a ticket has the status `in-progress` until then.

This safeguard comes from the thread that dispatched the work. The owner was told and may change it.

**Every merge can be promoted.** No unfinished screen is visible after any single merge.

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
- Delivery mandate for eight tickets (T03, T04, T08, T11 to T15): given by human (owner), 2026-12-23, stage `end`, on T3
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
8. Version 4 carries three small additions: the version header, secure storage and the sign-in address. The work before the
   launch has [its own project](../v4-launch/README.md).
9. The two texts outside Settings are confirmed: "J'ai déjà un compte TimeCalendar" on the first launch, and
   "Synchronisation en pause" on Home for a signed-in student.
10. The move to the latest Postgres version is a project of its own.

Working instruction, same date: research runs until 04:00 UTC on 2026-12-23 before any planning
gate starts, and the research folder keeps plenty of material documentation.

## Residual risks and caveats

**The three most likely ways this plan fails**

| Failure | What the plan does about it |
| --- | --- |
| E03 outgrows its size and stalls around T26 and T27. Eleven tickets are in a row | The two largest slices are split (T42, T43). The check before E03 counts pull requests, and the cuts apply above 18 |
| A check that no agent can run, so a ticket is closed on weak proof | School changes and switches are tested on a local environment. iPhone journeys still need the simulators of the Mac mini, or the owner |
| Outside systems stop the setup: Apple extension on the shared login server, Apple and Google consoles, version 4 not stable | Setup comes before delivery, with a proof on real credentials. E01 and E02 wait only for version 4 |

**What an implementer still has to find out**

| Ticket | Question |
| --- | --- |
| T02 | Which tool records and replays the requests of installed versions |
| T23 | Who approves the visual check of the other products' sign-in pages |
| T26 | How CI recognises a build of the channel with accounts that lacks the queue |
| T32 | How the phone comes back from the browser after the Apple confirmation |
| T33 | Whether one offline session can be ended alone. The ticket has a fallback |
| T40 | Whether one CI runner can hold two emulators and a login server |
| T44 | How to simulate restored tabs in three browsers |

**Low confidence:** T40. No documented way exists to make two devices wait for each other. It begins with a short search
that decides.

**Not verified while planning**

- Production settings, read from the repositories and never on the live system.
- Any real Apple or Google credential. Both are proven in the setup.
- Demand from real students. The interviews in `research/` are simulated.
- That the calendars students use have ids as stable as the public histories of
  [X02](research/X02-event-identity.md). One count in the setup answers it.

**Accepted**

- About 60 pull requests, more than the 45 to 50 estimated in [product.md](product.md).
- A hidden class can still send an alert.
- After a restore of the server, when two devices hold different values of one field, the first one to sync decides.
- Releases stay from `main`. Once the version with accounts has its own channel, an urgent correction of v4.0 takes
  longer, because it needs a store build.
- If Flipt is enabled for TimeCalendar, the switches of T18 must exist there first.
