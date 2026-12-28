---
kind: decision
id: D05
status: approved
traces-to: [P01, P03]
---

# D05: Each platform uses its own controls

## Context and evidence

The phone app already uses the controls of each system: SwiftUI menus, date pickers and grouped lists on iPhone, Material ones on Android, through
`mobile/src/components/chrome/`. The website has its own design system. Apple Calendar puts the repetition in a menu and the end on the next line.
Google Calendar on Android opens a list in a dialog, then a full screen for a custom rule.

## Choice

**Same words and same order everywhere, different controls.** The words are in [screens.md](../screens.md).

| Step | iPhone | Android | Website |
| --- | --- | --- | --- |
| Repeat | Line of the grouped list with a SwiftUI `Menu`: a check mark on the current choice, a line between the groups | Line of the form, Material `AlertDialog` with radio rows. "Personnaliser…" is a row with an arrow that opens a page | Menu under the field on a computer, page of the same sheet on a phone |
| End | Second line, visible once it repeats, same `Menu` | Same line, one dialog where the picked answer opens its field and shows the last date, closed with "Appliquer" | Three segments under the field |
| Date of the end | Date button that opens the graphical calendar in place | Button that opens the Material `DatePickerDialog` | The date field of the form, with its calendar |
| Number of times | Two buttons drawn by the app, with the size and the look of the `Stepper` of the system: one step for a tap, fast while held | `OutlinedTextField` between two `IconButton` | Number field between two buttons |
| Custom | Page pushed in the same sheet, in the same cards as the form: a SwiftUI `Menu` for the unit, the same two buttons for the number, seven rows with a check mark | Full screen page with the header of the app and "Appliquer" in it: the same number field, unit in an `ExposedDropdownMenuBox`, round `FilledIconToggleButton` for the days | Page of the same sheet, "Annuler" and the verb |
| This, following, all | Action sheet of the system, one button per answer | Dialog with radio rows, "Annuler" and the verb | Page of the same sheet, one card per answer, "Annuler" and the verb |
| Repeat symbol | SF Symbol `repeat` | Material icon | Icon of the design system |

Reasons for the choices that a reader could question:

- **Menu on iPhone, dialog on Android.** Apple Calendar and Google Calendar do this for the same choice, so a student already knows it.
- **No list of round days on iPhone.** Apple shows rows with check marks, which stay readable with large text. Google Calendar shows round days, and a button of 48 dp to the touch keeps the seven on one line, also with large text.
- **The number between two buttons on Android** is assembled by the app: Material has no stepper. It is one shared component. So is the tint behind the picked answer of a dialog.
- **"Appliquer" on Android, nothing on iPhone.** A page of the settings of iOS takes each choice at once. On Android, Back leaves a page without its changes, so what keeps them needs a button.
- **The end on one Android dialog.** The student sees the last date before closing it, where Google Calendar shows none.
- **"OK" in the Android date picker** is the button of the system. Everywhere else a button says what it does.
- **Drawn by the app on iPhone**, at the sizes of the system: the cards of the form, the colour row, the red row that deletes, the two buttons of a number.
  In a page of React Native that scrolls, the `Stepper` of SwiftUI is drawn out of its place. The SwiftUI buttons of `@expo/ui` do not repeat while held, do not say when the finger leaves, and cannot be one adjustable element for VoiceOver.
  VoiceOver reads the two buttons as one adjustable element, with the name and the number. A page that is SwiftUI from edge to edge keeps the `Stepper` of the system.

An event that does not repeat gains one line, "Répéter", with "Jamais".

**The pictures of [screens.md](../screens.md#images) are the reference** for spacing and layout. They are screenshots of our own apps, compared blind with
other calendars. Where a picture and a text differ, the text is right.

## Options considered

| Option | Why not |
| --- | --- |
| One design drawn once for both phones | Feels foreign on both, and the owner asks for native |
| One sentence to edit, "toutes les [2] [semaines] le [jeudi]" | Compact, and hard to use with a screen reader, with large text and in two languages |
| Show the custom choices directly in the form | Adds four controls to a form that most students use for one date |

## Tradeoffs and consequences

- The custom page is written twice on the phone, once per system, over one shared state.

## Approval

- D05: approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-final-r1, round 1), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `db1be3777c94` (without this section)
- D05, amendment (what replaces the `Stepper` if it leaves its row): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-last-date, round 12), 2026-12-27, verdict
  `revise`, text of the advisor applied; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `ed86732e0ed8` (without this section)
- D05, amendment (the two buttons of a number are drawn by the app on iPhone): approved by advisor (Claude Opus 5.6 xhigh, task cloud-sync-phone-1-adv-d05-r1, round 1), 2026-12-28, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence e2b4d127b
