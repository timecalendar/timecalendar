# Review notes

For App Store Connect → App Review Information (Notes; Sign-in required: off) and Play Console → App content → App access ("All functionality is available without special access"). English: both review teams read English. The app has no account, so there is no demo account and no credential anywhere in this file.

## Notes

1. What the app is: TimeCalendar shows the timetable of a school or university and notifies the student when a class is added, moved or cancelled. It is free, has no account, no sign-in, no ads and no in-app purchase.
2. Test in 30 seconds: on first launch, swipe through the three welcome pages (or tap Skip), pick any school in the list (search works), pick one or more groups, then confirm. The timetable appears on the calendar tab.
3. Alternative import: in the school list, tap "I can't find my school", type any institution name, skip the programme step, tap Next on the intranet and export guide steps and, on Import timetable, paste any public .ics link (for example a public holiday calendar feed). The same screen offers Scan QR code.
4. Camera: used only by Scan QR code, to read the link of a calendar QR code. The image is neither saved nor sent. Denying the permission keeps the paste-a-link option.
5. Personal events: tap the add button on the calendar to create an event; Settings → Personal events lists them. When our server allows it, the form also has a Repeat line, to make an event come back every day, week, month or year. Until then the line is absent, except on an event that repeats already, which can still be changed. They are stored on the device only.
6. Checklists: open any class, add checklist items and tick them.
7. Hidden events: open a class and tap Hide; Settings → Hidden events lists them and lets you show them again.
8. Notifications: the app asks for permission and works without it. With permission, the device's push token is sent to TimeCalendar's server so it can notify about timetable changes. Activity lists recent changes either way.
9. Contact form: optional, from Settings. It asks for an email address only so the developer can reply.
10. Data from version 3: on the first launch after the update, the app carries over the calendars, personal events and settings of version 3 found on the device and sends a technical report about that migration, with calendar identifiers. A second report follows only if a later check finds a problem. A fresh install has nothing to carry over.
11. Updates: JavaScript fixes arrive over the air from TimeCalendar's own update server, code-signed, within the reviewed feature set. Native changes go through store review.
12. Permissions requested: notifications and camera (QR code only). No location, contacts, photos, microphone or tracking permission.
13. Help: https://timecalendar.app/support/en. Privacy policy: https://timecalendar.app/privacy-policy/en. Contact: hello@timecalendar.app.
