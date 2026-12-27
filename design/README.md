# @timecalendar/design

The TimeCalendar web design system, consumed by `web/` as TypeScript source
(`workspace:*`, no build step):

| Import                            | What it holds                                                             |
| --------------------------------- | ------------------------------------------------------------------------- |
| `@timecalendar/design`            | Everything below                                                          |
| `@timecalendar/design/components` | Presentational components (`AppButton`, `PageHeader`, `ResponsiveSheet`…) |
| `@timecalendar/design/theme`      | The MUI theme (`--tc-*` CSS variables) and its augmentation               |
| `@timecalendar/design/tokens`     | Design tokens, light and dark                                             |
| `@timecalendar/design/color`      | Contrast helpers and the OKLCH event appearance shared with mobile        |
| `@timecalendar/design/locales`    | The `design` translation namespace (French reference, English)            |
| `@timecalendar/design/fonts.css`  | The bundled Plus Jakarta Sans and DM Mono font faces                      |

React, React DOM, MUI, Emotion, react-i18next and sonner are peer dependencies:
the app provides them, and its Vite config dedupes them so both sides share one
copy. The components read the `design` namespace through `useTranslation`, so
the app registers `designLocales` with its i18next instance.

The stories live next to the components and render in the app's Storybook
(`pnpm --filter @timecalendar/web run storybook`).

## Separating data

No mid dot and no em dash in a visible text, and no other separator in their
place: two lines, two columns, a gap between two elements, or a real sentence.
`ci/check-visible-text.mjs` fails on either character.

## Which part, and when

The theme gives each part its look: a screen picks the part and passes no color
of its own. `theme.contrast.test.ts` measures every pair of colors below, 4.5:1
for text and 3:1 for shapes. Stories: `Components/*` and
`Foundations/MUI components`, each state in both themes.

### Buttons

| Part                                  | When                                                       | Otherwise                         |
| ------------------------------------- | ---------------------------------------------------------- | --------------------------------- |
| `contained`                           | The one main action of a screen, a dialog or a sheet       | `outlined` or `soft` for the next |
| `contained`, `color="error"`          | The answer that deletes, in the question that asks         | Never to open that question       |
| `outlined` or `text`, `color="error"` | Opens the question, or deletes next to a safer main action | `contained` once it is the answer |

- A button that deletes or removes data carries a bin (`DeleteOutlineRounded`
  as `startIcon`), because the brand red and the red of danger are close: the
  bin and the verb of the label say it without the color. So do signing out
  (`Retirer quand même`) and reloading (`Recharger`) when edits would be lost.
  Leaving without saving and starting again delete nothing that was kept: no bin.
- In a list where each row can be deleted, the bin is an `IconButton` with
  `color="error"`: quiet at rest, red under the pointer and with the keyboard
  focus. A list never becomes a column of red icons.
- The label says the action (`Supprimer le compte`), in the typeface of the app,
  and may take two lines. The button then grows, with 4 px above and under.
- A disabled button keeps its shape on a faint tint of its own ground, with its
  label in `fg.disabled` (4.5:1) and a paler icon. No opacity on the whole button:
  its label would fade with it. When a student could wonder why, the screen says
  it next to the button.
- A button at work (`loading`) keeps its colors, its label and its width. The
  wheel comes before the label, in the place of the icon if there is one.

### Menus

- `Menu` for a short list of actions or one setting, opened by a button. For a
  question or a form, use `ResponsiveSheet` or a dialog.
- A menu lies on `bg.menu`, lighter than a dialog in the dark theme, with a
  hairline around it. The row under the pointer takes `bg.quiet`, and the picked
  row `accent.subtle` with a check mark in `accent.fg`. Never only a color.
- A disabled row says why in its second line when it can (`Actualisation…`). Its
  texts are in `fg.subtle` and only its icon fades. The same goes for a row of a
  list, a chip and a header that opens.

### Fields

- `TextField` for every entry. The label stays in view, and the help or the
  error goes in `helperText`.
- `TitleField` for the title of the thing that a form makes: typed at the size at
  which it is read, with the color of the event beside it. One per form, at its top.
  Its label is what an empty field shows, and a screen reader always has it.
- The line of the focused field is in ink (`fg.default`). Red means an error, and
  only that: the line of a focused error field stays red and gets thicker.
- Safari does not tell MUI that a date or time field has the focus. The theme
  looks at the input itself, so no screen has to.
- In the high contrast mode of the system every line has one color: the focused
  field has a line of 2 px, the others 1 px.
- Dates and times keep the field of the browser (`type="date"`, `type="time"`)
  with the icon of the theme. That icon is a background and never a mask, which
  would cut the ring that the browser draws around it for the keyboard.
- `DateField` for a date: the field of the browser, with the day of the week written
  over its digits (`jeu. 15 oct. 2026`). The digits come back to be typed, in a field
  too narrow for the words, and in the high contrast mode.
- `NumberStepper` for a small whole number: typed, or changed one by one with the
  buttons on its sides. The word after the number says what is counted. A greater
  number than the last one becomes the last one.
