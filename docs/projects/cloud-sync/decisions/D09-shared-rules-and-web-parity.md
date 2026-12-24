---
kind: decision
id: D09
status: approved
traces-to: [P01, P07, P08]
---

# D09: One package holds the rules, and the web gains the phone's three features before accounts

## Context and evidence

Phone and web decide separately which classes are exams, how a subject name is compared, and how long
a text may be. The copies already differ: the web misses "jury", "khôlle", "devoir" and "concours", and
a calendar name is limited to 100 characters in one place and 120 in another
([X03](../research/X03-web-store-and-parity.md), section 3.2). With sync, two answers for one record
would look like lost data. The sister app already shares such a package between Expo and web.

The web cannot hide a class, add a personal event or keep a task. The owner wants all three.

## Choice

**A workspace package, `client-core/`** (`@timecalendar/client-core`), in TypeScript source. It has no
React, no storage library, no network. A test keeps it that way. It holds:

- subject keys and text cleaning, exam detection, hidden rules, limits;
- the function that finds a class again ([D06](D06-class-identity.md));
- personal event and task rules;
- the sync client: what to send, how to apply an answer, how to join. Each app gives it a small storage
  adapter. The simulator uses a third one, in memory.

The server does not import it. The server remains the authority on limits, and a test compares both.
Every workflow that builds the web or the phone watches this folder, **including the over-the-air
update workflow**.

**Web parity means:** what a student writes or marks on one client can be seen, changed and undone on
the other. After the shared rules and the new store ([D08](D08-web-session-and-storage.md)), three parts, each useful alone
and without an account: hiding classes, personal events, and tasks on classes and events with one plain list of
them, by date, ending with those without a class.

The page says that the data is saved in this browser only and that the browser can erase it. It does
not suggest signing in.

**Not on the web:** widgets, class reminders, the history of changes, filters and quick add in the
task list.

## Options considered

| Option | Why not |
| --- | --- |
| Keep two copies of the rules | They already disagree |
| Put the rules on the server | The app must work offline and without an account |
| Publish the package | No other project uses it |
| Parity after sync | Synced items would exist on the web with no way to see or change them |
| The phone's complete task screen on the web | A quarter of all parity work ([X03](../research/X03-web-store-and-parity.md), section 4.2) for a comfort nobody asked for |
| No task list on the web | A task whose class disappeared could not be reached |

## Tradeoffs and consequences

- A student who adds the same exam on both devices before accounts exist will see it twice after
  joining, unless title, times, place and description are equal.
- A change in the package affects both apps. It gets its own tests and runs both suites.
- No regular expressions with Unicode classes and no schema library in the package, because of the
  phone's engine and dependencies.

## Approval

- D09: approved by advisor (Claude Opus 5.6 xhigh, task cloud-sync-gate-design-r1, round 1),
  2026-12-23, verdict `approve`; mandate: "auto until the roadmap is approved";
  evidence `D09-shared-rules-and-web-parity.md` body sha256 `3c93ec391146`
- D09, amendment (three parts of web parity instead of a fixed order): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-gate-parallel-roadmap-r1, round 1),
  2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end", given with "just rework on the roadmap before"; evidence #737 at `06ecb932`,
  the edits in the commits after it
