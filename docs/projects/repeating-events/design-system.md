# Repeating events: changes to the design systems

What the screens of [screens.md](screens.md) need from the shared parts of the website and of the phone app, and which other screens move with it. A pattern lives in the design system, with a story or a test for each state. None stays in the folder of the feature.

## Website: what the whole site gets ([T11](epics/E01-repeating-events/T11-web-design-system.md))

These changes correct faults that the new screens make visible. They reach every student, series or not.

| Part | Change | Other screens that move |
| --- | --- | --- |
| Main button, dark theme | White text on a deeper red. `fg.onAccent` is white, `accent.default`, `hover`, `active` are `#DB2F53`, `#C81E42`, `#AE1838` | Every main button, the circle of today, the picked day, the sign-in pages |
| Buttons that delete | The red of danger, as a filled button, an outlined one and as a text button, always with the bin when something is deleted. `feedback.danger.solid` is `#D92D20` in both themes | Remove a calendar, leave a form without saving, delete the account, delete an event, reset subjects, the sign-in pages in an error |
| Menus | Their own ground (`bg.menu`, `#FFFFFF` and `#29292E`), a line around them, inset and rounded rows, a picked row with a tint and a check mark | Menu of the toolbar, of a calendar, of an event |
| Search panel | The soft line of the other panels under the field, and their cross on a phone | Search |
| Fields | A dark line of 1.5 px on focus. The red stays for errors, with a line of 2 px when the field in error has the focus. Our own icons on the date and time fields | Every form, the sign-in pages |
| Button labels | A label on two lines keeps 4 px above and under. A word in a small button or in a message has the font of the site | Sign out the other devices on a phone, every message with a button |
| `ColorSwatch` | One picker of colors: a disc of 28 px in a target of 40 px, with a check mark on the picked one | The color of a calendar, adding a calendar by link, one subject, the event form |
| Disabled buttons | Muted text, muted icon | Every disabled button |
| `ResponsiveSheet` | A subtitle, a quiet title. On a phone it takes at most 90 % of the height | Every panel, on phones |
| `SegmentedControl` | One choice among a few short ones, in a toolbar or in a form | The switch between the views of the calendar, "always or never an exam" of a subject |
| `ChoiceRows` | Answers on cards, with quiet lines under each. The picked card has a dark line (`border.control` for the others) | The question "this class or all of them" (exam, hide), which opens in the same panel as that of a series |
| `SheetAnswers`, the answers of a question | Cancel, then the action, in one row on the right. One above the other only when the labels do not fit | Sign out, reload, delete the account |
| Tabs and picked rows | The accent that is easy to read, 4.5 to 1 in both themes, for the label and the line | Add a calendar, the theme menu |
| `DetailRow` | An icon and its content on one line | The details of every class and event |
| Line of the current time | Whole over the day, above the color of a tile and under its text, with a dot on the left | The week and the day |
| Printed page | The column of the hours is 29 mm wide, so that "08:00 – 10:00" stays on one line | The printed page |
| Tasks of an event | With no task, one action, "Ajouter une tâche" | The details of every class and event |

## Website: what comes with the feature

| Part | What it is | Ticket |
| --- | --- | --- |
| `RepeatRow`, the repeat symbol on a tile | The rule in words with its symbol | T07 |
| `TitleField` | A title typed at the size at which it is read, with the color bar | T09 |
| `DateField` | A date field that shows the day of the week | T09 |
| `NumberStepper` | A number to type, with minus and plus on its sides, and words after the number | T09 |
| `WeekdayPicker` | Several days of the week, one button per day | T09 |
| The guide line of `DetailRow` | Ties the end to the line "Répéter" | T09 |

## Phone: what the whole app gets ([T12](epics/E01-repeating-events/T12-phone-design-system.md))

| Part | System | Change | Other screens that move |
| --- | --- | --- | --- |
| Red of what deletes | iPhone | Our own red, close to that of the system and easier to read: `#D70015`, and `#FF6961` in the dark theme (`destructiveAction`). At least 4.5 to 1 on each of its grounds. It is for the label and the icon of an action that deletes or loses something, in what the app draws. The menus, alerts and action sheets of the system keep their own red, and an error message keeps `error` | A personal event, leave or delete the account and the pages that follow, one calendar, reset a subject, clear the recent searches |
| An action alone in its card | iPhone | The words are centered, whether it deletes or not, in our own cards and in the native lists | Account (sign out, sign out the others, delete), one calendar, one subject, a personal event |
| Tasks in a tile | iPhone | The symbol `checklist` | Day, week, agenda, the preview on Home |
| Place in a tile | Both | Up to three lines in a tall tile. A long name breaks after its hyphen, and only a word wider than its column is cut in two. A text that is cut ends with "…" | Day and week, classes too |
| Arrows at the left of the days | Both | Not drawn, because nobody could press them. The screen readers keep their control | Day and week |
| Tasks of an event | Both | The word is "tâche". With no task, one action, "Ajouter une tâche", with a readable plus in the dark theme | The details of every class and event |
| Details of a class and of an event | Android | One plain page: the title with its color, the date, the time and the rule together, then one line per fact with its icon, without cards. The same for the loading and "not found" states | The details of every class |
| Dialogs with one choice | Android | A tint behind the picked row, the circle on the first line of its answer. "Annuler" is grey and the tint is the same in every dialog, the one that deletes too | Appearance, notifications, reminders |
| Date and time fields | Android | 40 dp high | Every form with a date |
| Letter spacing and weight of the labels | Android | Letters as close as in the apps of Google (0 to 0.1), where the values of Material 3 look loose, and labels in medium weight | Every text, slightly |
| Details of an event | iPhone | The time in the color of the text, its length in grey, the pin `mappin.and.ellipse` | The details of every class |

## Phone: what comes with the feature

| Part | System | What it is | Ticket |
| --- | --- | --- | --- |
| The repeat symbol on a tile | Both | Shown on an event that repeats, with its words for the screen reader | T04 |
| Dialog with a field in the picked answer | Android | The end of the repetition | T06 |
| Number field between two buttons | Android | Custom page and end | T06 |
| `EventAccentBar`, large | iPhone | The color of the event next to its title | T04 |
| Surface `sheet` | iPhone | The greys of a sheet of the system, rows of 52 points, corners of 26 | T06 |
| `TextField`, size `title` | iPhone | A title typed at the size at which it is read | T06 |
| `ColorSwatchField`, size `small` | iPhone | The colors on one row of the form | T06 |
| `ListSection` with an element as footer | iPhone | The rule in words under the card | T06 |
| `RevealContext` in `KeyboardSafeActionLayout` | iPhone | A field that opens in place is scrolled into view | T06 |
