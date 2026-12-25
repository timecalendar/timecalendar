---
kind: ticket
id: T06
epic: E01
status: planned
traces-to: [P01, P03, D01, D05]
depends-on: [T05, T10]
size: L
confidence: medium
---

# T06: "Répéter" in the form of the phone

## Outcome

A student adds "Basket, toutes les semaines, jusqu'au 18 décembre" with the controls they know from their phone. This ticket makes the feature visible.

## Scope

- The lines "Répéter" and "Fin de la répétition", the menu or dialog of each system, the date picker, the number of times with its last date
  (`form`, `repeat-menu`, `end`, [R1](../../screens.md#r1-the-form) and [R2](../../screens.md#r2-the-end)).
- The custom page, one per system, over one shared state (`custom`, [R3](../../screens.md#r3-custom)).
- An existing event that starts to repeat, a rule that changes, "Jamais".
- French, English, screen readers, large text, dark mode, tablets.
- "Jusqu'au dernier cours", the first line to drop if time runs out.
- The text of the release and `mobile/store/**/review-notes.md`.

**Two pull requests:** the new look of the form for every event, then "Répéter" behind the switch.

## Definition of done

- With the switch closed, unreachable or unknown, an event without a rule has no line "Répéter". A series can still be changed and stopped.
- "Every week" takes two taps from the filled form.
- The screens match the [pictures](../../screens.md#images), with the differences side by side in the pull request. The blind comparison runs once, in the QA of the epic.
- An event that does not repeat has one line more and no step more.
- `destructiveAction` on the card of a sheet is in the contrast test, in both themes.

## Acceptance and verification

- Days that leave out the day of the start: the page says the first date, and the event is saved on it.
- On iPhone every choice of the custom page counts at once. On Android "Appliquer" takes them, and Back returns without them ([R3](../../screens.md#r3-custom)). Leaving the form with changes asks as today.
- With the largest text, the days wrap and no value is cut.
- Maestro, on both systems: create "Basket" on a Thursday, every week, until 18 December; open the third date; change the rule for the following ones to every 2 weeks on Monday and Thursday; then
  set "Jamais".

## Product QA

QA: required. The same journey on both systems, then a creation on each, checked on the other and on the website.

## Likely work sites and reading

- `mobile/src/features/personal-events/{form,ui}/`, `mobile/src/components/chrome/`, `mobile/src/i18n/locales/`
- [D05](../../decisions/D05-native-controls.md), the [images](../../screens.md#images)

## Size and confidence drivers

Two custom pages. The mockups already solve the layout.
