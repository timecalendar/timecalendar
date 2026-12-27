---
kind: decision
id: D12
status: approved
traces-to: [P03, P04, P05]
---

# D12: One row in Settings, and silence everywhere else

## Context and evidence

The owner: "we don't even want to push for log in. it should just be an option (like t3 connect on t3
code app)". The weak side of that choice is known: a new phone shows only "find your school", and a
session that ends goes unnoticed. In simulated interviews two students felt safe for three weeks with
sync stopped, because the only message was in Settings ([S01](../research/S01-interviews-opus.md),
section 4.3).

## Choice

**The places listed in [screens.md](../screens.md) may mention the account, and no other.** An automated
test holds the list for the app and the website.

- **Phone:** the last row of the "Calendriers" section in Settings, "Compte et synchronisation". Two
  taps from Home. It shows "Connecté" or "En pause" when signed in, and no value when signed out.
- **Web:** one item in the calendar's menu.
- **A fresh installation only:** one plain line on the school picker of the first launch, "J'ai déjà un compte
  TimeCalendar". It speaks to people who have one, and does not explain or promote anything.
- **Signed in, and the student must act** (session ended, app too old): "Synchronisation en pause"
  beside the last update time on Home, where that time already is.
- **Signed in, or on a phone or tablet that kept its data, about the student's own data:** the sentence when a calendar
  is deleted, the line about a text thrown away by a deletion, the words on an item that cannot be saved, and the line that says the account was deleted.

A pause or an outage on our side shows on the account screen only. Success is never announced.

**The screen before sign-in** says what an account is for and that it is optional, then shows three buttons of equal
size. What is saved, where, and how to delete it are one tap away, on a page of their own.

**"Synchroniser" is reserved for the account.** Fetching the school's timetable becomes "Actualiser".

## Options considered

| Option | Why not |
| --- | --- |
| A sign-in screen at first launch, even with "skip" | Refused by the owner |
| A suggestion after the tenth task | A nudge. Refused by the owner |
| Settings only, with no line on first launch | A student with a new phone would import everything by hand before finding the account, then face the joining question |
| No line on Home when paused | Weeks of edits believed to be saved elsewhere |
| A notification when the session ends | An interruption for something that is not urgent |
| A list of signed-in devices | Extra personal data. "Sign out my other devices" covers a lost phone |

## Tradeoffs and consequences

- Few students will find it. The product document accepts this and forbids fixing it with prompts.
- The first-launch line is the one mention every new student sees. The owner can remove it by deleting
  one row, with no effect on the rest.
- Support pages carry the explanation that the app does not.

## Approval

- D12: approved by advisor (Claude Opus 5.6 xhigh, task cloud-sync-gate-design-r1, round 1),
  2026-12-23, verdict `approve_with_edits`, all edits applied; mandate: "auto until the roadmap is approved";
  evidence `D12-where-the-account-appears.md` body sha256 `aba0c90be5b2`
- D12, amendment (what a device that kept its data still shows): approved by advisor
  (Claude Opus 5.6 xhigh, task cloud-sync-server-1-advisor-offers-leaving-r1, round 1), 2026-12-24, verdict
  `approve_with_edits`, required edits applied; mandate: "auto until the end"; evidence `8f9244446`
- D12, amendment (the screen before sign-in shows before it explains): asked by the owner, 2026-12-27, after trying the
  screens on a phone: "it's 80% text"
