---
kind: ticket
id: T28
epic: E03
status: planned
traces-to: [P01, P02, P04, P05, D04, D05]
depends-on: [T50, T52]
size: L
confidence: medium
---

# T28: [timecalendar] Joining a full account adds, and never replaces without saying

## Outcome

A phone with data that signs in to an account with data asks one question with names and counts. The student adds, does not add, or cancels, and can compare what differed. The two simple cases, an empty phone and an account that does not exist yet, have their own short sheet.

## Scope

- The sheet with its variants, which names the account and the method, the list of differences, all from [screens.md](../../screens.md).
- One transaction for the result, with the copy of the phone's data set aside. The copy is erased at the first start after 30 days, also on a restored phone.
- The same school calendar becomes one, and the rows of the phone move to it.
- Only calendar tokens leave the phone before the answer.
- The old Flutter import must have finished first.

**Depends on:** the types of T50 and the tables of T52. The decisions come from the comparison of T42, replaced by prepared results until T56.

## Definition of done

- [Annuler] changes nothing on the phone, whenever it is pressed.
- Every variant of the sheet opens in a story, in both languages, both themes, with a screen reader and large text.

## Acceptance and verification

- The transaction on real SQLite: kill at each step, no space left for the copy, applied twice.

## Product QA

QA: deferred-to-epic E03. The sheet appears for nobody before T56, which runs it on two phones.

## Likely work sites and reading

- `mobile/src/features/account/`, `calendar-sources/data/user-calendars/`
- [D04](../../decisions/D04-joining-and-leaving.md), [A04](../../research/A04-attack-independent.md) attack 1

## Size and confidence drivers

Few screens, many cases. The rules are written.
