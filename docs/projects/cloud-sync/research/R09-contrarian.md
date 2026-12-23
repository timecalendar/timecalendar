# R09: the case against cloud sync, and the case for a much smaller one

Lens: contrarian. Date of all web checks: 2026-12-23. Code: origin/main at 02f4ed27.
Labels: **[O]** observed in code or a source, **[I]** my inference, **[?]** not checked.

## Summary

1. Nobody has asked for this in public. I read 37 public voices (31 store reviews, 6 GitHub issues): none asks for sync, an account, a backup or a phone change. One praises the absence of an account.
2. Nobody can have asked yet, either: v4 is not in production and the web calendar is 12 days old. This is absence of evidence, not evidence of absence.
3. Phone replacement is a weak reason to build. Same-OS is covered by OS backup, and iOS and Android can now move third-party app data between each other, with no account and no server.
4. The honest reason to build is **phone plus laptop**: 92% of French 18 to 24 year olds own a computer. Web parity without sync would create a second, separate set of edits.
5. An account that is never promoted will be found by few students. Its duties (deletion, store forms, privacy text, support, Keycloak upgrades) are the same for 50 users as for 50,000.
6. Coding agents make the build cheap. The cost that matters is permanent: every provider, promise and stored personal event has to be looked after by one owner.
7. Today, removing a calendar on one device hard-deletes it on the server for every holder of its token. Any two-device design, even a QR transfer, must fix that first.
8. Weakest premise: that enough students have personal edits worth carrying **and** will find an option nobody mentions. The v4 migration report measures the first half for free.
9. Smallest version that deserves "seamless": one sign-in method, one small set of synced items, pull on open, push on change, newest edit wins, one-click deletion. No Google, no Apple, no history, no conflict screen.
10. Order: ship v4, fix calendar removal, turn on the OS transfer, build web parity, measure, then build the small account. Kill or freeze it on the numbers in section 9.

## 1. Recommendations, ranked by confidence

| # | Recommendation | Confidence | Why |
|---|---|---|---|
| 1 | Do not start account work until v4 has been in both stores for at least 8 weeks | High | No v4 user exists; the migration report will size the need for free (section 5) |
| 2 | Before anything lets two devices hold one calendar, change what "remove calendar" does on the server | High | It is a hard delete for every holder today (section 3.4) |
| 3 | Enable the iOS and Android cross-platform transfer as its own small ticket, outside this project | High on value per cost, medium on effort | It covers the one phone-change case OS backup misses |
| 4 | Launch with one sign-in method. Leave Google and Apple out of the first version | Medium-high | Google brings Apple with it; Apple brings a community Keycloak plugin, a six-month secret and revocation duties |
| 5 | Sync a small set of items per user, newest edit wins per item, no real-time, no conflict screen | Medium-high | One person rarely edits the same item on two devices within minutes; the owner ruled out real-time |
| 6 | Deliver web parity before sync, and build it on the same item shapes sync will use | Medium | It has value alone, and it creates the need that sync then answers |
| 7 | Replace a "reversible first merge" with: combine both sides, deduplicate calendars by feed address, delete nothing | Medium | Union loses nothing; the worst result is a duplicate the student can remove |
| 8 | Make that one method email and password from Keycloak core, with a passkey offered afterwards | Medium | A one-time code by email would be nicer for students, but it needs a community plugin on an instance other apps share |
| 9 | Write the kill criteria into the project brief now | Medium-high | They are easy to agree before the code exists and hard after |

## 2. The strongest honest case against the project

### 2.1 No one is asking

**[O]** I read every review the public store pages embed on 2026-12-23, plus all user-filed issues on the live repository.

