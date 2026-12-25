# App Store privacy label

Answers for App Store Connect → App Privacy, written from the code of TimeCalendar 4, the iOS privacy manifest (`iosPrivacyManifests(false)` in `app.config.ts`) and the privacy policy (https://timecalendar.app/privacy-policy/en). `store.test.ts` checks that the headings, the `Linked:` and the `Purposes:` lines below match the manifest's `NSPrivacyCollectedDataTypes` exactly.

- Do you or your third-party partners collect data from this app: Yes.
- Data used to track you: No. There is no account, no advertising SDK, no third-party usage analytics SDK, and no App Tracking Transparency prompt. The manifest says `NSPrivacyTracking: false`.
- Every type below: collected, not used for tracking. `Linked:` says whether it is linked to the user's identity. A contact message is, because it carries the address of the user, and so is what carries the same calendar identifiers as that message. Only crash data is not.
- Not collected: name, phone number, physical address, location, contacts, photos or videos, audio, health, financial info, browsing history, search history, purchases, user ID, sensitive info, product interaction, performance data. Personal events, checklists and hidden events stay on the device and never reach the developer, so Apple does not count them as collected.

## Identifiers → Device ID

The Firebase Cloud Messaging token of the device, generated and sent to the TimeCalendar server with the notification settings, the language, the time zone and the calendar identifiers only after the user allows notifications, so the server can notify about timetable changes (and deleted from both server and device, the next time the app is open and online, if notifications are disabled or permission is revoked). The app has no account, but a contact message carries the same calendar identifiers, next to the address of the user.

Linked: Yes

Purposes: App Functionality

## Diagnostics → Crash Data

Crash and error reports sent to Firebase Crashlytics: device model, operating system and app versions, the error and its stack, and string-only technical context. No user identifier is set.

Linked: No

Purposes: App Functionality

## Contact Info → Email Address

The email address the user types in the optional contact form so the developer can reply. Collected only when the user sends a message.

Linked: Yes

Purposes: App Functionality

## User Content → Other User Content

The calendars the user adds: the link, the name and the school of each one. Our servers keep them to refresh the timetable. A link can contain a personal identifier that the school gave to the student. Linked because a contact message carries the identifiers of these calendars.

Linked: Yes

Purposes: App Functionality

## User Content → Customer Support

The message of the optional contact form, sent with the calendar identifiers, a device description (model, operating system, app version) and, when the user reports a failed import, the calendar link, and the school and the programme if they are known. A feedback tool of a separate company keeps the message, with the address and a name made from it, and an AI analyses its text. For a failed import, the tool receives the site name and a reference where possible, and not the full link.

Linked: Yes

Purposes: App Functionality

## Diagnostics → Other Diagnostic Data

The version 3 → version 4 migration report: counts of items carried over or skipped per category, duration, outcome, platform, app and operating system versions and calendar identifiers. It holds no event content, no name and no email address. A later check that finds a problem sends a second report, without calendar identifiers. Linked because a contact message carries the same calendar identifiers, next to the address of the user.

Linked: Yes

Purposes: App Functionality
