# What we publish about the account, and what makes it true

The privacy policy, the support page, the website and the store files each have two sets of texts: without an account, visible today,
and with the optional account. One value chooses: `ACCOUNT_TEXTS_DATE` in `client-core/src/published-texts/index.ts`. While it is
empty, a visitor reads the texts of today, unchanged. Setting it is a pull request of one line. The policy shows that day as its last
update.

The texts are public as soon as the day is written, so write today or a day that is over. A value that is not a real day publishes
nothing. `client-core/test/published-texts.test.ts` refuses both that value and a day to come, and `retention.test.ts` refuses a date
set too early. Once a date is written, CI builds the image of the website only when these two tests pass.

A number is stable: it is never reused or moved. A new sentence takes the next free one. `web/src/locales/published-texts.test.ts`
fails when a sentence below is not the published one, or when a published one has no line. T40 reads the lines one by one, on the
real app.

"True today" means that the sentence is already checked by the code or the test named. A ticket number means that this ticket makes it
true.

## Before setting the date

1. Every line below names a merged ticket, and T40 has read it.
2. Every period says "compared" or "checked by hand". `web/src/modules/privacy-policy/retention.test.ts` refuses the date while a
   period waits for its constant, or while the page `/account-deletion` (T34) is missing.
3. Somebody checks by hand the values that live outside this repository: RE07, RE08, RE14, RE15, RE19, RE20, and the
   regions of the database and of the emails. T37 and T39 hand them over.
4. The steps of `mobile/store/README.md`, "With the optional account". Google's form covers closed tests, so the date and the
   form come before the first closed test with accounts.
5. Contact messages. The texts say that a separate company keeps them and that an outside AI reads them. The AI is on by default in the
   tool; the setting of our own space there was not read, so the texts take it as on. If the AI is turned
   off for our messages, these texts go away: the sentences on the AI, the lines of OpenRouter, Anthropic and OpenAI, the end of the
   sentences on transfers and on legal bases, the line in the contact form of the app (`feedback.aiNotice`), and the AI in both
   `data-safety.md` files. If the publisher of TimeCalendar and that company confirm their processing agreement, both files say "not
   shared" again.
6. A new store build of each platform. The date changes the iOS privacy manifest, so the build fingerprint of both platforms: older
   builds no longer receive updates over the air.

## Retention periods

The policy and the code must say the same period. `retention.test.ts` compares them, in French and in English. It also fails
when a text says a period that is not in its list, and when the server gets a new `RETENTION_*` constant that is not compared.
The ticket that adds one compares it on its line.