| Source | Voices | What they are about |
|---|---|---|
| [Google Play](https://play.google.com/store/apps/details?id=fr.samuelprak.timecalendar) | 20 (2019 to Oct 2026) | 14 import, refresh or notification reliability; 3 colours; 1 widget; 1 missing school; 1 plain praise |
| [App Store, France](https://apps.apple.com/fr/app/timecalendar/id1479613630), plus 1 from Belgium | 11 | Widgets, colours and titles, reliability and import, choice of view |
| [GitHub issues](https://github.com/timecalendar/timecalendar/issues) #25, #27, #33, #34, #234, #401 | 6 | All reliability |
| **Total asking for sync, account, backup or phone change** | **0 of 37** | |

Three voices come close and deserve a fair reading:

- An App Store reviewer was happy on iPhone and wanted the app on iPad, where the iCal import failed. This is a real second-device need, but for **calendars**, not edits.
- A Play reviewer (2024-01-28) complained that hidden classes could not be recovered. That is a missing undo, not missing sync.
- A Play reviewer (2024-11-22, 4 stars) listed as an advantage: "Pas de bullsh** à base de connexion à Google ou Outlook, créer un compte etc...".

Limits: these are only the reviews the stores choose to show, from people who chose to write, about v3. The owner's support mailbox may say something different. I did not open it.

The stores rate the live app 3.4 (Play, 229 reviews, 50k+ installs) and 3.54 (App Store France, 129 ratings). **[I]** The complaints behind that are about the timetable being wrong or late. An hour spent there is likely to help more students than an hour spent on accounts.

### 2.2 The people it would serve do not exist yet

- **[O]** "The React Native app is not in production yet" (`mobile/RELEASES.md:3`). The stores still serve v3.1.0 from August 2025.
- **[O]** Exam overrides and subject customization are v4 features. No production student has any.
- **[O]** The web calendar landed on 2026-12-11 (#641). Its workspace "lives in this browser only" (`web/src/modules/calendar/store/workspacePersistence.ts:34`) and has no hidden events, personal events or checklists.
- **[I]** So "synced across phone and web" describes a combination no student has used for more than 12 days, with nothing yet to sync on the web side beyond calendars, subject styles and exam overrides.

### 2.3 Phone replacement is mostly solved without it

How often students change phone:

- **[O]** 60% of the youngest respondents have had their phone for under two years; 14% of 18 to 24 year olds for over three ([CREDOC Baromètre du numérique 2025](https://www.arcep.fr/uploads/tx_gspublication/barometre-du-numerique_edition_2025_RAPPORT_mars2025.pdf), PDF pp. 86-87).
- **[I]** That implies roughly 30% replace a phone in a given year.
- **[O]** Reasons for the last replacement, all ages: partial fault 36%, total failure 27%, pleasure 21%, outdated OS 5%, loss or theft 4% (same source).
- **[O]** In the US, 12% of iPhone buyers came from Android in Q1 2026 ([CIRP via MacRumors](https://www.macrumors.com/2026/07/17/iphone-loyalty-rate-climbs-to-87/)). **[?]** I found no French figure.

What covers each case. Shares are **[I]**, per 1,000 active students per year, using the numbers above and assuming 10 to 15% of replacements change OS. They are rough.

| Case | Students per 1,000 | Covered without an account? |
|---|---|---|
| Same OS, backup on or old phone in hand | most of about 255 to 270 | Yes. iCloud device backup (`mobile/app.config.ts:205`) and Android backup plus device transfer (`mobile/plugins/with-android-backup.js`) |
| Same OS, phone dead or lost, backup off | unknown, part of the above | No. An account would help, if they had made one beforehand |
| OS change, old phone still working | about 20 to 31 | Yes, once the developer enables the new OS transfer (2.4) |
| OS change, old phone dead or lost | about 9 to 14 | No. Only a server copy helps |

The catch in the last row: a student gets that rescue only if they signed in **before** the phone died. With no prompts allowed, few will have. **[I]** At 5% adoption, the last row rescues fewer than one student per 1,000 per year.

### 2.4 iOS and Android now move app data between each other

This is the finding most likely to change the plan. The earlier strategy document does not mention it.

- **[O]** Apple's [AppMigrationKit](https://developer.apple.com/documentation/appmigrationkit) (iOS 26.1+) performs "a one-time transfer of your app's on-device data to or from a device running another platform".
- **[O]** It needs an app extension with one [entitlement](https://developer.apple.com/documentation/bundleresources/entitlements/com.apple.developer.app-migration.data-container-access) whose only valid value is the app's own bundle ID. The page mentions no approval request.
- **[O]** Android 16 QPR2 (API 36.1) adds a [`<cross-platform-transfer platform="ios">`](https://developer.android.com/identity/data/autobackup) section to the same rules file the app already generates.
- **[O]** App Store Connect needs a mapping to the Android package and signing fingerprint, "both in App Store Connect and with Google", and "users must be running iOS 26.3 or later and a version of Android that also supports OS data transfer" ([Apple help](https://developer.apple.com/help/app-store-connect/manage-your-team/set-up-os-data-transfer)).
- **[O]** Apple tells users: "Your third-party app data can be transferred once the developer enables this feature" ([support 126058](https://support.apple.com/en-us/126058)). That page asks for a compatible version of Android 17.
- **[O]** The app does not enable it. The plugin writes only `<cloud-backup>` and `<device-transfer>`.
- **[O]** The app already ships one iOS extension (`mobile/modules/schedule-widget`), so a second target has a precedent.

Where it breaks: old phone dead or lost, older OS versions, unsupported Android makers, or a new phone already set up. Known prior art is thin: a [Flutter plugin](https://github.com/Wreos/app_data_migration) with 0 stars at a development version. **[?]** Untested by me: whether MMKV files can be read across platforms. Export a versioned JSON snapshot instead of raw files, and make import safe to repeat.

### 2.5 An unpromoted account reaches few students

The owner's rule is clear: "we don't even want to push for log in. it should just be an option". I agree with it. It has a price that the plan should state.

- **[O]** I found no primary source on how many people turn on optional sync in a similar app. The nearest figure is Firefox Sync at about 10%, from an old aggregator number divided by a different year's user count. Low confidence.
- **[I]** Firefox promotes its account and is used all day on several devices. A Settings row in a timetable app should land below that. My planning range is **1 to 5% of active students in the first year**.
- **[I]** The comparison with T3 Connect is imperfect. Its users are developers who look for such options. Students open a timetable, look at the next class and leave.

What that means per 1,000 monthly active students:

| Adoption | Students with an account | Who also have personal edits, if half do |
|---|---|---|
| 1% | 10 | 5 |
| 3% | 30 | 15 |
| 5% | 50 | 25 |
| 10% | 100 | 50 |

The real monthly active count is in the owner's Grafana as `timecalendar_active_users` (`server/src/modules/calendar-sync/services/active-users-metrics.service.ts:104`). Multiply it through before deciding. **[?]** I did not query it.

There is one place where being findable is not a nudge: **the web app**. A student who opens the web calendar and wonders where their phone's timetable is has already expressed the need. A plain "Sign in" item in the web menu answers it without promoting anything.

### 2.6 The costs that never end

Agents have made building cheap. Sibling precedents, all **[O]**:

| Precedent | Size |
|---|---|
| The sister app's mobile sign-in and organisation picker, #1056 | Merged one day after its plan; auth feature about 2,000 lines with tests |
| Quest optional sign-in, #166 | 52 files, +1,601 lines |
| Quest account page, #174 | 42 files, +1,331 lines |
| Quest account deletion, #175 | 40 files, +2,105 lines. The real preprod deletion was still unverified |
| Quest login theme, #37 and #42 | +1,938 and +3,263 lines |
| Quest email theme, #40 | 52 files, +9,566 lines |
| Tasks "Account administration" | 19 tickets, 6 decisions, 7 platform PRs |

So "it is too much work to write" is a weak argument, and I do not make it. Running it is the real cost:

| Part | To build | To keep running, for as long as one account exists |
|---|---|---|
| **Keycloak realm** | Small. A Terraform module exists (`platform/terraform/modules/providers/keycloak/app-realm`) | Shared instance: "A change to it reaches every app at once" (`platform/docs/runbooks/lyrolab-keycloak-upgrade.md:3`). Minor upgrades need a dump, a rehearsal and about a minute without sign-in |
| **Login and email theme** | Medium. Quest's was larger than its sign-in code | Two languages, retested at each Keycloak minor |
| **Google** | Small. The module has an optional block (`main.tf:147`), unused by any realm today | Consent screen, client secret, and it triggers Apple's rule 4.8 |
| **Apple** | Medium. Keycloak has no built-in Apple provider | Client secret lives at most six months; tokens must be [revoked on deletion](https://developer.apple.com/documentation/technotes/tn3194-handling-account-deletions-and-revoking-tokens-for-sign-in-with-apple); relay mail needs a registered sender; a [community plugin](https://github.com/klausbetz/apple-identity-provider-keycloak) must match each Keycloak version |
| **Sync protocol** | Medium. The main engineering risk | Every new user-data feature needs a sync decision, a migration, and support for older app versions |
| **Web parity** | Large. The same features are about 4,200 source and 5,500 test lines on mobile | Two implementations of each feature from then on |
| **First merge** | Small if union, large if reversible. The v3 import is a size guide: 1,643 source and 2,144 test lines | Highest chance of "the app ate my events" mail |
| **Account deletion** | Medium | In-app path **and** public web link ([Google Play](https://support.google.com/googleplay/android-developer/answer/13327111)); must cover Keycloak, Postgres and, if used, Apple; must be tested regularly |
| **Support mail** | None | "I can't sign in", "I used the other button and my data is gone", "delete my data". Each needs identity checks the app has never needed |

The Apple plugin risk is concrete. **[O]** Its version 1.18.0, which supports Keycloak 26.7 and later, was released on 2026-11-27. The platform moved to 26.8.2 on 2026-11-11. With Apple sign-in live, that upgrade would have waited 16 days or broken sign-in.

### 2.7 It weakens a promise the product makes everywhere

**[O]** "No account" is stated in the App Store and Play listings in both languages, `mobile/store/data-safety.md:9`, `app-privacy.md:6`, `review-notes.md:7`, and the web privacy policy, home, about, school and support pages. The privacy policy says "Vos événements personnels, checklists, événements masqués et préférences restent sur votre appareil" (`web/src/locales/fr/privacyPolicy.json:14`).

With an account, this becomes "no account needed", and data declared as not linked to a user becomes linked. That is honest and workable, but the simplest claim in the category is lost for every student in order to serve a few.

Two further points:

- **[O]** The policy says data from children under 15 is not knowingly collected (line 120), and Play targets 13+. An email account makes that a practical question. **[?]** I did not check the exact French rules.
- **[I]** Personal events and checklists can hold health, religious or family details. Today a server breach exposes timetables. Afterwards it exposes diaries tied to email addresses.

## 3. The strongest honest case for it

A contrarian report that hides this section would be useless. These are the arguments I could not defeat.

### 3.1 Phone plus laptop is the normal student setup

**[O]** 92% of French 18 to 24 year olds have a personal computer and 42% have several (CREDOC 2025); 56% have a tablet ([2026 edition](https://www.arcep.fr/uploads/tx_gspublication/barometre-du-numerique-edition-2026_RAPPORT.pdf)). No OS backup or transfer feature joins a phone to a browser. Only a server, or a Google-only equivalent, can.

### 3.2 Web parity creates the problem

If the web gains personal events and checklists without sync, a student who adds "dentist, Thursday 14:00" on the laptop will not see it on the phone. That is worse than the web not offering it, because it looks like data loss. **Web parity and sync are one promise.** Shipping parity alone is acceptable only with plain wording that says the data stays in this browser.

### 3.3 Browser storage is fragile

**[O]** The web workspace is a `localStorage` document. **[I]** Clearing site data, private windows or a shared university computer lose it. The web app is the client with the weakest storage and no backup of any kind.

### 3.4 A server bug-in-waiting must be fixed regardless

**[O]** Removing a calendar on the phone records its token and calls the server (`mobile/src/features/calendar-sources/data/user-calendars/actions.ts:40`). The server then "hard-deletes a calendar and all of its stored content, subjects, change logs, and notification subscription links" (`server/src/modules/calendar/controllers/calendar-v1.controller.ts:72`). There is no owner check: the token is enough.

That is safe while one device holds each token. With two devices, from the sync code (`mobile/src/features/calendar/data/sync/sync.ts:90-108`), **[I]**:

- If the other device has several calendars, the removed one comes back missing and its events disappear with no explanation.
- If it was the only calendar, the reply is empty. The code treats that as a broken answer, keeps the old timetable and fails every refresh from then on. The student sees a stale timetable with no way to know why.

The web app removes calendars locally only, so the hazard runs from phone to web and from phone to phone. It applies to QR transfer, to accounts, and to "remove my data from this phone" at sign-out.

### 3.5 Two related server facts

- **[O]** Calendars not accessed for 365 days are deleted (`server/src/config/constants.ts:64`). An account that stores only tokens would restore nothing after a gap year. Store the feed address as well.
- **[O]** Each import creates a new row and token, even for the same feed. A student who imported on both phone and web will have two tokens for one timetable, so the first merge must deduplicate by feed address.

## 4. Cheaper routes

"Value" is my estimate **[I]** of how much of the full project's student value each route gives, where the full project is 100. Phone plus web is worth about 60 of that, OS change 15, a dead or lost phone 10, a second phone or tablet 15.

| Route | Value | Cost | Where it breaks |
|---|---|---|---|
| **A. OS cross-platform transfer** | 10 | Small: rules, one extension, store mapping, real-device tests. No server, no privacy change | Dead phone, old OS, phone already set up. Nothing for web |
| **B. Calendars-only transfer by QR or short link** | 25 | Small. `addCalendarFromToken` exists (`add-from-token.ts:23`) and so does a scanner screen | Needs 3.4 fixed. The token is the key to the calendar, so use a short-lived code. No edits, no later updates |
| **C. Full one-time transfer by QR** | 35 | Medium: a temporary server mailbox plus the merge code. No account | Both devices must be at hand. Copies drift apart afterwards |
| **D. Server snapshot and restore** | 30 | Medium. Needs an identity or a recovery code | Restore overwrites newer edits. Close to the rejected "backup file" idea. OS backup already does most of it |
| **E. Sync calendars only, with an account** | 45 | All of the identity cost, little of the sync cost | Poor ratio: pays the permanent price for the least valuable data |
| **F. One synced document per user** | 65 | Identity plus one table and two endpoints | Newest-wins on a whole document loses edits made offline on two devices. Fine for settings, risky for events and checklists |
| **G. Small set of items, newest wins per item** | 95 | Identity, a few tables or one typed item table, tombstones, a cursor | The recommended target. Clock skew needs a server-assigned order |
| **H. iCloud key-value store** | 5 | Small | Apple devices only; 1 MB and 1,024 keys; Apple says "Don't store personal or sensitive information in the key-value store" ([docs](https://developer.apple.com/documentation/foundation/nsubiquitouskeyvaluestore)) |
| **I. CloudKit** | 15 to 50 | Medium to large; no server of ours | Web and Android go through a web sign-in with an Apple account. That web token lasts 30 minutes, or 2 weeks with "Keep me signed in" ([reference](https://developer.apple.com/library/archive/documentation/DataManagement/Conceptual/CloudKitWebServicesReference/SettingUpWebServices.html)). Android students without an Apple account get nothing |
| **J. Android Block Store** | 2 | Small | 16 entries of 4 KB, restored at device setup, meant for credentials ([docs](https://developer.android.com/identity/block-store)). A detail, not a route |
| **K. Google Drive app folder** | 55 | Medium: Google sign-in on three clients, conflict handling in a file store, no server data | The only vendor route that reaches iOS, Android and web. Needs a Google account; the student can delete the folder; the owner cannot help when it fails. `drive.appdata` is a non-sensitive scope ([docs](https://developers.google.com/workspace/drive/api/guides/api-specific-auth)) |
| **L. Edits belong to the calendar on the server** | 40 | Smallest server change, no identity | Unsafe. The token would expose personal edits to anyone who holds it, and renames already work this way (`calendar-v1.controller.ts:48`). Personal events belong to no calendar. Reject |
| **M. Sign-in on web only** | 0 alone | n/a | The phone holds the data, so the phone must take part. It works only as "pair this browser" (C or N) |
| **N. Anonymous pairing: phone shows a code, web joins** | 85 | Sync cost without Keycloak, email, Apple, Google or account deletion rules | Lose every device and the data is gone. The owner asked for accounts, so this is a deliberate alternative, not a cut |
| **O. Read-only web companion** | 35 | Medium: phone publishes, web displays | Contradicts confirmed web parity. No conflicts at all, which is its appeal |

### Route N deserves one more look

The owner chose accounts. I would still put N on the table once, because it fits the product's own words best: no login, no email, no password, no store account rules, and "no account" stays true. It covers the phone plus laptop case, which is the only large one. It fails in the case where an account matters most, a lost only device, and OS backup covers a good part of that.

If the server keys synced items by an internal "space" ID and not by Keycloak user ID, N and an account can share the same protocol, and the choice stays open. **That one design rule costs almost nothing and is worth taking even if N is never built.**

### Identity options compared

| Option | For the student | For the owner |
|---|---|---|
| Google, Apple and password (the request) | Best choice, and three ways to create two accounts by mistake | Highest permanent cost; every duty in 2.6 |
| Google and Apple only | No password to forget | Still needs the Apple plugin, secret rotation and revocation |
| Google only | n/a | Not allowed on iOS without an equivalent private option ([rule 4.8](https://developer.apple.com/app-store/review/guidelines/)) |
| Email and password only | Familiar; one more password, 12 characters minimum by default (`app-realm/main.tf:21`) | No Apple duty: 4.8 exempts apps that use only their own sign-in. Password resets become support mail |
| Email code or magic link | Easy, if mail arrives | Not in Keycloak core. A [community extension](https://github.com/p2-inc/keycloak-magic-link) exists, with its licence listed as "Other". Same upgrade risk as the Apple plugin |
| Passkey, with email as recovery | Fast once set up; confusing across an iPhone and a Windows laptop | In Keycloak core since 26.4. No plugin |

My pick for version one: **email and password with passkey offered afterwards, both from Keycloak core**. It is less elegant than a code by email, but it adds no plugin to an instance that other apps depend on. Google and Apple can be added later without changing stored data, provided accounts link by verified email.

One setting matters more than the method: session length. Module defaults end a remembered session after 7 days idle and 30 days at most. The sister app uses offline sessions with 30 days idle (`<sister-app>/docs/projects/mobile-app/decisions/D22-mobile-sign-in.md:29`). **[I]** Thirty days would sign students out every summer, just before they need their timetable in September. Use offline sessions with an idle limit of at least 180 days.

## 5. The weakest premise, and the cheapest test

The request rests on a chain. Each link must hold:

1. Students have personal data worth carrying. **Unknown, measurable for free.**
2. They use a second device where they want it. Plausible for phone plus laptop; unknown for this app.
3. They find an option nobody mentions. **Doubtful.**
4. They trust it with an email address, in an app some chose for having no account. Unknown.
5. It then works well enough that they never think about it. Achievable.

**Weakest premise: links 1 and 3 together.** If 20% of students have personal edits, 30% of those use the web and 5% of those find the row, that is 3 students in 1,000. These three percentages are placeholders, not measurements.

Tests, cheapest first:

| Test | Cost | What it tells you |
|---|---|---|
| **T1. Aggregate the v4 migration reports** | One read-only SQL query by the owner, about 4 weeks after v4 ships. The data is already collected (`mobile/src/features/legacy-migration/data/report.ts:82`) | The share of upgrading v3 students with at least one personal event, checklist item or hidden event. Reports are deleted after 180 days, so **run it before then** |
| **T2. Search the support mailbox** for "nouveau téléphone", "changé de téléphone", "perdu", "récupérer", "ordinateur", "synchron" | Ten minutes for the owner | The only private evidence of demand that already exists |
| **T3. Count feed addresses that appear on two or more recently used calendars** | One SQL query | A rough ceiling on multi-device use. Group feeds share an address and re-imports inflate it, so restrict it to feeds that carry a personal key |
| **T4. Tag calendar syncs with the client type** (web, iOS, Android) | One header and one metric label | How many students use the web calendar at all. No client header exists today |
| **T5. Ship "Move to another device" for calendars (route B)** and count completed transfers | A small ticket | Real behaviour, with no account |
| **T6. An honest "Sync between devices: not available yet" row** in Settings, with an anonymous tap counter | One small ticket | Whether anyone finds the exact spot where the account would live. It must say plainly that the feature does not exist |

T1 and T2 cost almost nothing and should run whatever is decided. T6 is the direct test of link 3. A dead row in Settings is slightly untidy, so I rank it after the others.

Simulated interviews cannot test any of this. They can find confusing wording. They cannot tell you how many students exist.

## 6. Decisions that are hard to reverse, and those that can wait

**Hard to reverse: decide carefully, before launch**

| Decision | Why it sticks | My default |
|---|---|---|
| Offering Sign in with Apple or Google at all | Removing a method locks out everyone who used it | Not in version one |
| Which Keycloak realm, and the issuer URL baked into released apps | Old app versions keep calling it for years | A dedicated TimeCalendar realm |
| The key of synced data: Keycloak user ID or an internal ID | Every row depends on it | Internal ID, mapped to the user |
| Stable IDs and the item format on the wire | Old clients live a long time | Version every item; clients keep fields they do not know |
| How personal data attaches to classes | Checklists and hidden events point at `eventUid`, a soft reference (`mobile/src/db/schema.ts:217`). Two tokens for one feed must produce the same reference on both devices. The server keeps the feed's own UID, or derives one from the event content when it is missing (`server/src/modules/fetch/pipes/generate-uid-pipe.ts:23`) | Rely on it for feeds with stable UIDs; test the derived case, where an edited class gets a new UID |
| Storing personal events in readable form | Once collected, the breach and legal exposure exist | Accepted by the owner; store the minimum |
| Changing "no account" to "no account needed" | Public promise | Only when the feature ships |
| What "remove calendar" does on the server | Released apps will keep calling the delete endpoint | Fix it before v4 spreads, if possible |

**Can wait: do not discuss them in the first design round**

- Google and Apple buttons, passkeys, account linking screens.
- Real-time updates, silent push, background sync.
- A device list, "sign out everywhere", an activity log, version history.
- Syncing theme, language, zoom, reminders and other per-device preferences.
- Any conflict screen.
- Sharing (out of scope), though the internal ID above keeps the door open.

**Cheap now, expensive later.** Three changes help sync and are easier before v4 has data in the field: an `updatedAt` on personal events (absent, `mobile/src/db/schema.ts:65`), a per-entry timestamp for hidden events and exam overrides (JSON blobs today, `mobile/src/storage/index.ts:47-48`), and soft deletes. The owner said sync may use migrations and v4 should not wait. I agree: take these only if they delay nothing.

## 7. Scope cuts, ranked

Cut from the top. Each line is worth more relief than the one below it, for the value lost.

1. **Google and Apple sign-in.** Removes the plugin, secret rotation, revocation, relay mail, rule 4.8 and the "which button did I use" problem.
2. **A reversible or interactive first merge.** Union with deduplication instead. The earlier strategy proposed a heavy version of this (`docs/local-cloud-sync-sharing-strategy.md`, section 4.2).
3. **Any conflict screen.** Newest edit wins per item, silently.
4. **Per-device preferences.** Theme, language, zoom, startup tab, notification and reminder settings stay on the device. Syncing them is often wrong: a phone's reminder settings mean nothing on a laptop.
5. **Activity log and read state.** The server already owns the changes. An unread count that differs between devices harms no one.
6. **A dedicated sync service or library that needs new infrastructure.** Postgres and the existing API are enough for one person's few hundred items.
7. **Background sync and push.** Pull when the app opens or returns to the foreground, push after an edit. The owner ruled out real-time.
8. **Custom login pages.** Use an existing Lyro Lab theme with TimeCalendar's logo and colours.
9. **History, undo across devices, device management.** Later, if asked.
10. **Checklists in the first release.** The largest parity feature (1,888 source lines) and the most awkward to merge. Cut last, because losing it hurts the most.

Do **not** cut: one-click deletion, the "keep or remove" question at sign-out, idempotent writes, tombstones, and the fix in 3.4. Without them the feature loses data or breaks store rules.

## 8. The smallest version that still deserves "seamless", and the order

### What "seamless" has to mean

I would hold the word to five promises. If any fails, call it "backup" or "transfer" instead.

1. After signing in once, the student never thinks about it again, including after a summer.
2. An edit on the phone is there when they next open the laptop, and the reverse.
3. Signing in never loses anything from either device.
4. It works offline exactly as before, and catches up alone.
5. Signing out or deleting the account does what it says.

### The version

- **Identity:** a TimeCalendar realm, one sign-in method from Keycloak core, long offline sessions, a plain "Sync" row in Settings on mobile and a "Sign in" menu item on web.
- **What syncs:** calendars (token **and** feed address), calendar visibility and name, subject styles, exam overrides, hidden events, personal events, checklists.
- **What does not:** the timetable itself (each device already fetches it), notification setup, activity, device preferences.
- **How:** items with a stable ID, a type, a payload, a server-assigned version and a deleted flag. "Give me everything after version N" on open; "here are my changes" after an edit. Newest accepted write wins per item.
- **First sign-in:** union, calendars matched by feed address. One line afterwards: "Synced. 2 calendars, 14 events."
- **Exit:** sign out with "keep" or "remove"; delete account with one confirmation, in the app and on a public web page.

### Delivery order

| Step | Delivers | Needs an account? | Stop here if... |
|---|---|---|---|
| 0 | v4 live in both stores, stable | No | Reliability complaints continue. Fix those first |
| 1 | Run T1 and T2; add T4 | No | |
| 2 | Safe calendar removal on the server (3.4) | No | |
| 3 | OS cross-platform transfer (route A) | No | |
| 4 | Web parity: hidden events, then personal events, then checklists, with honest "saved in this browser" wording | No | Almost nobody uses the web calendar |
| 5 | Optional: calendars to another device by code (route B), which doubles as test T5 | No | |
| 6 | Account plus calendars, subjects, exam overrides and hidden events | Yes | Adoption or trouble trips section 9 |
| 7 | Personal events and checklists in sync | Yes | |
| 8 | Google and Apple, only if students ask or sign-in failures justify it | Yes | |

Steps 0 to 5 are useful even if sync is never built. Step 6 deliberately starts with data that is annoying to lose but not painful, so the protocol gets proven before it carries personal events.

One objection to my own order: steps 4 and 6 should be close together, because of 3.2. If they cannot be, keep the "saved in this browser" wording visible.

## 9. Kill criteria

Numbers are proposals **[I]**. What matters is agreeing on them before building.

**Do not start the account (before step 6) if any of these holds**

- T1 shows fewer than 10% of upgraded v3 students have any personal event, checklist item or hidden event.
- Fewer than 5% of monthly active students use the web calendar 8 weeks after parity ships.
- Expected accounts in the first year are below 200: real monthly actives, times the web share, times 5 to 10%.
- Timetable reliability is still the main complaint in new reviews.

**Stop and redesign during the build if**

- The first merge needs a screen that asks the student to choose between versions.
- The design needs a new always-on service, a paid plan, or a fork of a Keycloak plugin.
- Any test shows a personal event lost, other than by the newest-wins rule.
- Account deletion cannot be shown working end to end on preprod.

**Freeze after launch (no new sync features) if, after 6 months**

- Fewer than 1% of monthly active students have an account.
- Fewer than 30% of accounts have been seen on two devices. The rest use it as a backup they mostly have already.

**Remove it if**

- Two separate incidents lose or expose personal data.
- Account mail exceeds timetable mail for two months in a row.

**How to retire it decently:** announce it, make sure every device holds a full local copy, stop writes, keep reads for 60 days, then delete the server data. Because the app works fully without an account, removal costs students only the syncing. That is a real advantage of the owner's design, and it makes trying the small version much less risky.

## 10. My verdict

- **As requested** (three sign-in methods, everything synced, full parity, now): no. The permanent duties are out of proportion to what an unpromoted option can reach.
- **The small version, after v4 and web parity, if the numbers hold:** yes. Phone plus laptop is a real case that nothing else covers.
- **If only one thing gets done this quarter:** ship v4, fix calendar removal, and enable the OS transfer.

## 11. What I could not check

- Real active users, production rows, or anything in the cluster (outside the brief).
- The owner's support mailbox. T2 covers it.
- How often French students change OS, and how many use optional sync in comparable apps.
- Whether AppMigrationKit has unwritten review requirements, which Android makers support the transfer, and whether it works well with an Expo app. No device test was made.
- French consent rules for accounts held by minors.
- How many schools publish feeds with unstable or missing UIDs. From the code, two imports of one feed should give the same `eventUid`, but where the UID is derived from content, a moved class loses its checklist and hidden state. That happens on one device today; sync would spread it to all of them.
- The behaviour in 3.4 comes from reading the code. I did not run it.

## 12. What would change my mind

**Toward building the full version sooner**

- T1 shows more than 30% of students have personal data.
- The mailbox holds more than a handful of "I lost everything" or "how do I get this on my computer" messages per term.
- The web calendar grows past 20% of active students.
- The owner drops the no-promotion rule, even just to one line at the end of onboarding.

**Toward not building it at all**

- T1 shows under 10%, or web use stays marginal.
- Google or Apple ships a simple cross-device store that covers the web.
- v4 fails to move the store rating, which would mean reliability still needs all the attention.

**Toward pairing without accounts (route N)**

- The owner finds that keeping "no account" literally true matters more than rescuing a lost only device.

## 13. Open questions, each with my default

1. **Is sync allowed to wait for v4 numbers?** Default: yes, 8 weeks after release.
2. **Can the first version ship without Google and Apple?** Default: yes. Add them only on demand.
3. **Is a "Sign in" item in the web menu a nudge?** Default: no. It is a menu item, not a prompt.
4. **What should "remove calendar" do on the server?** Default: remove the device's or account's link only, and let the existing 365-day cleanup delete unused calendars. For an anonymous single device, keep an explicit "delete from the server" so the privacy promise holds.
5. **Should the OS transfer be a ticket outside this project?** Default: yes, as soon as v4 is stable.
6. **Should synced data be keyed by an internal ID?** Default: yes. It keeps pairing and sharing possible at almost no cost.
7. **How long may a phone stay signed in without use?** Default: at least 180 days, so a summer never signs anyone out.
8. **Should an unused account expire?** Default: yes, with an email first, after 24 months. Otherwise personal data accumulates for ever.
9. **Who reads account mail during exams and holidays?** Default: the owner. If that is not acceptable, it is a reason not to launch.
10. **Which kill numbers does the owner accept?** Default: those in section 9.
