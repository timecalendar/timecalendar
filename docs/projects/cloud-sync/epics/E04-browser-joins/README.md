---
kind: epic
id: E04
status: planned
traces-to: [P01, P02, P03, P04, P05, P06, P09, D02, D04, D05, D07, D08, D12]
depends-on: [E02, E03]
---

# E04: The browser joins the account

## Outcome

A student signs in on `timecalendar.app/calendar` and finds what they have on the phone, edits it, and
leaves nothing behind on a computer that is not theirs.

The owner can open accounts on phones first and add the website later.

## Demonstration

1. On a laptop, sign in with the box ticked. Everything from the phone is there. Edit without network,
   close, reopen: the edit reaches the phone.
2. On a library computer, sign in without the box. Edit a task. Close the browser, reopen it, look at the
   storage of the browser: nothing remains.

## Integrated QA

QA: required, on this epic, after all its tickets and repairs are merged.

| Journey | Covered by |
| --- | --- |
| Sign in with each method, box ticked and unticked, cancel | T44 |
| Browser with data, account with data | T46 |
| Edits in two tabs and on a phone, offline, then online | T45 |
| Shared computer: close, restore the tabs, 12 hours, a sleeping tab that wakes up under another student | T44, T45 |
| Sign out with unsent edits, deletion seen from the browser, pause, session ended | T47 |
| A deletion against an edit, seen in the browser | T47 |
| An injected script cannot reach the account | T48 |

Run on the production build in Chromium, Firefox and WebKit against preprod, with a phone on the same account.
Pause and session ended run on a local environment.

## Definition of done

- Both demonstrations work on preprod in the three browsers.
- A student without an account sees one new item in the menu and one line on the empty calendar, and nothing else.
- The website works with the login service unreachable.

## Tickets

- T44: Sign in on the web calendar, on my computer or a shared one ([T44](T44-web-sign-in.md))
- T45: The browser shows and changes what the phone has ([T45](T45-web-sync.md))
- T46: A browser with data joins an account with data ([T46](T46-web-joining.md))
- T47: Paused, ended, deleted: the website says it and keeps edits safe ([T47](T47-web-states.md))
- T48: An injected script cannot reach the account ([T48](T48-web-policy.md))
