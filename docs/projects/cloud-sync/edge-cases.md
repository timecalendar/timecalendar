# Cloud sync: edge cases

Our position on every case we know. The detailed catalogues, with likelihood and damage, are in
[R06](research/R06-edge-cases.md) and [R10](research/R10-gap-hunt.md). This page is approved with the
design. Tickets refer to these numbers.

- **Impossible:** the design leaves no way for it to happen. A test proves it where one can.
- **Covered:** it happens, and the app does what the third column says.
- **Accepted:** it happens, and we live with the result.
- **Later:** a known improvement that needs no change to stored data.
- **Out:** not something this product does.

**133 cases:** 13 impossible, 77 covered, 40 accepted, 1 later, 2 out.

## Joining an account

| # | Case | Position | What happens | Decision |
| --- | --- | --- | --- | --- |
| 1 | The main phone signs in, the account is empty | Covered | Everything on the phone goes up after the student confirms | D04 |
| 2 | An empty phone signs in to a full account | Impossible | Everything comes down. An empty device never empties the account, because absence is never a deletion | D01 |
| 3 | Phone and laptop both hold data | Covered | The sum of both. On a difference the account's value stays, and the student can compare | D04 |
| 4 | A sibling's or a classmate's tablet with the same school timetable | Covered | The question shows names and counts. Same timetable is never taken as same person | D04 |
| 5 | The same school link imported on both devices | Covered | One calendar | D05 |
| 6 | The same group through two different links | Accepted | Two calendars. The student removes one. Guessing could merge two real groups | D05 |
| 7 | The same link read with two schools' rules | Covered | Two calendars, since their titles differ | D05 |
| 8 | Two devices sign in at the same second | Covered | The server orders them. The second one is told which calendar already exists | D05 |
| 9 | The app stops in the middle of joining | Impossible | Nothing has changed. It starts again | D04 |
| 10 | The student edits while the sheet is open | Covered | Those edits are kept and go through the same rules | D04 |
| 11 | The same event typed on both devices | Covered | One event when title, times and place are equal and the descriptions do not differ, otherwise two | D04 |
| 12 | The same task typed on both devices | Accepted | Two tasks. The student deletes one | D04 |
| 13 | Data of the old Flutter app still being imported | Covered | Sign-in waits, with a sentence | D04 |
| 14 | Thousands of items to send at once | Covered | Sent in parts. A part that is too large is cut in two | D01 |
| 15 | More calendars than the web shows today | Covered | One limit of 30 on both sides | D05 |

## Identity and sessions

| # | Case | Position | What happens | Decision |
| --- | --- | --- | --- | --- |
| 16 | Google on the phone, email on the laptop by mistake | Covered | The sheet says that the account is empty, names the method, and offers another one | D04 |
| 17 | Same address through Google and through a password | Covered | Never linked silently. The student proves the first account | D07 |
| 18 | Somebody registers your address before you | Impossible | The password is chosen after the link in the email | D07 |
| 19 | The app is not opened all summer | Covered | The session lasts 400 days without use | D07 |
| 20 | The session ends | Covered | Everything works. Edits wait without limit of time. Home and the account screen say so | D07, D12 |
| 21 | Keycloak, Google or Apple is down | Covered | Signed-in students notice nothing. Only an explicit refusal ends a session | D07 |
| 22 | The answer to a session renewal is lost | Covered | The same request may be repeated twice | D07 |
| 23 | The phone's secure storage cannot be read yet (before first unlock) | Covered | Three answers: token, no token, cannot tell. Only the second means signed out | D07 |
| 24 | iPhone: the app is removed, then installed again | Covered | The token that survived is erased. The student starts signed out | D07 |
| 25 | The phone's clock is wrong during sign-in | Covered | A message says to check the date | D07 |
| 26 | The student loses access to Google, Apple or a school address | Covered | A student who signs in once with another method of the same address, and proves the first account, can use both afterwards. Otherwise the phone still holds everything and can start a new account | D07 |
| 27 | A lost phone | Covered | "Sign out my other devices". What the phone already holds stays on it | D07 |
| 28 | A relative types a wrong password five times | Accepted | New sign-ins wait up to 15 minutes. Whether a renewal is also blocked is tested on the local login server | D07 |
| 29 | Two siblings share one account | Out | One account per person. The help page says so | D04 |
| 30 | Several accounts on one device | Out | Sign out, then sign in | D04 |

## Two devices change something

