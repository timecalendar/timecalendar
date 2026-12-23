---
kind: ticket
id: T44
epic: E04
status: planned
traces-to: [P03, P04, P05, D07, D08, D12]
depends-on: [T34, T11, T18]
size: L
confidence: medium
---

# T44: [timecalendar] Sign in on the web calendar, on my computer or a shared one

## Outcome

From the menu of the calendar, a student signs in. "Rester connecté sur cet ordinateur" is unticked. Without it, nothing is stored and the session ends after 12 hours at most.

## Scope

- Menu item, line on the empty calendar, page before sign-in, account state in the menu. Texts from [screens.md](../../screens.md).
- Session of 30 days without use when ticked, 12 hours enforced by our server when not. `offline_access` in both cases.
- Ticked: a database of its own for the account. Unticked: memory only, and what the browser held stays hidden until sign-out.
- Sign-out clears the rows, then removes the account's database, with what this browser had given to the account, the block of the old version included, and says that Google or Apple may still be signed in. The other tabs are told: they empty their memory, let go of the database and show the signed-out page.
- A test proves that a tab holding the database open cannot keep the rows.
- A test holds the list of places allowed to mention the account on the website.
- The entry appears only when the website's value of the sign-in switch is on. It stays off in production until the last stage of the roadmap.
- Shows "nothing yet" until T45: no data moves in this ticket.

**Depends on:** it extends the session of T34, uses the store of T11 and the offer of T18.

## Definition of done

- Unticked, the storage of the browser is the same before sign-in and after sign-out.

## Acceptance and verification

- Playwright in three browsers: both choices, tabs restored, 12 hours passed, sign-out in another tab, a tab woken after the end of the session.

## Product QA

QA: required, because it changes the public calendar page. On preprod, both choices.

## Likely work sites and reading

- `web/src/modules/calendar/components/CalendarSidebar/`, `WelcomeEmptyState/`
- [X03](../../research/X03-web-store-and-parity.md) part 2, [D08](../../decisions/D08-web-session-and-storage.md)

## Size and confidence drivers

Two ways of storing behind one interface. The session exists.
