# App Store privacy label, with the optional account

Answers for App Store Connect → App Privacy, from the day `ACCOUNT_TEXTS_DATE` is set (`README.md`). Until then, `../app-privacy.md` applies. Written from the iOS privacy manifest (`iosPrivacyManifests(true)` in `app.config.ts`) and the privacy policy (https://timecalendar.app/privacy-policy/en). `store.test.ts` checks that the headings, the `Linked:` and the `Purposes:` lines below match the manifest's `NSPrivacyCollectedDataTypes` exactly.

- Do you or your third-party partners collect data from this app: Yes.
- Data used to track you: No. There is no advertising SDK, no third-party usage analytics SDK, and no App Tracking Transparency prompt. The manifest says `NSPrivacyTracking: false`.
- Every type below: collected, not used for tracking. The `Linked:` line says whether it is linked to the user's identity: what the account holds is, and so is what carries the identifiers of its calendars; crash data is not.
- Apple has no "optional" answer: a type collected only from students who create an account is declared for the app.
- Not collected: name, phone number, physical address, location, contacts, photos or videos, audio, health, financial info, browsing history, search history, purchases, sensitive info, product interaction, performance data.

## Identifiers → Device ID

The Firebase Cloud Messaging token of the device, generated and sent to the TimeCalendar server with the notification settings and the calendar identifiers only after the user allows notifications, so the server can notify about timetable changes (and deleted from both server and device if notifications are disabled or permission is revoked). The token belongs to the installation and is not stored in the account, but it is stored with calendar identifiers that the account also holds.

Linked: Yes

Purposes: App Functionality

## Diagnostics → Crash Data

Crash and error reports sent to Firebase Crashlytics: device model, operating system and app versions, the error and its stack, and string-only technical context. No user identifier is set (`store.test.ts` checks it).

Linked: No

Purposes: App Functionality

## Contact Info → Email Address

The email address of the optional account, used to sign in and to write to the student about the account. Also the address the user types in the optional contact form so the developer can reply.

Linked: Yes

Purposes: App Functionality

## Identifiers → User ID

The random identifier of the optional account, and the identifier of the sign-in method. Collected only when the student creates an account.

Linked: Yes

Purposes: App Functionality

## User Content → Other User Content

What the student saves in the optional account: calendars and their names, subject names, colours and notes, hidden events, personal events, tasks and marked exams. Without an account, all of this stays on the device, except the name and link of a calendar, which our servers need to refresh it.

Linked: Yes

Purposes: App Functionality

## User Content → Customer Support

The message of the optional contact form, sent with the calendar identifiers, a device description (model, operating system, app version) and, when the user reports a failed import, the calendar link, the school and the programme. A feedback tool of a separate company keeps the message, and an AI analyses its text.

Linked: Yes

Purposes: App Functionality

## Diagnostics → Other Diagnostic Data

The one-time version 3 → version 4 migration report: counts of items carried over or skipped per category, duration, outcome, platform, app and operating system versions and calendar identifiers. It holds no event content, no name and no email address.

Linked: Yes

Purposes: App Functionality