| # | Case | Position | What happens | Decision |
| --- | --- | --- | --- | --- |
| 31 | Different fields of one item | Impossible | Both changes stay | D02 |
| 32 | The same field | Accepted | The change made last stays, on every device, without a message | D02 |
| 33 | Start time on one, end time on the other | Impossible | They are one field, so an event never ends before it starts | D02 |
| 34 | A deletion here, an edit there | Covered | The deletion wins. The text is offered back, once: on the device where it was typed when that device sends its change after the deletion, and on each device that held the item when the deletion comes after the change. When the deletion comes between two pages of an answer, a text that its student had seen or replaced may be offered too | D02 |
| 35 | A task added to an event deleted elsewhere | Covered | The same offer. Deleting an event deletes its tasks | D02 |
| 36 | A task ticked while another device reorders the list | Impossible | Different fields | D02 |
| 37 | Two tasks placed at the same spot, then a third between them | Covered | Same order everywhere. The run of equal positions is spread when needed | D02 |
| 38 | A form is open when new data arrives | Covered | The form keeps what is typed. Only the fields the student changed are saved | D03 |
| 39 | Undo after another device changed the item | Covered | Undo restores only what that action changed. On the same field, see 32. The undo of a deletion made while signed out leaves the other device's change. In the account of another person, an undo writes nothing | D02 |
| 40 | "Reset all subjects" while another device adds one | Covered | Only the subjects known here are reset | D02 |
| 41 | A phone offline for months | Covered | No limit. Deletion markers live as long as the account | D01 |
| 42 | A device with a wrong clock | Covered | No effect. Only the time between typing and sending counts, measured by the same device | D02 |
| 43 | A field is cleared on purpose | Covered | It stays cleared. Cleared and never filled are two different things | D02 |

## Copies, backups and restores

| # | Case | Position | What happens | Decision |
| --- | --- | --- | --- | --- |
| 44 | A new phone set up from an iCloud or Android backup | Impossible | Same items, same ids. The copy has no session, so it waits for a sign-in and doubles nothing | D03, D07 |
| 45 | An old backup brings back edits that were never sent | Covered | Edits already accepted are recognised by their id. An edit really never sent is sent, and a later change of that field wins over it, except in D02, losses 2, 3 and 4 | D02, D03 |
| 46 | The local database is damaged and the app starts empty | Covered | The student signs in and gets back everything that had been sent. A text brought back with [Restaurer] and not sent yet is lost, like any other change that was not sent (D02, loss 4). A phone whose tables were emptied, and that joins another account before it is repaired, can bring a task without its event. The task is listed under "Tâches sans cours" | D02, D03 |
| 47 | Our database is restored from a backup, once or several times | Covered | Devices send again what the server lost, field by field, and never over something written since the restore. When two devices hold different values, an older one can stay. An item deleted since the backup can come back | D02, D11 |
| 48 | The operator forgets the restore command | Covered | Detected while a device is ahead of the server. The command stays mandatory | D11 |
| 49 | A deleted account in a restored backup | Covered | The deletion record is applied before opening | D10 |
| 50 | Changes made only on the web in memory, then a restore | Accepted | Nobody holds them any more | D11 |

## Calendars and classes

| # | Case | Position | What happens | Decision |
| --- | --- | --- | --- | --- |
| 51 | A calendar removed on one device | Covered | Removed from all devices of the account, after a sentence that says so, with "Hide it instead". A copy of it that another device added meanwhile can go with it | D02, D05 |
| 52 | A calendar removed by somebody who shares its token | Impossible | The others keep it. Removing never deletes the shared calendar. The server deletes only what nobody opened for a year | D05 |
| 53 | A calendar unused for a year inside an account | Covered | Kept while the account exists | D05 |
| 54 | A calendar the server no longer has | Covered | Said on that calendar. Its classes stay as they were, and no other calendar is affected. If it was never in the account, it stays on this device and does not enter it | D05 |
| 55 | Renaming a calendar | Covered | Signed in, the name belongs to the student and changes for nobody else. Without an account it changes the shared name, as today | D05 |
| 56 | The school moves or renames a class | Covered | Tasks and marks follow when the match is certain | D06 |
| 57 | The school recreates a class with a new id | Covered | Found by title and time | D06 |
| 58 | The class cannot be found | Covered | Tasks go to "Tâches sans cours", a marked exam to "Examens sans cours" until its date. Nothing is hidden or marked by mistake | D06 |
| 59 | A cancelled class comes back | Covered | Its tasks and marks come back with it | D06 |
| 60 | Changing group in October | Covered | The deletion screen says how many tasks lose their class | D05, D06 |
| 61 | The school changes its timetable software | Accepted | Subject styles follow the names. Tasks go to "Tâches sans cours" | D06 |
| 62 | Two classes swap their times | Accepted | Tasks stay on the date | D06 |
| 63 | Parallel groups with the same title, time and place | Accepted | They may be confused | D06 |
| 64 | We correct how a title or an id is read | Covered | Fixed examples fail in CI. Such a change needs a plan for stored data | D06 |
| 65 | "Anglais" in two schools | Accepted | One style for both, as on one phone today | D06 |
| 66 | The same subject next September | Accepted | Colour and note return. They can be edited | D06 |
| 67 | The address of the school link changes | Later | A new link for a calendar that stopped takes its place on every device. While the old one still works: add the new one, remove the old one | D05 |

