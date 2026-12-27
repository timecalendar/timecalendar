# Repeating events: screens and words

What the student sees and reads, in French and English. [design.md](design.md) says how it works, and
[D05](decisions/D05-native-controls.md) which control each platform uses.

## Rules for every text

- `vous`, sentence case, short sentences, no exclamation mark.
- The word is "répétition", and the action "répéter". Never "récurrence" or "occurrence", in any text.
- One date is "cet événement". The whole is "tous les événements", never "la série".
- A date is written with its day and its year: "ven. 18 décembre 2026", "Fri, Dec 18, 2026". The end of a rule is written without its day: "jusqu'au 18 décembre 2026".
- A button says what it does: "Supprimer", "Enregistrer", "Appliquer". Never "OK", except in the date picker of Android, which belongs to the system.
- Summaries of a rule are made by one function per language, tested with the table of examples.

## Images

One picture per view and platform, light and dark side by side, in [mockups/](mockups/): `iphone-<view>.jpg`, `android-<view>.jpg`,
`web-390-<view>.jpg`, `web-1440-<view>.jpg`. Where a picture and a text differ, the text is right. In `iphone-details.jpg`, "Supprimer l'événement" has the red of the system. The app draws it in the red of [design-system.md](design-system.md#phone-what-the-whole-app-gets-t12).

| View | Section | What it shows |
| --- | --- | --- |
| `form` | R1 | An event that repeats every week until a date |
| `repeat-menu` | R1 | The open choices of "Répéter" |
| `end` | R2 | The end, after a number of times |
| `custom` | R3 | Every 2 weeks, on two days |
| `details` | R4 | One date of a series. On Android with a note and two tasks |
| `scope-delete` | R5 | The question when deleting |
| `calendar` | R6 | The week, with the repeat symbol |

## R1. The form

On the website, an event that ends the same day has its date, its start and its end on one line, with "Finit un autre jour" / "Ends on another day" to open a second date, and "Finit le même jour" / "Ends the same day" to close it.

One line, "Répéter", under the start and the end. It says "Jamais". Once the event repeats, a second line, "Fin de la répétition", appears
under it.

| Choice | French | English |
| --- | --- | --- |
| Line | Répéter | Repeat |
| None | Jamais | Never |
| Every day | Tous les jours | Every day |
| Monday to Friday | Du lundi au vendredi | Monday to Friday |
| Every week | Toutes les semaines | Every week |
| Every 2 weeks | Toutes les 2 semaines | Every 2 weeks |
| Every month | Tous les mois | Every month |
| Every year | Tous les ans | Every year |
| Custom | Personnaliser… | Custom… |

On Android and on the website, each choice has a quiet second text: "jeudi" for every week and every 2 weeks, "le 15" / "on the 15th" for every month, "15 octobre" for every year. On iPhone it is the subtitle of the system menu.

"Du lundi au vendredi" is for an internship. It is the weekly rule with these five days, it is offered when the event starts on one of them, and its summary has the same words. It has no second text.

The value of the line is the summary of the rule, which names the day:

| Rule | French | English |
| --- | --- | --- |
| Every 3 days | Tous les 3 jours | Every 3 days |
| Weekly, one day | Tous les jeudis | Every Thursday |
| Weekly, several days | Toutes les semaines, lun. et jeu. | Every week, Mon and Thu |
| Every 2 weeks, one day | Toutes les 2 semaines, le jeudi | Every 2 weeks on Thursday |
| Every 2 weeks, several days | Toutes les 2 semaines, lun. et jeu. | Every 2 weeks, Mon and Thu |
| Every 2 weeks, Monday to Friday | Toutes les 2 semaines, du lundi au vendredi | Every 2 weeks, Monday to Friday |
| Monthly | Tous les mois, le 15 (le 1er) | Every month on the 15th |
| Yearly | Tous les ans, le 15 octobre | Every year on October 15 |

Several days are short in the form and in the lists. They are whole in the details and in the custom page: "Toutes les 2 semaines, le lundi et le jeudi" / "Every 2 weeks on Monday and Thursday".

When the picked days leave out the day of the start, under the line: "Le premier événement sera le jeu. 15 octobre 2026." / "The first event will be on Thu, Oct 15, 2026."

When the day of the open date changes and the others cannot follow, or when the hour or the day changes on a date that already had its own, under the date: "Vos changements ne concerneront que cet événement." / "Your changes will apply to this event only."

"Jamais" on an event that repeated, under the line, only when a date follows: "Les dates suivantes seront supprimées." / "The following dates will be deleted." When some of
them were changed or have tasks: "Les dates suivantes seront supprimées, sauf celles que vous avez modifiées ou qui ont des tâches." / "The following dates will be deleted, except the ones you changed or that have tasks."

When the event repeats every month on the 29th, the 30th or the 31st, the sentence of [R3](#r3-custom) stands under "Répéter" too, also when the day has just changed: "Les mois sans 29 sont ignorés." / "Months without a 29th are skipped." Every year on 29 February: "Les années sans 29 février sont ignorées." / "Years without a February 29 are skipped."

When the open date goes away while its series is still there, because another tab or device deleted it or gave the series other days, the form stays open with what was typed. "Répéter" goes back to "Jamais", whatever was picked before, and its list or page closes if it was open. What is picked after that counts, as on a new event. Above the fields: "Cet événement n'existe plus, mais d'autres dates sont toujours là. Enregistrez-le pour l'ajouter de nouveau." / "This event no longer exists, but other dates are still there. Save it to add it again." A date that comes back within half a second was never away. Later than that, "Répéter" stays on "Jamais", saving writes nothing, and the message is the one of [R4](#r4-the-details). When the series is gone too, the form keeps its repetition and says: "Cet événement n'existe plus. Enregistrez-le pour l'ajouter de nouveau." / "This event no longer exists. Save it to add it again."

When the open date is still in the calendar but belongs to another event now, for example after another device changed the following ones, saving writes nothing and what was typed stays. The message is the one of [R4](#r4-the-details). A form never closes by itself.

When the repetition leaves no date, under the line, and nothing is saved: "Aucune date avec cette répétition. Changez les jours ou la fin." / "No dates with this repeat. Change the days or the end."

On a date that already had its own day, "Répéter" names the day of the others: "Tous les jeudis" for a practice moved once to a Friday.

## R2. The end

| Choice | French | English |
| --- | --- | --- |
| Line | Fin de la répétition | End repeat |
| None | Jamais | Never |
| On a date | À une date | On a date |
| After a number | Nombre de fois | Number of times |

- "À une date" proposes a day three months after the start, in a field "Jusqu'au" / "Until". The day of the end is included. Under it, what it gives: "10 événements" / "10 events" when the last event falls on that day, and on two lines "10 événements", "Dernière date : jeu. 17 décembre 2026" / "10 events", "Last date: Thu, Dec 17, 2026" when it does not. An empty field says "Indiquez une date." / "Enter a date." The number is what will be in the calendar: dates the student deleted are not counted, here or in the question of [R5](#r5-this-event-the-following-ones-all).
- Under a date that was just asked for, one press ends the event with the classes of the student: "Jusqu'au dernier cours, le 18 déc. 2026" / "Until your last class, Dec 18, 2026". It is offered when the last known class is at least four weeks after the start, since some schools publish only the next weeks. It goes away while the field holds that day. On iPhone it is a row under "Jusqu'au", on Android a line under the date in the dialog, both with pink words and a pink icon.
- While the form is open, an end that was left for another kind comes back with it: the date that was picked, or the number of times. A date that is now before the start does not, and three months are proposed again. The end that the event already has is no choice when it comes back: it follows what another device makes of it.
- "Nombre de fois" proposes 10 and shows the last date under the number: "Dernière date : jeu. 17 décembre 2026" /
  "Last date: Thu, Dec 17, 2026". On iPhone the month is short, "jeu. 17 déc. 2026", like the date in the field.
- On Android the end is one dialog, "Fin de la répétition", closed with "Appliquer" / "Apply". The line of the form then says "Jamais", the date, or "Après 10 fois" / "After 10 times".
- An end before the start cannot be picked. The start is the day on the form: from the event of 22 October, the end cannot be 16 October. When it is typed: "La fin doit être après le début." / "The end must be after the start." A number goes from 1 to 365. It counts from the date that is open, and the last date shown tells the result. When its last date is after 2199: "Choisissez un nombre plus petit." / "Choose a smaller number."

## R3. Custom

- The page is called "Répétition personnalisée" / "Custom repeat". On Android it is "Personnaliser" / "Custom", the word of the row that opens it, so that the title and "Appliquer" hold in the header. "Appliquer" / "Apply", on the website and in the header on Android, returns to the form with the rule. "Annuler" on the website and Back on Android return without it. On iPhone the page works like a page of the system settings: every choice counts at once, and the back arrow returns to the form.
- "Tous les", or "Toutes les" for weeks, / "Every", a number from 1 to 99, and the unit: jour(s), semaine(s), mois, an(s) / day(s), week(s), month(s), year(s). On the website the label is "Répéter tous les" or "Répéter toutes les" / "Repeat every". Names for the screen reader: "Diminuer" / "Decrease", "Augmenter" / "Increase", "Unité" / "Unit".
- On iPhone these are two rows, "Fréquence" / "Frequency" with the unit and "Intervalle" / "Interval" with the number.
- For weeks, "Jours" / "Days": seven buttons, or seven rows with a check mark on iPhone, Monday first in French. The day of the start is already picked. At least one stays picked.
- A sentence under the controls says the result: "Toutes les 2 semaines, le lundi et le jeudi" / "Every 2 weeks on Monday and Thursday".
- Under it, the next three dates: "Prochaines dates : jeu. 15 oct., lun. 26 oct., jeu. 29 oct." / "Next dates: Thu Oct 15, Mon Oct 26, Thu Oct 29". They show which weeks are taken. When the
  picked days leave out the day of the start, the first of them is where the start moves when the page closes.
- From the 29th on, for months: "Les mois sans 31 sont ignorés." / "Months without a 31st are skipped." The number is the day of the start: 29, 30 or 31.

## R4. The details

The tasks of an event that repeats are under "Tâches de cet événement" / "Tasks for this event". With no task there is no title,
only the action "Ajouter une tâche" / "Add a task".

One line with the repeat symbol, under the date: the summary and the end. "Tous les jeudis, jusqu'au 17 décembre 2026" / "Every Thursday until
December 17, 2026". On a phone the month is short, "17 déc. 2026", so that it holds on one line. The line stands close to the time, apart from the place and the notes. The
date shown is the one the student opened.

A date whose title, day, hour, place or notes differ from the series says "Modifié pour cette date" / "Changed for this date" under its summary. A task alone does not.

For a rule that this version does not know: "Répétition non prise en charge par cette version" / "This version does not support this repeat".

When another tab or device changes the open event so that it cannot be followed ([Design](design.md)), the details close, one message at a time:

| When | French | English |
| --- | --- | --- |
| Nothing was pressed or typed | Cet événement a changé. Rouvrez-le pour continuer. | This event has changed. Open it again to continue. |
| Something pressed or typed was not saved | Cet événement a changé entre-temps. Votre modification n'a pas été enregistrée. | This event changed in the meantime. Your change was not saved. |

## R5. This event, the following ones, all

| | French | English |
| --- | --- | --- |
| Title, change | Modifier « Basket » ? | Change "Basket"? |
| Title, delete | Supprimer « Basket » ? | Delete "Basket"? |
| Title, rule changed on the first date | Modifier tous les événements ? | Change all events? |
| Title, new repetition for the following ones only | Modifier cet événement et les suivants ? | Change this and following events? |
| Title, "Jamais" | Supprimer les dates suivantes ? | Delete the following dates? |
| 1 | Cet événement | This event |
| 2 | Cet événement et les suivants | This and following events |
| 3 | Tous les événements | All events |
| Close | Annuler | Cancel |

- "Cet événement" is picked first where a choice is picked in advance.
- On Android and on the website, each answer says its real first and last dates and their number in small text under it: "Jeu. 15 octobre 2026", then "Du 15 oct. au 17 déc. 2026" with "10 événements" on its own line, then "Du 17 sept. au 17 déc. 2026" with "14 événements, dont 4 passés". Without an end: "À partir du 15 octobre 2026". In English: "Thu, October 15, 2026", "Oct 15 to Dec 17, 2026" and "10 events", "14 events, 4 in the past", "From October 15, 2026". A student sees that "all" includes past dates, and which part a cut series is. On iPhone the question says the date that is open, and the answers have their number: "Cet événement et les suivants (10)", "Tous les événements (14)" / "All events (14)". Under the date, when some are past: "4 des 14 événements sont passés." / "4 of the 14 events are in the past." No number without an end.
- When what goes away holds tasks, one line is added: "2 tâches seront aussi supprimées." / "2 tasks will also be deleted." With one: "1 tâche sera aussi supprimée." / "1 task will also be deleted." The number follows the picked answer. On iPhone, where nothing is picked in advance: "Les tâches des dates supprimées le seront aussi." / "Tasks of the deleted dates will be deleted too."
- Where a choice is picked and then confirmed, the button is "Supprimer" / "Delete" or "Enregistrer" / "Save". For several events with an end, the first one says how many: "Supprimer 10 événements" / "Delete 10 events".
- On the first date and on the last one, the second answer is not offered. When the open date is the only one of its series that shows, past dates included, nothing more is asked: it is saved or deleted like any event.
- When a new rule leaves out dates that were changed or that have tasks: "Les dates que vous avez modifiées ou qui ont des tâches resteront." / "Dates you changed or that have tasks will stay."
- The last three titles have one button, "Modifier" / "Change" or "Supprimer" / "Delete", and "Annuler".
- "Supprimer les dates suivantes ?" says under its title which dates go, in the words used under an answer, without the open date and without those that stay: "Du 22 oct. au 17 déc. 2026", then "9 événements" on its own line;
  "Jeu. 22 octobre 2026" for one; "À partir du 22 octobre 2026" without an end. In English: "Oct 22 to Dec 17, 2026" and "9 events", "Thu, October 22, 2026", "From October 22, 2026". On iPhone the same lines are the message of the
  alert. When every following date stays, only the sentence about those that stay. The two other titles say no date: the form has just said the new ones.
- The website then says "Événement supprimé" / "Event deleted", "Événements supprimés" / "Events deleted" or "Événements modifiés" / "Events changed", with "Annuler" / "Undo".

## R6. In the calendar and the lists

- Each date looks like any personal event, with a small repeat symbol in the top right corner of its tile, in the day, the week and the agenda. A changed date has it too. The text of the tile keeps the
  room of the symbol free, and a tile too small for both shows no symbol. No symbol in the month or the widget. The screen reader adds "se répète" / "repeats".
- The list of personal events shows a series once, at its next date, with the summary under the title. A changed date has its own line when its title, its place or its notes differ. A series that ended is under "Passés".
- The search shows a series once, at its next date. A changed date shows on its own when its title, its place or its notes differ.

## R7. On the account screens

| | French | English |
| --- | --- | --- |
| "Comparer", under "Répétition" / "Repeat", when the link of a changed date differs and no line "Répétition" says it already | Dans votre compte, une date de cet événement peut être en trop ou manquer. Vérifiez votre calendrier. | In your account, one date of this event may be extra or missing. Check your calendar. |
| "Comparer", a date that nothing replaces, with Oui / Non | Basket, then on the line below: Date supprimée : jeu. 5 nov. 2026 | Basket, then on the line below: Deleted date: Thu, Nov 5, 2026 |
| "Comparer", a date that an event replaces | Basket, then on the line below: Date modifiée : jeu. 5 nov. 2026 | Basket, then on the line below: Changed date: Thu, Nov 5, 2026 |
| "Comparer", a date deleted on one side and changed on the other | Date : jeu. 29 oct. 2026, with Supprimée / Modifiée | Date: Thu, Oct 29, 2026, with Deleted / Changed |
| The list before signing out of the website, with the day and the hours on the line below | Date supprimée : Basket | Deleted date: Basket |
| An item that the account refused, with the event and the day when they are known | Date d'un événement | Date of an event |
| A deleted date that a full account refused | Votre compte est plein. Cette date peut rester sur vos autres appareils. | Your account is full. This date may stay on your other devices. |
| A changed date that a full account refused | Votre compte est plein. Cette date peut rester différente sur vos autres appareils. | Your account is full. This date may stay different on your other devices. |

- The day is left out when no rule that this version can read gives it. The title is the one of the part that gives the date. It is left out when the series is gone or when the rule of that part cannot be read. In "Comparer", when the two sides do not agree on the title of a date, or on its day, the line leaves out the one they do not agree on.

## Accessibility

- The value of each line is read with its name: "Répéter, toutes les semaines".
- The buttons of the days say the whole day and whether it is picked.
- The sentence of R3 and the last date of R2 are announced when they change.
- With large text, the days wrap on two lines, and no value is cut.
- On the website, every step works with the keyboard, and closing a dialog returns to the button that opened it.
