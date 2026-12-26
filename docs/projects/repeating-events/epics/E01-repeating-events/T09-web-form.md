---
kind: ticket
id: T09
epic: E01
status: planned
traces-to: [P01, P03, D01, D04, D05]
depends-on: [T08, T10]
size: L
confidence: high
---

# T09: "Répéter" in the form of the website

## Outcome

A student adds a series on the website, once the phone version that shows it is in both stores.

## Scope

- "Répéter", the end and the custom panel (`form`, `repeat-menu`, `custom`, `end`, [R1 to R3](../../screens.md#r1-the-form)).
- The parts of [the second table](../../design-system.md#website-what-comes-with-the-feature) named T09, in the design system with a story for each state.
- The value of the website in the switch of T01: without it, the form has no line "Répéter", and an existing series can still be changed and stopped.
- "Jusqu'au dernier cours", the first line to drop if time runs out.
- The support page, whose text on repeating events shows only with the value of the website in the switch.
- French, English, keyboard, screen readers, dark mode, 390 and 1440 pixels.

**Two pull requests:** the new look of the form for every event, then "Répéter" behind the switch.

**A last small pull request, for both apps:** opening a personal event asks the account for news, with the function each app already has (`runner.check()` on the website, `checkAccount()` on the phone).
Two devices that stay open side by side then rarely change a series without having seen each other. It is merged before "Répéter" opens on the website, and 4.0.0 does not wait for it.

## Definition of done

- "Every week" takes two clicks from the filled form.
- The screens match the [pictures](../../screens.md#images), with the differences side by side in the pull request. The blind comparison runs once, in the QA of the epic.

## Acceptance and verification

- The switch closed, open, and unreachable: closed when nothing is known.
- Playwright: create every two weeks on Monday and Thursday for ten times, read the last date, reload, find it in the agenda.
- Storybook tests for the number field and the days with the keyboard.
- The end follows the start and keeps the length of the event. The length is measured when the form opens, after each change of the end, and when a field of the start is left; typing in a start never changes it. A half typed
  start moves nothing for good, and a wrong or incomplete end stays as it is.
- A cut made elsewhere while the form is open: saving writes nothing and what was typed stays. No event is added a second time.
- The words of the form (number of dates, last date, next dates) are true for each answer that is offered, checked with random forms.

## Product QA

QA: required. Creation with the keyboard only and with a screen reader, on Chrome and Safari.

## Likely work sites and reading

- `web/src/modules/calendar/components/PersonalEvents/`, `design/src/components/`, `web/src/locales/`
- `web/node_modules/@lyrolab/frontend-shared/GUIDELINES.md`

## Size and confidence drivers

The mockups settled the layout and each part.