## Network, storage and server

| # | Case | Position | What happens | Decision |
| --- | --- | --- | --- | --- |
| 68 | No network | Covered | Everything works. Edits leave later | D03 |
| 69 | The app is killed at any moment | Impossible | The edit and its place in the queue are saved together | D03 |
| 70 | The server accepted, the answer was lost | Covered | The repeated request changes nothing and returns the current item | D01 |
| 71 | A hotel or campus Wi-Fi page answers instead of us | Covered | Not a valid answer, so "try later" | D11 |
| 72 | One item is refused | Covered | It stays on the device with a reason. The rest continues | D01 |
| 73 | Characters that the database refuses | Covered | Cleaned on the device and checked again on the server | D01 |
| 74 | Texts longer than the limit | Covered | Never cut. "Trop long pour être synchronisé" | D01 |
| 75 | An account with too much data | Covered | New items are refused, edits and deletions still work | D01 |
| 76 | The phone's storage is full | Covered | The answer is applied entirely or not at all | D03 |
| 77 | Everybody comes back at 8:00 in September | Covered | Random delays after a failure, one light request when nothing changed | D01 |
| 78 | The app stays open for days | Covered | Sync at each return to the front, after edits, and when the network returns | D03 |
| 79 | Uninstalling with unsent edits | Accepted | They are lost, as today | D03 |

## Versions and the web

| # | Case | Position | What happens | Decision |
| --- | --- | --- | --- | --- |
| 80 | An old app meets new kinds of data | Covered | Keeps them, does not show them, never erases them | D11 |
| 81 | An old app is too old | Covered | Sync stops with a sentence. The app works | D11 |
| 82 | An over-the-air update is withdrawn | Covered | The older code has the same queue, so its edits are kept and sent | D03, D11 |
| 83 | Two tabs | Covered | One sends at a time. Neither erases the other | D08 |
| 84 | An old tab is still open after an update | Covered | It cannot damage the new data. It asks to reload | D08 |
| 85 | A library computer | Covered | Nothing is stored unless the box is ticked. 12 hours at most | D08 |
| 86 | The student forgets to sign out of Google there | Accepted | The sign-out page reminds the student to sign out of Google or Apple too | D08 |
| 87 | Safari erases the site's data | Accepted | Signed in: it comes back. Edits never sent are lost, and the page says when some are waiting | D08 |
| 88 | Private window or blocked storage | Accepted | The page works and says that nothing will be kept | D08 |
| 89 | Several time zones | Accepted | An event is a moment. Each device shows it in its own zone | D06 |

## Alerts, reminders and leaving

| # | Case | Position | What happens | Decision |
| --- | --- | --- | --- | --- |
| 90 | The same alert on two devices | Accepted | As with a messaging app | D12 |
| 91 | Alerts for a calendar removed elsewhere | Covered | The registration is renewed after the change arrives | D05 |
| 92 | A reminder for an event deleted elsewhere | Accepted | Until the app opens once. Reminders are planned on the phone | D05 |
| 93 | An alert for a hidden class | Accepted | As today. The screen that hides a class says so | D06 |
| 94 | Signing out with "remove" | Covered | Widgets, reminders, alerts, drafts, searches and tokens go too | D04 |
| 95 | A late answer arrives after sign-out | Impossible | It carries the number of the old session and is ignored. A request names its account, and the server refuses it for another person | D04 |
| 96 | The account is deleted from another device | Covered | A phone or tablet signs out, keeps its data and says why, also when it comes back months later. A browser removes its copy | D10 |
| 97 | A device tries to send after the deletion | Impossible | Refused. An account only starts when a student confirms | D04, D10 |