- The search panel is no form field: a single line under it, focused or not.

### Sheets and questions

- `ResponsiveSheet` for every question and every form over the calendar: a dialog
  on a large screen, a sheet from the bottom on a phone. The focus goes in, stays
  in, and returns to what opened it. Escape closes it.
- `subtitle` holds the facts under the title (the date of a class). `quietTitle` is
  for a sheet whose content already starts with its own large name.
- The sheet itself scrolls, and nothing else in it. Its title and its answers stay
  in view (`position: sticky`), but scroll with the content when they would leave
  it less than a field, for example with large text on a turned phone. What a screen
  keeps at the foot of the content stands at `bottom: var(--sheet-foot)`, over the
  answers.
- The sheet does not follow the keyboard of a phone. It covers the lower part of the
  sheet, the browser moves the page to the field, and a swipe shows the rest. No
  browser says when it has finished that move, so a sheet that corrects its place
  jumps. While the keyboard is open, only the answers stop staying in view: Safari
  skips a field that they cover.
- A sheet leaves room for a message as long as the message is there, so its close
  button stays free. On a very small screen the form keeps the room.
- Turning the phone keeps the content of an open sheet, with what is typed in it.
- `SheetAnswers` holds the answers, in the `actions` of the sheet: the way out
  first, as `text`, then the answer. The answer is a verb that says what happens
  (`Masquer`, `Supprimer le compte`), never `OK`. Two answers that do not fit on a
  line stand one above the other, with the main one on top.

### One choice among several

| Part               | When                                                          | Otherwise                                  |
| ------------------ | ------------------------------------------------------------- | ------------------------------------------ |
| `SegmentedControl` | Two to four short words, and the effect shows at once         | `ChoiceRows` when a label needs a sentence |
| `ChoiceRows`       | The question of a sheet: one line per answer, then a verb     | `Menu` for a setting that a button opens   |
| `ColorSwatches`    | The color of a calendar, a subject or an event, and only that | No screen draws discs of its own           |

Several days of the week have `WeekdayPicker`: one button per day, Monday first, and
at least one stays picked.

- What is picked is in ink: a line, a ring or a raised ground, with a dot or a
  check mark. The accent stays for the main button, so a choice never competes
  with the answer.
- Each part is one stop of the Tab key, and the arrows move inside it. In
  `ChoiceRows` and `ColorSwatches`, a screen reader hears one choice among several
  and the arrows pick. In `SegmentedControl` and `WeekdayPicker` they move, and Space
  or Enter picks.
- Every color has a name (`label`), which is what a screen reader says. The check
  mark is white, or in ink on a color too light for white (under 3:1).
- `ColorSwatches` puts a color that is not in its choices first, and keeps it as
  long as the sheet is open: the caller has nothing to add.
- `SegmentedControl` has two shapes: `bar` in a toolbar, `field` over the whole
  width of a form.
- The line around a row is `border.control`: quiet in the light theme, where the
  circle of the row says that it can be picked, and 3:1 in the dark theme.

### Rows of facts

- `DetailRow` for a fact with its icon (when, where, who). The icons stand in one
  column, and the texts start on one line. The icon is hidden from a screen
  reader: the text must say the fact alone.
- A form uses the same row for each of its groups, with `alignTo="field"`. With
  `hasGuide` a line goes from the icon to the end of a group of several fields, when
  the first one makes the others appear. With a large text on a small phone, the
  icons go and the fields take their place: a date and its button are whole at
  320 px and 200 %.
- Only what a student looks for first is bold: the date and the time.
- A list without content shows one button with the verb (`Ajouter une tâche`), and
  no empty field. Its heading stays for screen readers.

### The two accents

| Token            | For                                                                      |
| ---------------- | ------------------------------------------------------------------------ |
| `accent.default` | A shape: the ground of the main button, a checked box, the ring of today |
| `accent.fg`      | Text and icons: the picked tab, a link, a check mark                     |

In the dark theme `accent.default` is too dark for small text. A tab, a row or an
icon that is picked always takes `accent.fg`.

### No opacity on a text

An opacity takes away contrast that nobody measures: the accessibility check of
Storybook skips what is disabled and a placeholder. So a text that steps back has
a color (`fg.muted`, `fg.subtle`, `fg.disabled`), and only an icon may fade. The
theme sees to it for the parts of MUI: `disabledOpacity` is 1, and a placeholder is
in `fg.subtle`. The few texts of the pages that still have one, at 0.85 and more on
a plain ground, were measured above 4.5:1. A story checks a disabled part with `paintedContrast`
(`@timecalendar/design/testing`).

A text on `accent.default` is plain `fg.onAccent`. An opacity would take away the
little contrast that it has to spare.

## Scripts

| Script                    | What it does                                   |
| ------------------------- | ---------------------------------------------- |
| `format` / `format:check` | Oxfmt                                          |
| `lint` / `lint:check`     | Oxlint (type-aware)                            |
| `typecheck`               | TypeScript 7 `--noEmit`                        |
| `test` / `test:watch`     | Vitest (jsdom): contrast, theme and components |
