# Google Play Data safety, with the optional account

Answers for Play Console → App content → Data safety, from the day `ACCOUNT_TEXTS_DATE` is set (`README.md`). Until then, `../data-safety.md` applies. Written from the privacy policy (https://timecalendar.app/privacy-policy/en). They follow Google's help page https://support.google.com/googleplay/android-developer/answer/10787469. Keep them in step with `app-privacy.md`: both describe the same data.

## Overview

- Does your app collect or share any of the required user data types: Yes.
- Is all of the user data collected by your app encrypted in transit: Yes. The app talks to the TimeCalendar API and to Firebase over HTTPS only (the production build has no cleartext exception).
- Which of the following methods of account creation does your app support: the account is optional. It is created with an email address and a password, with Google, or with Apple. Tick the console's answers for a username and password, and for OAuth.
- Account deletion URL: https://timecalendar.app/account-deletion. The page works without the app. In the app: Settings → Account and sync → Delete my account.
- Do you provide a way for users to request that their data is deleted: Yes. With an account, the student deletes it, with everything in it, in the app or on the page above. Our copy of the timetable (link, name and classes) is deleted after a year without use if no other account holds it, or sooner when the student writes to us before deleting the account, or from the contact form of an app that still has the calendar. Without an account, they write to us from the contact form about a calendar they added, and to hello@timecalendar.app about a message they sent. They can also turn notifications off, which deletes the token from both server and device, the next time the app is open and online. Uninstalling the app removes what is stored on the device; it does not delete the account.

## Sharing

Google's help page says that transferring user data to a "service provider" that processes it on behalf of the developer does not need to be disclosed as sharing. Google Firebase (Cloud Messaging, Crashlytics), DigitalOcean (hosting in Frankfurt), Cloudflare (protection of the site and the server, update delivery) and Amazon Web Services (account emails) act on the developer's behalf, as the privacy policy lists. What only they receive is therefore collected and not shared.

Two types are shared: "Email address" and "Other in-app messages", for Developer communications and App functionality. The feedback tool that keeps the contact messages is published by a separate company, and it gives the text of a message to AI providers. No confirmed agreement makes them service providers yet, so the exemption does not cover them. An address is shared only when the user sends a message.

## Data types

For each type: collected, not processed ephemerally, and not shared unless it says so. "Optional" is Google's "Users can choose whether this data is collected".

### Personal info → Email address

The address typed in the contact form so the developer can reply. It is also the address of the students who sign in: our sign-in service keeps it from the sign-in on, before they confirm the account. Shared, when it comes from the contact form: see "Sharing". Optional: collected only when the user sends a message or signs in. Purposes: Account management, App functionality and Developer communications.

### Personal info → User IDs

The identifier of the sign-in method, collected from the sign-in on, before the student confirms the account. Then the random identifier of the account, once it is created. Optional: collected only when the student signs in. Purposes: Account management and App functionality.

### Messages → Other in-app messages

The contact form message, sent with the calendar identifiers and a device description. For a failed import, also the calendar link, and the school and the programme if they are known. That link stays on our server; the feedback tool receives only the site name and a reference, where possible. The tool receives the message, so also a link pasted in it, with the address and a name made from it. The tool has an AI analyse the text. Shared: see "Sharing". Optional. Purpose: Developer communications and App functionality.

### Calendar → Calendar events

The personal events the student saves in their account, with their notes and places. Optional: without an account they stay on the device. Purpose: App functionality.

### App activity → Other user-generated content

The rest of what the student saves in their account: calendars and their names, subject names, colours and notes, tasks, hidden events and marked exams. Without an account it stays on the device, except the link, the name and the school of each calendar: our servers keep them for everyone, to refresh the timetable. A link can contain a personal identifier that the school gave to the student. Required: the app shows nothing without a calendar. Purpose: App functionality.

### App info and performance → Crash logs

Crash and error reports sent to Firebase Crashlytics. Required. Purposes: App functionality and Analytics. Google counts crash diagnosis as Analytics: "to diagnose and fix bugs or crashes".

### App info and performance → Diagnostics

The version 3 → version 4 migration report: counts per category, duration, outcome, platform, versions and calendar identifiers, with no event content, name or email. A later check that finds a problem sends a second report, without calendar identifiers. Required. Purpose: App functionality.

### Device or other IDs → Device or other IDs

The Firebase Cloud Messaging token of the device, generated and sent to the TimeCalendar server with the notification settings, the language, the time zone and the calendar identifiers only after the user allows notifications (and deleted from both server and device, the next time the app is open and online, if notifications are disabled or permission is revoked); and the Crashlytics installation UUID / Firebase installation ID generated by Firebase Crashlytics and the Firebase Installations SDK for crash reporting. Required (Crashlytics runs on every install). Purposes: App functionality and Analytics.

## Not collected

- Name, phone number, address: the account asks for an email address only.
- Location: the app asks for no location permission.
- Contacts, calendar of the device, photos and videos, audio, files and docs: not read. The camera is used only to read a QR code; the image is neither saved nor sent.
- App interactions, in-app search history, installed apps: not collected. The app does not include any third-party usage analytics SDK.
- Financial info, health and fitness, web browsing: not collected.

## Advertising ID

Play Console → App content → Advertising ID: "No". The app bundles no advertising or usage analytics SDK, and `app.config.ts` removes the `com.google.android.gms.permission.AD_ID` permission from the merged Android manifest (`android.blockedPermissions`).
