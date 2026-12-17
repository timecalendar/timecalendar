# Google Play Data safety

Answers for Play Console → App content → Data safety, written from the code of TimeCalendar 4 and the privacy policy (https://timecalendar.app/privacy-policy/en). They follow Google's help page https://support.google.com/googleplay/android-developer/answer/10787469. Keep them in step with `app-privacy.md`: both describe the same data.

## Overview

- Does your app collect or share any of the required user data types: Yes.
- Is all of the user data collected by your app encrypted in transit: Yes. The app talks to the TimeCalendar API and to Firebase over HTTPS only (the production build has no cleartext exception).
- Which of the following methods of account creation does your app support: None. The app has no account and no sign-in, so Google's account deletion requirement does not apply and no account deletion URL is entered.
- Do you provide a way for users to request that their data is deleted: Yes. Users write to hello@timecalendar.app about their notification token, their synced calendar link or a message they sent; they can also remove calendars in the app (which deletes them from our servers), turn notifications off (which deletes the token from both server and device), or uninstall the app, which removes everything stored on the device.

## Sharing

TimeCalendar shares no data with third parties in Google's sense. Google's help page says that transferring user data to a "service provider" that processes it on behalf of the developer does not need to be disclosed as sharing. Google Firebase (Cloud Messaging, Crashlytics), DigitalOcean (hosting in Frankfurt) and Cloudflare R2 (update delivery) act on the developer's behalf, as the privacy policy lists. Every type below is therefore collected and not shared.

## Data types

For each type: collected, not shared, not processed ephemerally. "Optional" is Google's "Users can choose whether this data is collected".

### Personal info → Email address

The address typed in the contact form so the developer can reply. Optional: collected only when the user sends a message. Purpose: Developer communications.

### Messages → Other in-app messages

The contact form message, sent with the calendar identifiers, a device description and, for a failed import, the calendar link and school name. Optional. Purpose: Developer communications and App functionality.

### App info and performance → Crash logs

Crash and error reports sent to Firebase Crashlytics. Required. Purposes: App functionality and Analytics. Google counts crash diagnosis as Analytics: "to diagnose and fix bugs or crashes".

### App info and performance → Diagnostics

The one-time version 3 → version 4 migration report: counts per category, duration, outcome, platform, versions and calendar identifiers, with no event content, name or email. Required. Purpose: App functionality.

### Device or other IDs → Device or other IDs

The Firebase Cloud Messaging token of the device, generated and sent to the TimeCalendar server with the notification settings and calendar identifiers only after the user allows notifications (and deleted from both server and device if notifications are disabled or permission is revoked). Optional: collected only when the user enables notifications. Purpose: App functionality.

## Not collected

- Name, user IDs, phone number, address: the app has no account.
- Location: the app asks for no location permission.
- Contacts, calendar of the device, photos and videos, audio, files and docs: not read. The camera is used only to read a QR code; the image is neither saved nor sent.
- App activity (app interactions, in-app search history, installed apps, other user-generated content, other actions): not collected. The app does not include any third-party usage analytics SDK.
- Financial info, health and fitness, web browsing: not collected.
- Personal events, checklists, hidden events and preferences: stored on the device only, never sent, so not collected in Google's sense.

## Advertising ID

Play Console → App content → Advertising ID: "No". The app bundles no advertising or usage analytics SDK, and `app.config.ts` removes the `com.google.android.gms.permission.AD_ID` permission from the merged Android manifest (`android.blockedPermissions`).