| No. | What | Period | Compared with |
| --- | --- | --- | --- |
| RE01 | Calendar nobody uses | 1 year | Compared today: `RETENTION_INACTIVE_CALENDARS_DAYS` |
| RE02 | Change log | 1 year | Compared today: `RETENTION_CALENDAR_LOGS_DAYS` |
| RE03 | Failed imports, with the link of the calendar | 90 days | Compared today: `RETENTION_CALENDAR_FAILURES_DAYS` |
| RE04 | Inactive notification token | 90 days | Compared today: `RETENTION_STALE_NOTIFICATION_SUBSCRIPTIONS_DAYS` |
| RE05 | Migration report | 180 days | Compared today: `RETENTION_MIGRATION_REPORTS_DAYS` |
| RE06 | Hash of a token turned off | 1 day | Compared today: `RETENTION_REVOKED_FCM_TOKENS_DAYS` |
| RE07 | Crash report | 90 days | Outside, by hand: [Firebase](https://firebase.google.com/support/privacy) |
| RE08 | Server logs | 15 days | D10 today. Outside, by hand: platform repository |
| RE09 | Account and content, unused | 24 months | Compared today: `RETENTION_UNUSED_ACCOUNT_MONTHS` |
| RE10 | Warning before that | 30 days | Compared today: `RETENTION_UNUSED_ACCOUNT_WARNING_DAYS` |
| RE11 | Text of a deleted item | 30 days | Compared today: `RETENTION_DELETED_ITEM_TEXTS_DAYS` |
| RE12 | Memory of accepted changes | 180 days | Compared today: `RETENTION_ACCEPTED_CHANGES_DAYS` |
| RE13 | Random id of a deleted account | 400 days | Compared today: `RETENTION_CLOSED_ACCOUNT_DAYS` |
| RE14 | Encrypted backups | 30 days | D10 today. Outside, by hand: platform repository (T37) |
| RE15 | Proof of deletion | 40 days | D10 today. Outside, by hand: platform repository (T37) |
| RE16 | Sign-in identifier of a deleted account | 1 day | Compared today: `RETENTION_CLOSED_ACCOUNT_LOGIN_DAYS` |
| RE17 | Sign-in that never started an account | 30 days | Compared today: `RETENTION_UNUSED_LOGINS_DAYS` |
| RE18 | Data set aside on a device | 30 days | Compared today: `SET_ASIDE_DAYS` of the phone. D04 |
| RE19 | Session on a phone | 400 days | D07 today. Outside, by hand: sign-in service (T39) |
| RE20 | Session in a browser, kept | 30 days | Compared today: `LONG_SESSION` of the website. D08. Outside, by hand: sign-in service (T39) |
| RE21 | Session in a browser, not kept | 12 hours | Compared today: `SHORT_SESSION` of the website. D08 |
| RE22 | Notification that could not be sent | 24 hours | Compared today: `removeOnFail` in `send-push.constants.ts`. The queue deletes it when the next failed one ends |
| RE23 | Data set aside in a browser | 30 days | Compared today: `ASIDE_DAYS` of the website. D04 |

## Privacy policy

Headings and link labels have no line: they repeat the sentences under them. The sentences that both sets share are true today and
do not change.

| No. | Key | Sentence | What makes it true |
| --- | --- | --- | --- |
| PP01 | `privacyPolicy.summary.points.accountOptional` | The account is optional: everything works without one. | Promise P03 of product.md. T16: an account starts only when the student asks. T25: signed out, the app is unchanged |
| PP02 | `privacyPolicy.summary.points.accountOptional` | To create one, we only ask for your email address, and a password if you use neither Apple nor Google. | D07, D10. T22: the sign-up page asks for an address, then a password |
| PP03 | `privacyPolicy.summary.points.onDeviceUnlessAccount` | Your personal events, tasks, subject notes and hidden events stay on your device, unless you choose to sync them with an account. | D12. T16, T28: nothing leaves the device before the student signs in |
| PP04 | `privacyPolicy.summary.points.serverMinimumWithoutAccount` | Without an account, our servers only receive what they need to refresh your calendars, send you notifications, answer your messages and fix the app. | True today: `server/src/modules/`. T27, T45: no sync request without an account |
| PP05 | `privacyPolicy.onDevice.introWithoutAccount` | Without an account, the following data is saved in the app’s local storage, or in your browser’s if you use the calendar on the website. | True today: `mobile/src/db/`, `web/src/modules/calendar/store/localDatabase.test.ts` |
| PP06 | `privacyPolicy.onDevice.introWithoutAccount` | Apart from what the next section describes, it is not sent to our servers: | True today. T27, T45: no sync request without an account |
| PP07 | `privacyPolicy.onDevice.items.personalEventsAndSubjects` | your personal events, your tasks, the names, colours and notes of your subjects, your marked exams and the events you hid; | True today for the phone and the web. T14 adds the tasks of the web |
| PP08 | `privacyPolicy.onDevice.removalWithoutAccount` | It is deleted when you uninstall the app, or when you clear the site’s data in your browser. | True today: the operating system and the browser erase their storage |
| PP09 | `privacyPolicy.onDevice.removalWithoutAccount` | Your phone’s backup (iCloud or Google) may hold a copy. | True today: `mobile/plugins/with-android-backup.test.ts`, and iCloud by default |
| PP10 | `privacyPolicy.server.notifications.bodyWithAccount` | Only if you allow notifications, the app generates and sends our servers your device’s notification token (a Firebase Cloud Messaging token), your notification settings, your language, your time zone and your calendar identifiers. | True today: `notification-subscription.controller.test.ts`, `mobile/src/firebase/firebase.test.ts` |
| PP11 | `privacyPolicy.server.notifications.bodyWithAccount` | The token is not stored in your account: it is used only to tell you when a class is added, changed or cancelled. | T51: no table of the account holds a push token. T16 reads the account's tables |
| PP97 | `privacyPolicy.server.notifications.bodyWithAccount` | If you write to us with the contact form, your message carries the same calendar identifiers: the token can therefore be linked to your email address. | True today: `use-send-feedback.ts` sends the same `calendarIds` |
| PP98 | `privacyPolicy.server.notifications.bodyWithAccount` | A notification can contain the title, time and place of a class. | True today: `fcm-push-builder.ts`, for one change. For several, it only holds their number |
| PP99 | `privacyPolicy.server.notifications.bodyWithAccount` | It goes through Google, and through Apple on iPhone and iPad. | True today: Firebase Cloud Messaging sends it, and hands it to Apple on iPhone and iPad |
| PP12 | `privacyPolicy.server.notifications.bodyWithAccount` | If you turn notifications off in the app or revoke permission in your device settings, the token is deleted from our servers and from your device the next time the app is open and online. | True today: `notification-subscription.controller.test.ts`, `mobile/src/firebase/firebase.test.ts` |
| PP79 | `privacyPolicy.server.contactForm.body` | The contact form is optional. | True today: `mobile/src/features/feedback/` |
| PP80 | `privacyPolicy.server.contactForm.body` | If you use it, we receive your message, the email address you enter so we can reply, your calendar identifiers and a technical description of the device (model, operating system, app version). | True today: `use-send-feedback.ts`, `contact.controller.test.ts` |
| PP81 | `privacyPolicy.server.contactForm.body` | When you report an import that fails, the calendar link, the school and the programme are sent too. | True today: `use-send-feedback.ts` |
| PP82 | `privacyPolicy.server.contactForm.body` | We keep these messages in a feedback tracking tool, published by a separate company that belongs to the publisher of TimeCalendar. | Said by the owner on 2026-12-24, passed on by the sign-in setup |
| PP100 | `privacyPolicy.server.contactForm.body` | This tool receives your message as you wrote it, your email address and a name made from that address. | True today: `contact.service.test.ts` |
| PP83 | `privacyPolicy.server.contactForm.body` | For an import that fails, it receives the name of the calendar’s site and a reference, not the full link. | True today: `contact.service.test.ts` |
| PP84 | `privacyPolicy.server.contactForm.body` | It has an AI analyse the text of the message and the attached information, to group similar requests. | The setup of the tool, read in its code on 2026-12-24. Goes away when the AI is turned off for our messages |
| PP85 | `privacyPolicy.server.contactForm.body` | Your email address is not given to the AI, unless you write it in the message. | `feedback-webhook.client.test.ts`: an address is never in the text. The setup of the tool, read in its code on 2026-12-24 |
| PP86 | `privacyPolicy.server.contactForm.body` | Please do not write health or other sensitive details there. | Advice |
| PP101 | `privacyPolicy.server.contactForm.body` | A link that you paste in the message reaches this tool in full: do not paste a private calendar link. | True today: `contact.service.ts` sends the message unchanged. The app says it too (`feedback.aiNotice`) |
| PP13 | `privacyPolicy.server.migration.bodyWithAccount` | The first time version 4 starts, the app carries over the data of the previous version found on the device, then sends a technical report: how many items were carried over or skipped per category, duration, outcome, platform, app and system versions, and calendar identifiers. | True today: `legacy-migration/data/report.contract.test.ts`, `migration-report.controller.test.ts` |
| PP102 | `privacyPolicy.server.migration.bodyWithAccount` | If a later check finds a problem, it sends a second report, without calendar identifiers. | True today: `verifyTerminal` in `legacy-migration/data/engine.ts` |
| PP14 | `privacyPolicy.server.migration.bodyWithAccount` | The reports contain no event content, no name and no email address, and they are not stored in your account. | True today for the content. T51: no table of the account holds a report |
| PP103 | `privacyPolicy.server.migration.bodyWithAccount` | If you write to us with the contact form, your message carries the same calendar identifiers: the first report can therefore be linked to your email address. | True today: `use-send-feedback.ts` sends the same `calendarIds` |
| PP15 | `privacyPolicy.server.logs.bodyWithAccount` | Like any online service, our servers record the requests they receive (IP address, date, requested address) in technical logs, for security and troubleshooting. | True today: platform repository |
| PP16 | `privacyPolicy.server.logs.bodyWithAccount` | With an account, they also note the outcome of each sync and a hash of the account’s identifier, never your texts. | D10, design.md "Logs". T20: marked text is searched in every output |
| PP17 | `privacyPolicy.server.logs.bodyWithAccount` | We also count requests by app version and platform (iPhone, Android or website), without any identifier. | True today: `server/src/api/client-header.test.ts` |
| PP110 | `privacyPolicy.server.logs.bodyWithAccount` | When the app looks for an update, it sends our server a random identifier of its installation. | True today: `expo-updates` sends `EAS-Client-ID` with each check |
| PP111 | `privacyPolicy.server.logs.bodyWithAccount` | It is used only to choose the version to send, and we do not store it. | True today: a gradual release reads it. The register of devices of the update server is off (`DISABLE_DEVICE_TELEMETRY`, platform repository). Checked by hand |
| PP18 | `privacyPolicy.account.intro` | This section applies to you only if you sign in or create a TimeCalendar account. | T16: a sign-in alone never creates the account, and the sign-in service already keeps the address (PP23) |
| PP19 | `privacyPolicy.account.content.body` | The account stores your calendars, the names, colours and notes of your subjects, your hidden events, your personal events, your tasks and your marked exams, so you also have them on your other devices. | Contract of T50 and T51. T20, T21, T54 |
| PP20 | `privacyPolicy.account.content.body` | We add a random identifier, the creation date and the date of last use. | D10. T16 creates the account and its dates |
| PP21 | `privacyPolicy.account.content.body` | Notifications, reminders, theme and display stay set on each device. | D12, screens.md. T27, T45: these settings are not in the contract of T50 |
| PP78 | `privacyPolicy.account.content.body` | The notification token, the messages you send us and the migration report carry the identifiers of the same calendars: they can therefore be linked to your account. | T51: `account_calendar` holds the identifiers of the calendars, and these three carry them too (PP10, PP13) |
| PP22 | `privacyPolicy.account.signIn.body` | You sign in with Apple, with Google, or with an email address and a password. | D07. T22 the pages, T39 the real Google and Apple |
| PP23 | `privacyPolicy.account.signIn.body` | Our sign-in service keeps your email address, the identifier given by Apple or Google, and a hash of your password if you chose one. | D07. T39: the settings of the sign-in service |
| PP112 | `privacyPolicy.account.signIn.body` | On your phone, the app also keeps your email address and your sign-in method, to show which account you use, and your phone’s backup (iCloud or Google) may hold a copy. | T25: `identity.ts` keeps both in the storage of the app, which the backup holds (PP09). The sign-in tokens are not in it |
| PP24 | `privacyPolicy.account.signIn.body` | We do not ask for your name, a photo or your date of birth. | D07, D10. T22: the pages ask for neither |
| PP25 | `privacyPolicy.account.signIn.body` | With Apple, you can hide your address. | D07. **T39, to prove with a real Apple account** |
| PP26 | `privacyPolicy.account.reading.body` | This data is stored in Germany, without end-to-end encryption: our servers can read it. | D10. The database is in Frankfurt (platform repository). T20 stores the text as it is |
| PP27 | `privacyPolicy.account.reading.body` | We do not read your texts, we do not analyse them and we train no model with them. | D10. T36: support works without the text. **A rule we follow: no test can prove it** |
| PP28 | `privacyPolicy.account.reading.body` | Avoid writing health or other sensitive details. | Advice, wording of screens.md |
| PP29 | `privacyPolicy.account.browser.body` | On the website, the account’s data is removed from the browser when you sign out. | D08. T45, T57 |
| PP30 | `privacyPolicy.account.browser.body` | If you do not tick “Stay signed in on this computer”, it is not saved there. | D08. T45 |
| PP113 | `privacyPolicy.account.browser.body` | If you tick it, the browser also keeps your email address and your sign-in method, to show which account you use, until you sign out. | T57: both are kept beside the account’s data, and go away with it. Box not ticked: nothing is written |
| PP31 | `privacyPolicy.account.deletion.body` | You can delete your account in the app, from Settings → Account and sync, or at timecalendar.app/account-deletion. | T29 in the app, T34 the page, T56 and T57 with the real server |
| PP32 | `privacyPolicy.account.deletion.body` | The account and everything in it are then erased from our servers, and backup copies disappear within 30 days at most. | D10. T17 the server, T37 the backups. Period: RE14 |
| PP33 | `privacyPolicy.account.deletion.body` | Your phones and tablets keep their data, browsers remove their copy. | D10. T29, T45, T57 |
| PP34 | `privacyPolicy.account.deletion.body` | If you can no longer sign in, write to hello@timecalendar.app. | T36: deletion for somebody who cannot sign in |
| PP35 | `privacyPolicy.diagnostics.notLinkedWithAccount` | These reports hold neither your account’s identifier nor your email address, and none is used to track you for advertising. | `mobile/store/store.test.ts`: no code calls `setUserId`. T20: marked text is searched in every output |
| PP36 | `privacyPolicy.diagnostics.notLinkedWithAccount` | The app does not include any third-party usage analytics SDK; our servers only compute aggregate active-usage counts from calendar refresh requests using ephemeral rotating salts, without storing device or personal identifiers. | True today: `active-users-metrics.service.test.ts` |
| PP106 | `privacyPolicy.camera.body` | The app asks for camera access only to scan a calendar’s QR code. | True today: `mobile/app.config.ts` |
| PP107 | `privacyPolicy.camera.body` | The image is neither saved nor sent: only the link inside the QR code is used. | True today: the scanner reads the code on the phone |
| PP108 | `privacyPolicy.camera.body` | The only other permission the app asks for is to send you notifications. | True today: `mobile/app.config.ts`, `mobile/src/firebase/` |
| PP109 | `privacyPolicy.camera.body` | It does not ask for your location, contacts, photos or microphone. | True today: `mobile/app.config.ts` |
| PP89 | `privacyPolicy.hosting.intro` | We do not sell your data. | True today: no advertising, no sale |
| PP90 | `privacyPolicy.hosting.intro` | These providers receive all or part of it, for the following reasons: | The lines below |
| PP91 | `privacyPolicy.hosting.providers.feedbackTool` | Publisher of our feedback tracking tool (a separate company that belongs to the publisher of TimeCalendar): storage of contact form messages in the European Union (Frankfurt, Germany). Write to us to know its name. | Said by the owner on 2026-12-24, passed on by the sign-in setup. Region: the setup of the tool, read in its code on 2026-12-24 |
| PP92 | `privacyPolicy.hosting.providers.openRouter` | OpenRouter (United States): passes the text of these messages to the AI models the tool uses. | The setup of the tool, read in its code on 2026-12-24 |
| PP93 | `privacyPolicy.hosting.providers.anthropic` | Anthropic: the Claude AI model, which finds the requests in a message. It is run by Anthropic or by a cloud host (Amazon, Google or Microsoft). | The setup of the tool, read in its code on 2026-12-24. Hosts: https://openrouter.ai/models |
| PP94 | `privacyPolicy.hosting.providers.openAi` | OpenAI: AI model that compares excerpts of a message with requests already received. It is run by OpenAI or Microsoft. | The setup of the tool, read in its code on 2026-12-24 |
| PP37 | `privacyPolicy.hosting.providers.cloudflareWithAccount` | Cloudflare: protection and routing of the traffic of the website, our servers and the sign-in page, delivery of app updates and storage of the encrypted backup copies and of the proofs of deletion. | True today for the traffic of the website and our servers, and for the updates. T39 the sign-in page, T37 the copies, T17 the proofs |
| PP38 | `privacyPolicy.hosting.providers.amazon` | Amazon Web Services (SES): sending the emails about your account, from the European Union (Frankfurt, Germany). | T39: the sign-in service sends through this provider. Region: platform repository |
| PP39 | `privacyPolicy.hosting.providers.googleSignIn` | Google: sign-in, only if you choose “Continue with Google”. | D07. T39 |
| PP40 | `privacyPolicy.hosting.providers.appleSignIn` | Apple: sign-in, only if you choose “Continue with Apple”. | D07. T39 |
| PP41 | `privacyPolicy.hosting.transfersWithAccount` | Google, Apple and Cloudflare may process some data outside the European Union, including in the United States, under the safeguards the GDPR provides (standard contractual clauses or the Data Privacy Framework). | Policies of the three providers. Cloudflare: https://www.cloudflare.com/privacypolicy/ |
| PP87 | `privacyPolicy.hosting.transfersWithAccount` | The messages you send with the contact form may also be processed in the United States by OpenRouter and by the companies that run the AI models. | The setup of the tool, read in its code on 2026-12-24 |
| PP88 | `privacyPolicy.hosting.transfersWithAccount` | OpenRouter’s public terms provide for standard contractual clauses. | https://openrouter.ai/terms |
| PP42 | `privacyPolicy.legalBases.items.account` | Keeping your data in an account and syncing it between your devices: performing the service you ask for when you create the account. | D10, legal basis |
| PP43 | `privacyPolicy.retention.items.identifiersWithAccount` | Calendars, change logs and notification tokens: removing a calendar in the app takes it off this device, or off all your devices if you are signed in to an account. | Without an account: true today, #744. With one: D05, T21, T28 |
| PP44 | `privacyPolicy.retention.items.identifiersWithAccount` | Our copy is deleted automatically after 1 year without use, or on request. | RE01. On request: `server/src/scripts/delete-calendar.test.ts` |
| PP45 | `privacyPolicy.retention.items.identifiersWithAccount` | While a calendar is in an account, this copy is kept. | True today: `data-retention.service.test.ts`. The nightly job leaves a calendar that an account holds |
| PP46 | `privacyPolicy.retention.items.identifiersWithAccount` | Change logs are deleted after 1 year. | RE02 |
| PP47 | `privacyPolicy.retention.items.identifiersWithAccount` | Import failure diagnostics, with the calendar link, and inactive notification tokens are deleted after 90 days; dead notification tokens are deleted immediately. | RE03 and RE04. Dead tokens: `send-push.job.test.ts` |
| PP48 | `privacyPolicy.retention.items.identifiersWithAccount` | The hash of a token you turned off is kept for 1 day. | RE06 |
| PP104 | `privacyPolicy.retention.items.identifiersWithAccount` | A notification that could not be sent is kept with its token for 24 hours, then deleted at the next cleanup. | RE22 |
| PP49 | `privacyPolicy.retention.items.identifiersWithAccount` | Version 4 migration reports are deleted after 180 days. | RE05 |
| PP95 | `privacyPolicy.retention.items.messages` | Messages sent through the contact form: until they are handled and used to improve the app, or until you ask us to delete them. | The tool deletes nothing by itself. On request: by hand |
| PP96 | `privacyPolicy.retention.items.messages` | AI providers may keep a temporary copy under their own rules. | The rules of the providers |
| PP50 | `privacyPolicy.retention.items.logs` | Server logs: 15 days. | RE08 |
| PP51 | `privacyPolicy.retention.items.account` | Account and content: until you delete the account, or 24 months after its last use. | RE09 |
| PP52 | `privacyPolicy.retention.items.account` | In that case we write to you 30 days before. | RE10. T17 sends the email |
| PP53 | `privacyPolicy.retention.items.deletedItems` | Text of a deleted item: 30 days, so that a mistake can be repaired. | RE11. T36 brings the item back |
| PP54 | `privacyPolicy.retention.items.deletedItems` | Its identifier, without text, stays while the account exists. | D10. T20 |
| PP55 | `privacyPolicy.retention.items.acceptedChanges` | Technical list of the changes received, without their text: 180 days. | RE12. D10, design.md: only a hash of each request is kept. T20 |
| PP56 | `privacyPolicy.retention.items.backups` | Encrypted backup copies: 30 days. | RE14 |
| PP57 | `privacyPolicy.retention.items.deletionProof` | Proof that an account was deleted, stored apart from the backup copies: 40 days. | RE15. T17 writes it to a storage of its own, with its own key |
| PP58 | `privacyPolicy.retention.items.deletionProof` | It holds a hash of your sign-in identifier, the account’s random identifier and the date. | D10. T17 writes it, T37 the storage |
| PP59 | `privacyPolicy.retention.items.deletionProof` | If we have to restore a copy, it lets us delete the account again. | D10. T37: the restore plays the deletions again |
| PP60 | `privacyPolicy.retention.items.closedAccount` | Random identifier of a deleted account, and the date: 400 days, so that a device switched off for a long time learns of the deletion. | RE13. T17, T25: a late phone reads "deleted" |
| PP61 | `privacyPolicy.retention.items.closedAccount` | The sign-in identifier is removed from it 1 day after the sign-in is deleted. | RE16. T17 |
| PP105 | `privacyPolicy.retention.items.closedAccount` | Only the proof above can then still link this number to you, until it is deleted too. | D10: the proof holds both identifiers, for the period of RE15 |
| PP62 | `privacyPolicy.retention.items.unusedSignIn` | Sign-in never used to create an account: 30 days. | RE17. T17: the nightly clean-up |
| PP63 | `privacyPolicy.retention.items.setAside` | Data set aside on your device when you join an account: 30 days, on this device only. | RE18 and RE23. T28 |
| PP64 | `privacyPolicy.retention.items.sessions` | Open sign-in on a phone or tablet: 400 days without use. | RE19. T39 |
| PP65 | `privacyPolicy.retention.items.sessions` | In a browser: 30 days without use if you tick “Stay signed in on this computer”, otherwise 12 hours at most. | RE20 and RE21. T34, T39 |
| PP66 | `privacyPolicy.rights.bodyWithAccount` | Under the GDPR, you have the right to access, correct, erase, restrict and port your data, and to object to its processing. | The law (GDPR, articles 15 to 21) |
| PP67 | `privacyPolicy.rights.bodyWithAccount` | With an account, you can change your data and delete the account yourself. | T27, T45, T29, T34 |
| PP68 | `privacyPolicy.rights.bodyWithAccount` | To receive a copy of your data, write to hello@timecalendar.app with the account’s email address: we answer within one month at most. | D10. T36: the copy as one file. The month is the law's |
| PP69 | `privacyPolicy.rights.withoutAccount` | Without an account, we cannot identify you without your help: write to hello@timecalendar.app with the email address you used in the contact form or the calendar concerned. | True today: `server/src/scripts/delete-calendar.test.ts` |
| PP70 | `privacyPolicy.rights.withoutAccount` | You can also turn notifications off or uninstall the app. | True today: `notification-subscription.controller.test.ts` |
| PP71 | `privacyPolicy.cookies.bodyWithAccount` | The app uses no cookies. | True today |
| PP72 | `privacyPolicy.cookies.bodyWithAccount` | If you sign in on the website, cookies keep your session open and tell the page which account is signed in, and the sign-in page uses the cookies it needs to work. | D08. `web/src/lib/session/signIn.server.test.ts`: both cookies, set and cleared together, last as long, and the one that the page reads holds no address and no name of the login server. T39 the sign-in page |
| PP73 | `privacyPolicy.cookies.bodyWithAccount` | None is used for advertising. | D08, D10: no cookie has another use |
| PP74 | `privacyPolicy.cookies.bodyWithAccount` | The app and the website can open third-party websites, such as your school’s: we do not operate them, so please read their own privacy policies. | True today, sentence kept |
| PP75 | `privacyPolicy.children.bodyWithAccount` | TimeCalendar is meant for pupils and students. | True today, sentences kept. With an account, T36 deletes it |
| PP76 | `privacyPolicy.children.bodyWithAccount` | To create an account, you must be 15 or older, or have a parent’s agreement. | D10. Said here only: the sign-up page does not repeat it |
| PP77 | `privacyPolicy.children.bodyWithAccount` | If you are a parent or guardian and believe your child sent us data without your agreement, contact us and we will delete it. | True today, sentences kept. With an account, T36 deletes it |

## Support page

| No. | Key | Sentence | What makes it true |
| --- | --- | --- | --- |
| SU01 | `support.import.introWithAccount` | TimeCalendar works without an account or a password. | True today. T25: signed out, the app is unchanged |
| SU02 | `support.import.introWithAccount` | On first launch, the app walks you to your timetable. | True today. T25: signed out, the app is unchanged |
| SU03 | `support.lostNotes.intro` | Without an account, your notes, tasks and personal events are saved only on the device where you wrote them. | True today for the phone and the web, except the phone's own backup (PP09). T27, T45: no sync without an account |
| SU04 | `support.lostNotes.intro` | Uninstalling the app, or clearing the site’s data in your browser, erases them. | True today for the phone and the web, except the phone's own backup (PP09). T27, T45: no sync without an account |
| SU05 | `support.lostNotes.intro` | We have no copy. | True today for the phone and the web, except the phone's own backup (PP09). T27, T45: no sync without an account |
| SU06 | `support.lostNotes.intro` | With an account, check these points: | Introduces the list |
| SU07 | `support.lostNotes.items.sameAccount` | On each device, open Account and sync, in the app’s settings or in the calendar menu on the website, and compare the method and the address. | screens.md, account screen. T25, T44 |
| SU08 | `support.lostNotes.items.sameAccount` | Another sign-in method may open another account. | D04, D07: accounts are not merged. T28 the message for an empty account |
| SU09 | `support.lostNotes.items.waiting` | The same screen shows the changes waiting to be sent. | D03. T26, T27, T45, and T30 for the screen |
| SU10 | `support.lostNotes.items.waiting` | They leave when the device is online. | D03. T26, T27, T45, and T30 for the screen |
| SU11 | `support.lostNotes.items.waiting` | If it shows Sync paused, tap Sign in again. | screens.md. T30 |
| SU12 | `support.lostNotes.items.withoutClass` | A task whose class is gone is at the end of the task list, under Tasks without a class. | T09 on the phone, T14 on the web. True today only after T09 |
| SU13 | `support.lostNotes.items.setAside` | Did you choose Do not add when you signed in? | D04. T28. Period: RE18 |
| SU14 | `support.lostNotes.items.setAside` | The device’s data is set aside there for 30 days. | D04. T28. Period: RE18 |
| SU15 | `support.lostNotes.items.setAside` | The sign-out screen offers to put it back. | D04. T29 |
| SU16 | `support.lostNotes.items.deleted` | An item was deleted by mistake less than 30 days ago? | RE11. T36: bring back an item without reading it |
| SU17 | `support.lostNotes.items.deleted` | Write to hello@timecalendar.app: we can still bring it back in your account. | RE11. T36: bring back an item without reading it |
| SU18 | `support.signIn.intro` | TimeCalendar works fully without an account, even when sign-in does not finish. | Promise P03 of product.md, screens.md. T25 |
| SU19 | `support.signIn.items.notSchool` | A TimeCalendar account is not your school account: your school login does not work here. | screens.md. T22 |
| SU20 | `support.signIn.items.sameButton` | Use the same button as the first time: Apple, Google or email address. | D07. T25, T44 |
| SU21 | `support.signIn.items.forgotten` | Forgot your password? | T22: `keycloak-theme/src/login/pages/pages.test.tsx`. T39 sends the email |
| SU22 | `support.signIn.items.forgotten` | On the sign-in page, tap Forgot password?. | T22: `keycloak-theme/src/login/pages/pages.test.tsx`. T39 sends the email |
| SU23 | `support.signIn.items.forgotten` | Nothing yet? | screens.md. T22 |
| SU24 | `support.signIn.items.forgotten` | Check your spam folder. | screens.md. T22 |
| SU25 | `support.signIn.items.clock` | Check your device’s date and time. | D07: a sign-in is refused when the clock is wrong. T25 |
| SU26 | `support.signIn.items.lostPhone` | Phone lost or stolen? | D07. T17 the route, T29 and T44 the button |
| SU27 | `support.signIn.items.lostPhone` | From another device, open Account and sync, in the app’s settings or in the calendar menu on the website, and tap Sign out my other devices. | D07. T17 the route, T29 and T44 the button |
| SU28 | `support.signIn.help` | Still stuck? | T36: support finds the account from its address |
| SU29 | `support.signIn.help` | Write to hello@timecalendar.app with the account’s email address, never your password. | T36: support finds the account from its address |
| SU30 | `support.deletion.items.inApp` | In the app: open Settings → Account and sync, then tap Delete my account. | screens.md. T29 |
| SU31 | `support.deletion.items.website` | Without the app: open timecalendar.app/account-deletion. | T34 |
| SU32 | `support.deletion.items.cannotSignIn` | If you can no longer sign in: write to hello@timecalendar.app with the account’s email address. | T36 |
| SU33 | `support.deletion.items.noAccount` | Without an account: uninstall the app to erase what it keeps. | True today. The phone's own backup may hold a copy (PP09) |
| SU34 | `support.deletion.items.noAccount` | To also erase our copy of a calendar, write to us from Settings → Feedback before removing it: the form attaches the calendar’s identifier. | True today: #744, `server/src/scripts/delete-calendar.test.ts` |
| SU35 | `support.deletion.effect` | The account and everything in it are erased from our servers. | D10. T17 |
| SU36 | `support.deletion.effect` | Backup copies disappear within 30 days at most. | RE14. T37 |
| SU37 | `support.deletion.effect` | Your phones and tablets keep their data, browsers remove their copy. | D10. T29, T45, T57 |

## Other pages of the website

| No. | Key | Sentence | What makes it true |
| --- | --- | --- | --- |
| WE01 | `home.privacy.bodyWithAccount` | TimeCalendar is free and works fully without an account, with no ads and no ad tracking. | PP01, PP03. T16, T28 |
| WE02 | `home.privacy.bodyWithAccount` | Your personal events and tasks stay on your device, unless you choose to sync them. | PP01, PP03. T16, T28 |
| WE03 | `about.openSource.bodyWithAccount` | TimeCalendar is built for students. | Kept as it was |
| WE04 | `about.openSource.bodyWithAccount` | It works fully without an account, with no ads and no ad tracking. | PP01, PP03. T16, T28 |
| WE05 | `about.openSource.bodyWithAccount` | Your personal events and tasks stay on your device, unless you choose to sync them. | PP01, PP03. T16, T28 |

## Store files

The text is in `mobile/store/with-account/`. `mobile/store/store.test.ts` compares the Apple label with the privacy manifest, in both
states.

| No. | File | What it says | What makes it true |
| --- | --- | --- | --- |
| ST01 | `app-privacy.md` | Email address, user id and other user content: collected, linked | Email address and user id from the sign-in on, the link, name and school of a calendar even without an account. D07, T16, T20, T21. `store.test.ts`: the manifest says the same |
| ST02 | `app-privacy.md` | Device id: linked | True today without an account: PP97. With one: PP78, `account_calendar` holds the same calendar identifiers |
| ST03 | `app-privacy.md` | Crash data: not linked | `store.test.ts`: no code calls `setUserId` |
| ST04 | `app-privacy.md` | Contact message and migration report: linked | True today without an account: PP103. With one: PP78, `account_calendar` holds the same calendar identifiers |
| ST05 | `data-safety.md` | Accounts are created with an email address, Google or Apple | D07. T22, T39 |
| ST06 | `data-safety.md` | The deletion page works without the app | T34 |
| ST07 | `data-safety.md` | User ids and calendar events: optional | T16, T28: nothing leaves the device before the student signs in |
| ST16 | `data-safety.md` | Other content: required | True today: our servers keep the link, the name and the school of each calendar, with or without an account |
| ST08 | `data-safety.md` | Uninstalling does not delete the account | T17: only the student, support or 24 months without use delete it |
| ST09 | `data-safety.md` | Every provider works on our behalf | PP37 to PP40 |
| ST10 | `review-notes.md` | Where the account and its deletion are | T25, T29 |
| ST11 | `review-notes.md` | The review account has sample data, stays open and asks for no code | The setup thread creates it with T39. T17 leaves it out of the clean-up (`ACCOUNT_KEPT_LOGINS`) |
| ST12 | `ratings-and-compliance.md` | No date of birth, no age check | D10. T22 |
| ST13 | `ratings-and-compliance.md` | Nobody else sees what a student saves | T20: every read is limited to the account |
| ST14 | `listings.md` | Everything works without an account | PP01 |
| ST15 | `listings.md` | Personal content stays on the device, unless the student syncs it | PP03 |

## The ten statements that the account makes false

From [R08](research/R08-privacy-security-ops.md), section 1.2. Three were already false without an account: the preferences, the token
and the Apple label. The texts of today no longer say them.

| Statement of today | Replaced by |
| --- | --- |
| "No account: the app never asks for your name or a password" | PP01, PP02 |
| "Your personal events, checklists, hidden events and preferences stay on your device" | PP03 |
| "It is not sent to our servers and is deleted when you uninstall the app" | PP05 to PP09 |
| The token "is not linked to any identity" | PP11 |
| "None of this data is linked to your identity" | PP35 |
| "Because the app has no account, we cannot identify you without your help" | PP66 to PP70 |
| "The app uses no cookies" | PP71 to PP74 |
| Data safety: no account creation, personal events not collected | ST05 to ST08 |
| Apple label: nothing is linked | ST01 to ST04 |
| Review notes: no sign-in, no review account | ST10, ST11 |
