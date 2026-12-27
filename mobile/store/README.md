# Store listings, graphics, review notes and compliance answers

What the App Store and Google Play ask for as text or an image, ready to paste or upload at submission of TimeCalendar 4.0.0. Nothing here is submitted by itself: you enter it in each console. `store.test.ts` checks the field lengths, the words each store forbids, the public URLs against the routes of `web/`, the support pages, the review notes, the privacy label against the app's privacy manifest, the size and format of every image and that this list is complete. Run it from `mobile/`: `pnpm exec jest --runInBand store/store.test.ts`.

## Files

| File                                     | Console and field                                                                                       |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `app-store/en-US.md`                     | App Store Connect, English (U.S.) localization and App Information: one `##` heading per field          |
| `app-store/fr-FR.md`                     | App Store Connect, French (France) localization                                                         |
| `google-play/en-US.md`                   | Play Console → Grow → Main store listing, English (United States), and the 4.0.0 release notes          |
| `google-play/fr-FR.md`                   | Play Console → Main store listing, French (France), and the 4.0.0 release notes                         |
| `review-notes.md`                        | App Store Connect → App Review Information → Notes, and Play Console → App content → App access         |
| `app-privacy.md`                         | App Store Connect → App Privacy                                                                         |
| `data-safety.md`                         | Play Console → App content → Data safety (and Advertising ID)                                           |
| `ratings-and-compliance.md`              | Age rating, IARC content rating, target audience, export compliance, ads, content rights, trader status |
| `with-account/app-privacy.md`            | App Privacy, with the optional account                                                                  |
| `with-account/data-safety.md`            | Data safety, with the optional account                                                                  |
| `with-account/review-notes.md`           | Review notes and App access, with the optional account                                                  |
| `with-account/ratings-and-compliance.md` | The two compliance answers that change with the optional account                                        |
| `with-account/listings.md`               | The two lines of each description that change with the optional account                                 |
| `graphics/play-icon-512.png`             | Play Console → Main store listing → App icon: 512 × 512, opaque, from `assets/images/icon.png`          |
| `graphics/feature-graphic.png`           | Play Console → Main store listing → Feature graphic: 1024 × 500, opaque, one image for both languages   |
| `scripts/render-store-graphics.mjs`      | Draws the two graphics and frames every raw screenshot capture                                          |
| `scripts/png.mjs`                        | The PNG reader and writer the render script uses (no image package needed)                              |
| `scripts/chrome.mjs`                     | Draws an HTML page into a PNG with headless Chromium, for the feature graphic and the brand images      |
| `scripts/capture-screenshot.sh`          | Saves a simulator or Android screen as a raw capture, with a clean status bar                           |
| `store.test.ts`                          | The Jest checks above                                                                                   |

## With the optional account

The files outside `with-account/` describe the app without an account: use them while `ACCOUNT_TEXTS_DATE` is empty (`client-core/src/published-texts/index.ts`). From the day it is set, use the files of `with-account/` in their place. `docs/projects/cloud-sync/published-texts.md` says what makes each answer true and what to check before setting the date.

The day it is set, in this order:

1. The website shows the new privacy policy and the support answers. https://timecalendar.app/account-deletion opens.
2. Play Console → App content: Data safety with the account deletion URL, and App access with the review account. Google's form covers closed tests, so do this before the first closed test with accounts.
3. A new store build of each platform: the date changes the iOS privacy manifest, so the build fingerprint of both platforms, and older builds stop receiving updates over the air.
4. App Store Connect: App Privacy, the age rating answer, the Notes, and Sign-in required on with the review account. Then submit the new build.
5. Both stores: replace the two lines of `with-account/listings.md` in each description.

Once every build in the stores can sign in, move these files over the older ones and delete the folder.

## With repeating events

The form of a new event, or of one that shows once, has the line "Repeat" only while the server offers it (`repeat.offered` in the client configuration). An event that repeats already always has it. The switch is closed today, so no listing speaks of it, and neither does "What's new" in the app. The review notes say that the line exists and that the server opens it, because Apple refuses hidden features (App Review Guidelines, 2.3.1). That stays true once it is open.

With the first release after it opens, add this line to What's New (App Store) and to the release notes (Google Play):

- English: • Repeat your own events: every week, every month, or on the days you choose
- French: • Répétez vos événements : chaque semaine, chaque mois ou les jours de votre choix

## Public pages

The listings link these `web/` routes, served at https://timecalendar.app. `store.test.ts` fails if a route is missing.

- Privacy policy, French: https://timecalendar.app/privacy-policy (`web/app/privacy-policy/page.tsx`)
- Privacy policy, English: https://timecalendar.app/privacy-policy/en (`web/app/privacy-policy/en/page.tsx`)
- Support, French: https://timecalendar.app/support (`web/app/support/page.tsx`), the App Store Support URL of the French localization
- Support, English: https://timecalendar.app/support/en (`web/app/support/en/page.tsx`), the App Store Support URL of the English localization
- The Play listing has no support URL field: each full description ends on the support page of its language, and the review notes link the English one. Both pages give hello@timecalendar.app, the GitHub issue tracker and the privacy policy of their language.
- Marketing URL and website: https://timecalendar.app

