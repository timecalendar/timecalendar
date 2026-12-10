# App Store privacy label

Answers for App Store Connect → App Privacy, written from the code of TimeCalendar 4, the iOS privacy manifest (`IOS_PRIVACY_MANIFESTS` in `app.config.ts`) and the privacy policy (https://timecalendar.app/privacy-policy/en). `store.test.ts` checks that the headings and the `Purposes:` lines below match the manifest's `NSPrivacyCollectedDataTypes` exactly.

- Do you or your third-party partners collect data from this app: Yes.
- Data used to track you: No. There is no account, no advertising SDK, no App Tracking Transparency prompt, and Firebase Analytics runs with Advertising ID collection and ad personalization off (`firebase.json`). The manifest says `NSPrivacyTracking: false`.
- Every type below: collected, not linked to the user's identity, not used for tracking.
- Not collected: name, phone number, physical address, location, contacts, photos or videos, audio, health, financial info, browsing history, search history, purchases, user ID, sensitive info. Personal events, checklists, hidden events and preferences stay on the device and never reach the developer, so Apple does not count them as collected.

## Identifiers → Device ID

The Firebase Cloud Messaging token of the device, sent to the TimeCalendar server with the notification settings and the calendar identifiers so the server can notify about timetable changes (sent only after the user allows notifications), and the random Firebase app instance identifier that Analytics uses to count installs. Not linked: the app has no account.

Purposes: App Functionality, Analytics

## Diagnostics → Crash Data

Crash and error reports sent to Firebase Crashlytics: device model, operating system and app versions, the error and its stack, and string-only technical context. No user identifier is set. Not linked.

Purposes: App Functionality, Analytics

## Diagnostics → Performance Data

App performance measurements Firebase Analytics records with its events (for example session and engagement durations). Not linked.

Purposes: Analytics

## Usage Data → Product Interaction

Screen views and feature events sent to Firebase Analytics (for example the export guide steps), without the advertising identifier and without a user identifier. Not linked, not used for tracking.

Purposes: Analytics

## Contact Info → Email Address

The email address the user types in the optional contact form so the developer can reply. Collected only when the user sends a message. Not linked: it is not attached to any account.

Purposes: App Functionality

## User Content → Customer Support

The message of the optional contact form, sent with the calendar identifiers, a device description (model, operating system, app version) and, when the user reports a failed import, the calendar link and the school name. Not linked.

Purposes: App Functionality

## Diagnostics → Other Diagnostic Data

The one-time version 3 → version 4 migration report: counts of items carried over or skipped per category, duration, outcome, platform, app and operating system versions and calendar identifiers. It holds no event content, no name and no email address. Not linked.

Purposes: App Functionality
