# Age rating and compliance answers

## Apple age rating

Answers for App Store Connect → Age Rating. Expected rating: 4+. Apple's updated age rating questionnaire (ratings 4+, 9+, 13+, 16+ and 18+) is mandatory for every app update submitted from 2027-01-12: answer the new questions when the console shows them.

Content descriptors, each answered None:

- Cartoon or fantasy violence, realistic violence, prolonged graphic or sadistic realistic violence, guns or other weapons: None.
- Profanity or crude humor, mature or suggestive themes, horror or fear themes: None.
- Sexual content or nudity, graphic sexual content and nudity: None.
- Alcohol, tobacco or drug use or references: None.
- Simulated gambling, contests: None.
- Medical or treatment information, health or wellness topics: None.

In-app capabilities and controls (the questions added by the updated questionnaire):

- Unrestricted web access: No. Links to a school's site or to an export guide open in the system browser or an in-app browser sheet; the app has no general browser.
- User-generated content: No. Personal events and checklists stay on the device and are never shown to other users.
- Messaging and chat: No. The contact form sends a message to the developer, and no other user sees it. A feedback tool of a separate company keeps it, and an AI analyses its text.
- Social media / sharing between users: No.
- Advertising: No.
- Shared location: No.
- Gambling or loot boxes: No.
- In-app parental controls: No.
- Age assurance: No. The app has no account and does not ask for an age.
- Made for Kids: No. The app is meant for pupils and students; do not enroll it in the Kids category.

## Google Play content rating (IARC)

Play Console → App content → Content rating. Expected result: Everyone (ESRB), PEGI 3, USK 0, 4+ in the other IARC regions.

- Category: Reference, News, or Educational.
- Violence, fear, sexuality, language, controlled substances, crude humor, gambling: No to every question.
- Users can interact or exchange content: No.
- Shares the user's current physical location with other users: No.
- Allows users to purchase digital goods: No.
- Unrestricted internet access (web browser): No.
- Ads: No.

## Target audience and content

Play Console → App content → Target audience and content: 13 and over (13-15, 16-17, 18 and over). The app is not designed for children and does not join the Families program. The store listing does not target children.

## Export compliance

`app.config.ts` sets `ios.config.usesNonExemptEncryption` to `false`, which writes `ITSAppUsesNonExemptEncryption = false` into the Info.plist. That answer holds: the app uses only the encryption the operating system provides (HTTPS/TLS through the system network stack, Firebase's standard TLS). It ships no proprietary or non-standard algorithm, and its local storage (`react-native-mmkv` and SQLite) is not encrypted by the app. No French encryption declaration and no export documentation are needed. If a later change adds app-level encryption (for example MMKV's `encryptionKey`), revisit this answer before the build.

## Advertising

No ads and no advertising identifier: no IDFA request on iPhone and iPad, no use of the advertising ID on Android. Play Console → App content → Ads: "No, my app does not contain ads".

## Content rights

App Store Connect → App Information → Content Rights: "Yes, it contains third-party content, and I have the necessary rights". The app shows timetables that schools publish as public or personal calendar feeds (iCal) that the user chooses to add. The developer holds the rights to the app's own text, icon and screenshots.

## License agreement

Apple's standard license agreement applies. No custom agreement.

## Other Play Console declarations

- Government apps: No.
- Financial features: None.
- Health apps: No.
- News app: No.
- Data safety: see `data-safety.md`.
- Account deletion: not applicable, the app has no account (see `data-safety.md`).

## The owner's answers

These are the owner's to enter in each console and are not settled here:

- Trader status (EU Digital Services Act). Apple: App Store Connect → Business → trader status. Google: Play Console → Settings → Developer account → trader status. TimeCalendar is free, has no ads and no purchases: whether the developer acts as a trader is a legal choice for the owner. A trader must publish an address, phone number and email on the EU listings.
- Contact details shown on the listings (email, phone, address) and the App Store's App Review contact.
- Pricing and availability (free, every country where v3 is available).