The app's About screen opens the French privacy policy for French users and the English one otherwise. Keep the privacy policy, `app-privacy.md` and `data-safety.md` describing the same data: a change to what the app collects changes all three in the same pull request.

## Updating App Store Connect

1. Open the app, then the 4.0.0 version. For each localization (English (U.S.), French), paste `Promotional text`, `Description`, `Keywords`, `What's New`, `Support URL` and `Marketing URL` from `app-store/<locale>.md`.
2. App Information: paste `Name`, `Subtitle` and `Privacy policy URL` per localization. Set the categories (Education, then Productivity), the content rights and the age rating from `ratings-and-compliance.md`.
3. App Privacy: answer from `app-privacy.md`, then publish the answers.
4. App Review Information: turn Sign-in required off (on, with the review account, once `with-account/` applies) and paste the Notes of `review-notes.md`. Copyright goes in the version's General section.
5. Export compliance is pre-answered by the build (`ITSAppUsesNonExemptEncryption = false`): no prompt appears.

## Updating Google Play Console

1. Grow → Store presence → Main store listing: paste `App name`, `Short description` and `Full description` per language from `google-play/<locale>.md`.
2. Settings → Store settings: category Education, email and website from the same files. App content → Privacy policy: the `Privacy policy URL`.
3. App content: App access (review notes), Ads, Content rating, Target audience, Data safety, Advertising ID, Government apps, Financial features and Health from `data-safety.md` and `ratings-and-compliance.md`.
4. When the 4.0.0 release is created, paste `Release notes` per language.

## Graphics and screenshots

The Play icon and the feature graphic are committed. Redraw them after a change to the app icon or the brand logo (both drawn by `node scripts/render-brand-assets.mjs`): `node store/scripts/render-store-graphics.mjs graphics` from `mobile/`. The feature graphic is drawn by headless Chromium in the website's typeface, Plus Jakarta Sans, read from the `web/` dependencies (run `pnpm install` at the repository root first); the script finds Chrome, Chromium or Playwright's `chrome-headless-shell`, or takes the binary in `CHROME`. The App Store takes no icon or graphic here: it reads the icon from the build.

Screenshots are not captured yet: they wait for the UI work on the calendar and the tabs to land. Capture them from a production-like build (release build of the `production` variant, signed in to nothing, a real school's timetable on a week with classes). Three device sets, each in English and French:

| Set     | Raw capture (`screenshots/raw/`) | Framed for upload (`screenshots/`) | Size                                                  | Count |
| ------- | -------------------------------- | ---------------------------------- | ----------------------------------------------------- | ----- |
| iPhone  | `iphone/<en\|fr>/NN-name.png`    | `app-store/<locale>/iphone-6.9/`   | 1320 × 2868 (6.9", iPhone 16/17 Pro Max simulator)    | 1–10  |
| iPad    | `ipad/<en\|fr>/NN-name.png`      | `app-store/<locale>/ipad-13/`      | 2064 × 2752 (13", iPad Pro 13-inch simulator)         | 1–10  |
| Android | `android/<en\|fr>/NN-name.png`   | `google-play/<locale>/phone/`      | the capture, width padded to Google's 2:1 ratio limit | 2–8   |

Suggested shots, the same names in every set: `01-week` (the week view), `02-day` (a day with several classes), `03-event` (a class's details with a checklist), `04-activity` (recent changes), `05-import` (school list or Import timetable with Scan QR code).

1. Boot the simulator or connect the phone, set the app's language in **Settings → Appearance & language**, and open the screen.
2. `sh store/scripts/capture-screenshot.sh <iphone|ipad|android> <en|fr> <NN-name>` from `mobile/`. It sets the status bar to 9:41 with full battery and signal (`xcrun simctl status_bar`, Android demo mode) and saves the raw capture.
3. When every capture is taken: `node store/scripts/render-store-graphics.mjs screenshots`. It fits each capture into its set's size on the capture's own top-left colour, writes opaque RGB PNGs and removes framed images whose capture is gone. Safe to run again.
4. `pnpm exec jest --runInBand store/store.test.ts`. The screenshot checks activate per set as soon as one capture exists: both languages must have the same names, the count must fit the console, and every framed image must have its set's size with no alpha channel.

Commit the raw captures with the framed images, so a later change to the framing redraws them without recapturing.

## Open points

- **Screenshots.** Capture and frame them once the UI work lands (see above). Until then the screenshot checks pass with nothing to check.
- **Privacy manifest.** `app-privacy.md` must list the same data types and purposes as `iosPrivacyManifests` in `app.config.ts`, in both states; `store.test.ts` fails otherwise. Change both, and `data-safety.md` and the privacy policy, in the same pull request.
- **Trader status.** The owner decides whether to declare trader status in each console (see `ratings-and-compliance.md`).