## Rare orders of events

| # | Case | Position | What happens | Decision |
| --- | --- | --- | --- | --- |
| 98 | The date of the phone is changed between typing and sending, or two devices type seconds apart on a very slow network | Accepted | On the same field only, the earlier of the two changes can stay | D02 |
| 99 | The app's tables are emptied by accident, the rest of the app works | Covered | The number of items differs from the server's, so the device downloads everything. Nothing is deleted elsewhere | D03 |
| 100 | Something is deleted offline, then the student signs out and keeps the data | Covered | The sheet says that some changes are not in the account. They leave at the next sign-in to the same account | D03, D04 |
| 101 | A browser tab of one student wakes up while another student is signed in | Impossible | The tab reads who is signed in when it wakes, and empties itself. A request it still sends names the first account and is refused | D04, D08 |
| 102 | A phone repeats an old request about a calendar that was merged, then removed | Covered | The server remembers the merged id. Nothing comes back | D05 |
| 103 | Two different classes carry the same id, in two calendars or a year apart | Covered | Each has its own marks | D06 |
| 104 | The account refuses an item, then the student signs out and removes the data | Covered | The screen says how many items are not in the account, and asks | D04 |
| 105 | On a shared tablet, Apple confirms a deletion for somebody else | Impossible | The server compares both people. Nothing is deleted | D07, D10 |
| 106 | A phone comes back more than 400 days after the account was deleted | Accepted | It reads "sync paused" instead of "account deleted". Its data stays | D10 |
| 107 | A calendar the server no longer has is added again | Covered | Same name, same colour and same place on every device | D05 |
| 108 | It is added again on two devices with two different links | Accepted | The first to arrive stays | D02, D05 |
| 110 | It is added again with another link, on a device that has not heard that the account has it back after a restore of the server or of the phone | Accepted | The calendar of the account stays, even when its link is the older one. The student is not told | D02, D05 |
| 112 | The account refuses a new name of a calendar, and merges this calendar into another one before the student corrects it | Accepted | The account keeps its own name. A device that reads the merge in a page still shows the refused name, marked as refused. A device that downloads everything shows the name of the account, and lists the other one | D02, D05 |
| 113 | A text that was brought back beside another one is changed. Then two devices bring the first text back again | Accepted | The account may have this text twice. The student removes one, and loses nothing | D02 |
| 114 | A task joins an event that was brought back, and the account refuses the task | Accepted | The student sees it twice for 30 days: on the screen, marked as refused, and in the line of what was thrown away. They may close the line | D02 |
| 115 | Two devices offer two texts of one item, and each brings its own back before it hears of the other | Covered | The first text to arrive stays on every screen. The other one is offered again on its device, in an open line with 30 new days | D02 |
| 116 | A text is brought back offline, and its item is deleted or gets another text before the next sync | Covered | The student did it, so nothing is offered again. The line goes once this device has read what the account keeps | D02 |
| 117 | A text that was brought back loses in a rare order: this device read a newer text before its own, the item was deleted and brought back twice, or only a part of its line came back | Accepted | The text stays on the account screen. It has an open line too many, or stays in a closed one without a new notice | D02 |
| 118 | An item is deleted offline, then a text of it is brought back before the next sync | Covered | The deletion goes first and wins. The text is offered again as it was last typed, and [Restaurer] then makes a new item | D02 |
| 122 | A device moves a task to an event that another device has deleted, before it hears of it | Covered | The task is deleted with the event, whichever comes first, and offered on every device that held it. A move that loses to a newer one leaves the task where it is. After a restore, a task that moved may be offered in two lines, one for each event that it was in. That is accepted: nothing is lost. The same is true when a device moves a task to an event and deletes that event before its move is accepted. When the deletion reaches the account before the newer move, the task is gone without an offer: its text was on the screen of the device that deleted it. Two devices that attach a task without a class to two events can meet this. A deletion that the account has already taken wins over a later change, the app said that the task goes too, and nothing typed on the other device is lost. That device does not say that the task it has just moved is gone. To offer the task there is the first improvement after accounts open | D02 |
| 123 | A device deletes an item whose newer text another device never received, while that one still holds a text of its own | Covered | Both texts are offered there, in two lines | D02 |
| 124 | A device moves a task to an event, and hears that it was deleted before the move is accepted | Covered | The task stays until the account answers, then follows case 122. If the account does not know that event by then, after a restore or because the student joined another account, it takes the task without it. The task is listed with its text under "Tâches sans cours" on every device. If another device brings the event back, the task is on it again. The account also has the task alone when the event is new, a request is cut between the two, and the phone is erased, or its student signs out or changes account, before the next request: the event was on that phone only | D02, D04, D11 |
| 125 | A deletion brings another text of an event that was brought back, and this device hears of the two in two syncs, or a task of that line still waits for the account | Accepted | The line with that text is open until a later sync, often the next one, then it closes by itself. The student may miss the notice. The text stays under "Textes supprimés" until the 30 days of the line end | D02 |
| 128 | A student types a text without a network, then deletes the item on the same device. Meanwhile another device moved the task to another event, or changed the event | Accepted | The text goes with the item, as with one device. The task stays on its other event, or the event is offered back, with the older text of the account. Undoing the deletion, where the screen offers it, gives the text back. A text typed on another device and not shown here follows D02 | D02 |
| 130 | An event with a task becomes weekly. A device deletes its first date, and another device renames that date before it hears of it | Accepted | The date stays with its new title, and its task is gone from every device without an offer, whichever syncs first. A screen that lets a student move a task to another event must first make the series send `withEvent` for its tasks: otherwise such a move is lost in the same way | D02 |
| 131 | A device moves a task off an event, deletes that event, then deletes the task or its new event, before the account has the move | Accepted | The first event is offered back once with the task, on every device, although the student deleted both knowingly. Nothing is lost | D02 |
| 109 | A device joins, and another one sends a value for the same field without having read it | Accepted | The value of the other device stays, and the student is not told | D02, D04 |
| 111 | A restore erases an account. Its student starts again on another device, then deletes the new account. A device that still holds the erased one comes back | Accepted | The server knows nothing of the erased account, so it never says "deleted". The device keeps its data and its edits, and its session ends. A browser keeps them only if the box was ticked, until the student signs out | D08, D10, D11 |
| 119 | The account refused a calendar that the server no longer had, then a restore brings it back | Accepted | It stays on its device, listed as not in the account. Changing it sends it again | D05, D11 |
| 120 | An item is deleted in the account with another text, while an older copy is set aside on a device that joins | Accepted | [Mettre de côté] puts the data of this device in the place of the older copy, as [Ne pas ajouter] does, and the other text is not offered back here. The devices that were in the account offer it. [Continuer] keeps the older copy and offers the other text back | D02, D04 |
| 121 | A phone added a lost calendar again. Before its link was accepted, restores of the server took the new calendar away and brought it back | Accepted | What the student typed reaches the account. The link does too, when the server has the calendar at that moment. Otherwise the phone says that the calendar is no longer available, and adding it again on one device repairs it everywhere | D02, D05 |
| 126 | A repeating event with a changed date is renamed. The rename still waits when the server is restored, or is typed after that on a device that has not heard of it. Another device syncs first | Accepted | Every device ends with the new title on the event and the old one on the changed date. The app writes the title of that date by itself, without a time, so it fills an empty field and replaces nothing. No text is lost while another date shows the new value, and the student corrects that date by hand. When the other device had cut or ended the series, or deleted the following dates, and no other date is left, the new value is lost: D02, loss 3. The same happens to another field, and when the student undoes the change after the restore: the changed date then keeps the value that was undone | D02 |
| 127 | After a restore, a repeating event gets a new title and its first date another one. A second device has received them, but still shows the old title, which it is giving back. "Jamais" is chosen there on the second date | Accepted | The new title is on no date, and it is not offered back. The kept date has the old title, and the first date its own | D02 |
| 129 | A date of a repeating event is deleted alone, then the whole event. The server is restored to a backup older than the account. The student signs in again, which makes a new account, and restores the event from its line | Accepted | The date that was deleted alone shows again. A hidden date goes to an account only with its event, and nothing had its event at the sign-in. No text is lost, and the student deletes that date again | D02 |
| 132 | Two devices delete an event before they have read the last change of its colour or of its exam mark. The server is restored to a backup from before that change, and one of these deletions arrives first | Accepted | The event is still offered back, but with the colour and the exam mark of the backup. The devices that had a later title, time, place or description still offer it. No text is lost | D02 |
| 133 | Two devices cut a repeating event on the same day. One of them had copied a deleted date into its part before it heard that the deletion was taken back | Accepted | The date is missing again. No text is lost, and the student adds that date again by hand | D02 |
