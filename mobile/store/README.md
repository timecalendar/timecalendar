# Store listings, review notes and compliance answers

What the App Store and Google Play ask for as text, ready to paste at submission of TimeCalendar 4.0.0. Nothing here is submitted by itself: you enter it in each console. `store.test.ts` checks the field lengths, the words each store forbids, the public URLs against the routes of `web/`, the review notes, the privacy label against the app's privacy manifest and that this list is complete. Run it from `mobile/`: `pnpm exec jest --runInBand store/store.test.ts`.

## Files

| File                        | Console and field                                                                                       |
| --------------------------- | ------------------------------------------------------------------------------------------------------- |
| `app-store/en-US.md`        | App Store Connect, English (U.S.) localization and App Information: one `##` heading per field          |
| `app-store/fr-FR.md`        | App Store Connect, French (France) localization                                                         |
| `google-play/en-US.md`      | Play Console → Grow → Main store listing, English (United States), and the 4.0.0 release notes          |
| `google-play/fr-FR.md`      | Play Console → Main store listing, French (France), and the 4.0.0 release notes                         |
| `review-notes.md`           | App Store Connect → App Review Information → Notes, and Play Console → App content → App access         |
| `app-privacy.md`            | App Store Connect → App Privacy                                                                         |
| `data-safety.md`            | Play Console → App content → Data safety (and Advertising ID)                                           |
| `ratings-and-compliance.md` | Age rating, IARC content rating, target audience, export compliance, ads, content rights, trader status |
| `store.test.ts`             | The Jest checks above                                                                                   |

## Public pages

The listings link these `web/` routes, served at https://timecalendar.app. `store.test.ts` fails if a route is missing.

- Privacy policy, French: https://timecalendar.app/privacy-policy (`web/app/privacy-policy/page.tsx`)
- Privacy policy, English: https://timecalendar.app/privacy-policy/en (`web/app/privacy-policy/en/page.tsx`)
- Support URL: the Contact section of the privacy policy (`#contact`), which gives hello@timecalendar.app
- Marketing URL and website: https://timecalendar.app

The app's About screen opens the French privacy policy. Keep the privacy policy, `app-privacy.md` and `data-safety.md` describing the same data: a change to what the app collects changes all three in the same pull request.

## Updating App Store Connect

1. Open the app, then the 4.0.0 version. For each localization (English (U.S.), French), paste `Promotional text`, `Description`, `Keywords`, `What's New`, `Support URL` and `Marketing URL` from `app-store/<locale>.md`.
2. App Information: paste `Name`, `Subtitle` and `Privacy policy URL` per localization. Set the categories (Education, then Productivity), the content rights and the age rating from `ratings-and-compliance.md`.
3. App Privacy: answer from `app-privacy.md`, then publish the answers.
4. App Review Information: turn Sign-in required off and paste the Notes of `review-notes.md`. Copyright goes in the version's General section.
5. Export compliance is pre-answered by the build (`ITSAppUsesNonExemptEncryption = false`): no prompt appears.

## Updating Google Play Console

1. Grow → Store presence → Main store listing: paste `App name`, `Short description` and `Full description` per language from `google-play/<locale>.md`.
2. Settings → Store settings: category Education, email and website from the same files. App content → Privacy policy: the `Privacy policy URL`.
3. App content: App access (review notes), Ads, Content rating, Target audience, Data safety, Advertising ID, Government apps, Financial features and Health from `data-safety.md` and `ratings-and-compliance.md`.
4. When the 4.0.0 release is created, paste `Release notes` per language.

## Open points

- **Screenshots and graphics.** This folder has no screenshots, Play icon or feature graphic yet. Capture them from a production-like build (iPhone 6.9", iPad 13" since `supportsTablet` is on, and Android phone), add them here, list them in this README and extend `store.test.ts` with their sizes as Cotto's kit does.
- **Privacy manifest.** `app-privacy.md` must list the same data types and purposes as `IOS_PRIVACY_MANIFESTS` in `app.config.ts`; `store.test.ts` fails otherwise. Change both, and `data-safety.md` and the privacy policy, in the same pull request.
- **Support page.** The Support URL points at the privacy policy's Contact section. A dedicated `/support` page on `web/` would read better for reviewers and users.
- **Trader status.** The owner decides whether to declare trader status in each console (see `ratings-and-compliance.md`).
- **Firebase Analytics retention.** The privacy policy gives no retention for Analytics events. Check the retention set in the Firebase project (Analytics → Data settings) and add it to the policy if you want a number there.
