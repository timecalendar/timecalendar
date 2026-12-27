---
kind: product
status: approved
decision: go
---

# TimeCalendar on Apple Watch: product

## Problem and evidence

A student moves from room to room and from class to class. Each time they ask one thing: which class is next, and where. The
iPhone answers, but it is in a bag or a pocket.
On the watch, TimeCalendar shows nothing today.

Labels: **observed** (counted in our data or read in the code), **published** (a source in [R01](research/R01-starting-point.md)),
**inferred** (our reading).

**What supports the project**

- About 37 people asked for a home screen widget with the next class, the day or the week, 12 of them since September 2025
  (observed). It is the fourth request of the support messages. The watch face answers the same need in another place (inferred).
- Apple says that people often use the watch face and the notifications of a watch app more than the app itself (published).
  A timetable fits this: one line, read in a second.
- The calendars of the watch show a timetable poorly (observed on the owner's 41 mm watch). The day view of Apple Calendar shows about
  an hour and a half, mostly empty between two classes. Google Calendar has a clear list of cards, which the owner prefers, but birthdays
  and all-day events fill the screen before the first class.
- Most of the content exists. The iPhone already prepares a small summary of the coming classes for its widgets (observed).

**What weakens it**

- We know of no student who asked for a watch app. The support messages were not counted for it, and the owner builds it without that count.
- It serves a minority. In 2024, 24% of people in France used a watch or a band that connects, all brands together (published).
  We have no figure for students, or for Apple Watch alone.
- A student can already add the link of their school to Apple Calendar, and has it on the watch for free. They lose hidden
  classes, their own names and colours, exams and personal events.

## Users and desired outcomes

The user is a student with an iPhone and an Apple Watch, who already uses TimeCalendar on the iPhone. The watch is where they
read. The iPhone stays where they import, change and set things up.

### P01. The next class is on the watch face

**Outcome:** without opening anything, the student reads which class is next, in which room and at what time.

**Acceptance evidence:**

- The four shapes that watch faces offer (circle, corner, one line, rectangle) each show something useful. The rectangle shows
  the hour, then the name, then the room, and the name is the largest. The small ones have no space for a name: they show the hour and the room,
  never the logo alone when a class is coming.
- At any moment, the face shows the first of these that exists:
  1. a class that began less than ten minutes ago and is not over, for a student who arrives late;
  2. the next class of today, even during another class;
  3. the class in progress that began last, with the hour it ends;
  4. the first class of the next day that has one, with the day.
- A class here is any event with hours that the iPhone shows, personal events included. All-day events, and events of 24 hours
  or more, never reach the face.
- Two classes that begin together: the rectangle shows one, an exam first, and says how many others there are. The small shapes show the
  hour and the number of classes, and no room.
- Both apps closed, the face changes at each of these moments. A table of moments is tested, with a picture of each shape for each line: before
  a class, 9 and 11 minutes after it begins, a long free period, two classes together, no room, no name, the last class, the evening, a
  holiday, and data that ran out. Then one real day of classes on a real watch, in the trial.
- The same card is in the stack of widgets under the watch face, and asks to come first before a class.
- A long name never hides the room. A room that does not fit never looks like a complete one: the rectangle ends it with `…`, and
  the small shapes show the hour alone. The same goes for a class with no room. A list of rooms is never split at its commas, because
  "Salle 206, Bât. Nautibus" is one room.

### P02. The app shows the day in one scroll

**Outcome:** the student opens the app and sees now, then the rest of the day, then the days after, by turning the crown.

**Acceptance evidence:**

- On the smallest supported watch, the first screen shows the next class with its time, name and room, with no press and no scroll. During
  a class, that class is a small card above it.
- There is one view: a list of cards, as in Google Calendar, with no time grid and no choice of layout. Each card gives the time, then the name,
  then the room. Classes that are over leave the list. A free period of an hour or more is one line with its length, as on
  the Home screen of the iPhone. Two classes at the same time are two cards. All-day events never push the first class off the first screen.
- Tomorrow's first class is at most one press or one turn of the crown away once today is over.
- A press on a class shows its full name, room, hours, teacher when the school gives it, and the number of tasks left. An exam is marked everywhere.

### P03. The watch never contradicts the iPhone

**Outcome:** hidden classes, subject names, colours, exams and personal events are the same on both. A class that the school
moves is right on the watch too.

**Acceptance evidence:**

- One table of examples gives the same classes, names, colours and exam marks on the iPhone and on the watch.
- With the two devices near each other, a change made in the iPhone app shows in the open watch app within ten seconds. For the watch face, the time is measured on real devices and written down before the release.
- When the student gets a notification that a class moved, the watch face shows the new room without the student opening the iPhone app.
  Measured on a real iPhone and a real watch, over ten changes spread on at least two days: at least nine are right within 15 minutes.
  The iPhone app is in the background or was stopped by iOS. An app that the student swiped away is measured apart and written
  down, because iOS may not wake it.
- A student who turned notifications off, or gets them each hour or once a day, is not promised 15 minutes. Once a day, a message that shows nothing
  also refreshes the iPhone, if notifications are on and iOS allows it. Otherwise, the age of the data tells the rest.
- The age of the data is the time since the iPhone last received the timetable from the school. It is saved, and sent to the watch even when no
  class changed. A return to the iPhone app without a network does not make it younger.
- After three days, the app says since when, and every shape of the watch face carries the same small sign beside the hour. The hour and the room
  stay readable. Old data is never shown as fresh.

### P04. It works without the iPhone

**Outcome:** with the iPhone at home, off or without a network, the student still has their timetable.

**Acceptance evidence:**

- With the iPhone off, the watch in airplane mode and restarted, the coming 14 days are there, on the face and in the app.
- A watch that has received nothing yet says what to do in one sentence: open TimeCalendar on the iPhone.
- When the watch reaches the end of what it received, the face and the app say to open TimeCalendar on the iPhone. "No class" is said only for days
  that the data covers.

### P05. It feels made for the watch

**Outcome:** it is at least as good as the calendars of Google and Apple on the watch, and better for a timetable.

**Acceptance evidence:**

- **Reading test.** Pictures of the four screens (face, now, day, class) at their real size, on the 40 mm watch and the largest one, with ordinary and
  difficult timetables. Three judges who know nothing of the project say which class, where and at what time. Every answer is right.
- **Comparison.** The day and the rectangle are each compared with published pictures of Google Calendar and Apple Calendar, with the names of the apps
  removed and our screen filled with the same kind of content. Three judges do not know which is ours. Our median is at least the best of the two. A screen
  with no fair picture to compare is not scored, and the result says so.
- It works with the largest text, with VoiceOver, with the screen dimmed when the wrist is down, and in French and English.

**Where the proof comes from**

| On simulators, by agents, before a merge | On a real iPhone and a real watch, before the store release |
| --- | --- |
| The table of moments (P01), P02, the same content (P03), the messages about old and missing data (P03, P04), P05 | The ten changes, the time the face takes to follow the iPhone, one real day of classes, the watch restarted with the iPhone off, the stack of widgets, the owner's own look |

The ten seconds of P03 are measured on paired simulators if they allow it, otherwise in the trial. If watchOS 10 cannot run on the CI, the result says which
oldest version was tested.

## Appetite and constraints

About eight tickets, in one epic. If the roadmap needs more than eleven, the scope is cut before anything is built.

Cut in this order: the teacher of a class, coming first in the stack before a class, the days after tomorrow. Never cut: the watch
face, the same content as the iPhone, and working without the iPhone.

- **It is built now, by agents, in days.** Four things need the owner, asked for together and early: the identifiers and the signing of the watch app, the
  trial on real devices, the production deploy of the server change, and the store release. The trial uses a preview build and the preprod server, so it does not wait
  for production.
- **It never delays 4.0.0.** Stores are built from `main`, and a native change on `main` starts a preview build by itself. So the watch app is
  off by default: the generated iPhone project then has no watch target and needs no new signing, and a test proves it. It is turned on for preview builds
  when its signing exists, and for store builds only after the trial.
- It is part of the iPhone app: one page in the App Store, one version number, nothing more to buy or sign in to.
- Works without an account. No new permission, no statistics added.
- French and English, `vous`, no exclamation mark.
- watchOS 10 or later, which means Series 4 and later.

## Scope

- **The watch face and the stack of widgets:** the next class.
- **The app:** the next class, the rest of the day, the next 14 days, and the details of one class.
- **Reading only.** Nothing is changed from the watch in this version.
- **The iPhone refreshes itself when a class moves.** Today a notification of a change does not update the timetable until the student opens the app.
  The repair needs the server and the iPhone app. It is part of the project, and the iPhone widgets profit from it. Those widgets keep their
  own rule, which shows a class until it ends.

A reader could expect these, and they are not included:

- **Notifications made by the watch.** The reminders and the changes of the iPhone already reach the wrist when the iPhone is
  locked. A second source would ring twice.
- **Ticking a task from the watch.** It is the best next step. It needs a way back to the iPhone that never loses an edit, and
  the sync that would carry it is being built now.
- **The time grid** of Apple Calendar. The list answers "what is next" faster.
- **Watches with Android.** They need a separate app and a project of their own.

## Assumptions and unknowns

| Unknown | How we find out |
| --- | --- |
| Do students use it? | Read the messages that name the watch, two months after the release |
| **Can the iPhone refresh by itself when a class moves?** This is the weakest premise. iOS decides when an app may work in the background, and never promises it | A trial on a real iPhone and a real watch. Agents first build the refresh, and a recorder that writes the times by itself, so that the owner only installs and wears it. The design compares the ways to do it, including those that work when the app was swiped away |
| How quickly does the watch face follow the iPhone? iOS limits these updates each day | The same trial |
| Do our reminders reach the watch well today? | Look at one on a real watch, on the current app |

## Alternatives

| Option | Why not |
| --- | --- |
| Do nothing, and explain how to add the school's link to Apple Calendar | Free and possible today. It loses all that the student arranged, and it takes them out of TimeCalendar. It is the fallback if we stop |
| A live card on the iPhone, which the watch shows by itself | No watch app needed, and a good idea for the iPhone too. It appears only when the app or our server starts it, so the face would be empty most of the time |
| The watch face only, with an app that shows one class | The smallest version with real value. This is what remains if the appetite shrinks |
| An app for the watch alone, without the iPhone | The student would import a timetable on a 41 mm screen, and our rules would be written twice |
| The same features as the phone | Long to build, and nobody searches or edits a timetable on a watch |

## Risks and kill criteria

- **A wrong room on the wrist** is the worst outcome, because a watch is read without checking. P03 is there for it.
- **An app that Apple Watch owners install and forget.** The watch face is built first, and it can ship with a very small app.
- **One more thing to keep working** at each new watchOS. The watch only draws what the iPhone prepares, so that a change of
  rule never touches it.

**The trial decides the store release. It stops neither the design nor the code.** If fewer than nine changes in ten reach the watch face within 15 minutes,
the watch app stays off in store builds. The choice is then between another way to refresh, a release that promises less and shows the age of its data
sooner, and the smaller version with the live card.

**Two months after the release,** we read the messages that name the watch. An open report of a wrong room is repaired before
anything is added.

## Recommendation

`go`, small, and now. The need is the one of the widget, most of the content exists, and the part that may fail is tried first.

## Approval

- Product: approved by advisor (Claude Opus 5.6 xhigh, task watch-gate-product-r1, round 1),
  2026-12-26; verdict `approve_with_edits`, all edits applied; mandate: "auto until the end"; evidence: body sha256 `d11398c4da06`
- Product, amendment (once a day, a silent message refreshes the iPhone): approved by advisor (Claude Opus 5.6 xhigh, task watch-gate-design-r1, round 1),
  2026-12-26; verdict `approve_with_edits`, all edits applied; mandate: "auto until the end"; evidence: body sha256 `a278486589ac`
