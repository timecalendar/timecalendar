# R07. Product and experience

Lens: what an optional account gives a student, where they find it, what every screen says, and how we know it works.
Code read at `origin/main` 02f4ed27. Web sources checked on 2026-12-23. Paths are relative to the repository.

## Summary

1. The account is one quiet row in Settings, `Compte et synchronisation / Account and sync`, whose value reads `Désactivé / Off`. No welcome step, card, badge, notification or Home message ever mentions it to a signed-out student.
2. The core job is small: the same calendars and personal edits on phone, tablet and web, and getting them back after a switch between iOS and Android. Everything else is later or no.
3. T3 Connect is the right reference for its Settings row. T3 Code also shows an optional sign-in page on first desktop launch and leads with sign-in on its phone app; TimeCalendar should copy the row and leave those two.
4. "No account" is a published promise in the stores, the privacy policy, the website and the iOS privacy manifest. Those texts change before the first account exists.
5. "Synchroniser" already means "refresh from my school" on the web, in the policy and in users' own words. Rename that to "Actualiser" first.
6. Demand is real but thin: 1 of 34 written French App Store reviews asks for sync between devices, 2 more describe pain on a new or second device. About 18 of 34 are about imports or refresh failing.
7. The reviews of comparable apps punish lost data and silent disconnection far more than missing sync. The merge must never drop an item, and it must say what it did.
8. Sign-out, "remove from this phone" and account deletion must never delete a calendar on the server. Today, deleting a calendar in the app does exactly that.
9. Never promise "instant", "backup", "never lose anything" or "everything on all your devices". Say what syncs, when, and what stays on the device.
10. Release between February and June, behind a flag. 20 of the 34 reviews were written in September or January, when a mistake costs the most.

## 1. Recommendations, ranked by confidence

| # | Recommendation | Confidence | Why |
| - | - | - | - |
| R1 | Put the only general entry point in Settings, as one row with a state value. | Very high | Owner decision; matches T3 Code, Things, Structured and Obsidian; costs one entry in an existing array. |
| R2 | Rewrite every "no account" text, the App Privacy answers, the Data safety form and the iOS manifest before the first account is created. | Very high | They become false on launch day. Store rules also add in-app deletion and a public web deletion link. |
| R3 | Merge by union. Nothing from either side is dropped, and a short result screen gives the counts. | Very high | Lost data is the harshest review theme in the category. |
| R4 | Sign-out, removal from a device and account deletion never send the existing "delete this calendar on the server" call. | Very high | The call exists today and would break the student's other devices. |
| R5 | Reserve "Actualiser / Refresh" for the school feed and "Synchroniser / Sync" for the account. Ship the rename before the account. | High | The same word would otherwise carry two meanings on the same web toolbar. |
| R6 | Ask one question at sign-in only when both the phone and the account already hold data. | High | Covers the wrong account, a borrowed phone and a stale tablet. The ordinary first sign-in stays question-free. |
| R7 | For a student who is signed in, show a broken sync in words on the Settings row. No Home banner. | High | Bear users report finding a disconnect months later. This is status for someone who opted in, not a push to sign in. |
| R8 | On the web, turn the existing "saved in this browser only" line into the place where the option is mentioned. | High | The sentence is already on screen, already about this exact problem, and already says "for now". |
| R9 | Add one row for returning users on the school picker: `J'ai déjà un compte TimeCalendar`. | Medium | Without it a returning student imports by hand first and creates a duplicate calendar. It is close to the owner's line, so it needs a yes (Q1). |
| R10 | Leave QR web sign-in, device list, history and self-service export out of the first release. | Medium | None is needed for the core job. A camera sign-in would also change four published texts. |
| R11 | Launch outside September, October and January. | Medium | Review dates; small sample. |
| R12 | Name it plainly, with no brand such as "TimeCalendar Cloud". | Medium | A brand reads as a product being sold and invites a paid-tier reading. |

Two points where I push back on the framing:

- **"Seamlessly" has one exception.** When both sides already hold data, a silent merge is the riskiest moment of the whole feature. One honest question is better than a surprise.
- **"No nudges" should cover signed-out students only.** Someone who chose sync and whose sync has stopped deserves to be told, calmly, in Settings.

## 2. Feature ranking

Core means the first release is not acceptable without it. Later means useful and compatible with the design, but not required. No means do not build.

### 2.1 Data that follows the student

| Feature | Rank | Reason |
| - | - | - |
| Calendars (link, name, colour, visibility) | Core | The token is the only identity of a calendar and has no server backup (`mobile/src/db/schema.ts:85-101`). Without it, nothing else lines up. |
| Subject names, colours, emoji, notes | Core | The most repeated manual work, and present on both mobile and web. |
| Hidden events | Core | Mobile only today. A hidden class that reappears on the laptop looks like a bug. |
| Personal events | Core | Typed by hand, impossible to rebuild. |
| Tasks (checklists) on events | Core | The schema itself says losing one is permanent. |
| Exam marks and dismissals | Core | Exists on both clients; drives the exam countdown. |
| Show weekends, time zone | Later | Harmless to differ. A synced time zone could surprise a travelling student. |
| Theme, zoom, view mode, start screen | No | Good values depend on the screen. |
| Notification permission, token, frequency | No | Belongs to each device. Syncing it would switch on notifications the student never allowed there. |
| Class reminders | No | Planned on the device and opt-in per device. Syncing them would ring the phone and the tablet together. |
| Activity read state | Later | Nice on two devices, rebuildable, no loss if absent. |
| Recent searches | No | Private, disposable. |

### 2.2 Recovery and continuity

| Feature | Rank | Reason |
| - | - | - |
| Same data on phone, tablet and web | Core | The job itself, and the only sync wish found in our reviews. |
| Recovery after a lost phone, or iOS to Android | Core | The one phone change OS backup cannot cover: iCloud and Android Auto Backup each stay within their own system (`mobile/app.config.ts:205-215,245-252`). It is the same mechanism as a second device. |
| Works offline, sends later | Core | The app is local first. An account must not weaken that. |
| Sync when the app opens, returns to front, or after an edit | Core | Enough for this data. The owner ruled out real time. |
| Background sync while closed | Later | The operating systems decide when it runs, so it can never be promised. |
| Merge of two filled devices | Core | The most common first sign-in for a loyal user with a tablet. |
| Merge summary | Core | Turns an invisible, frightening operation into a readable one. |
| "Undo this merge" | Later | A union deletes nothing, so the need is small. Revisit if beta users ask. |
| Soft delete kept about 30 days on the server | Core, without interface | With sync a mistaken delete reaches every device. Support can restore it. |
| Trash screen | Later | Needs the soft delete above, then real requests. |
| Full history or versions | No | Document-editor feature, out of proportion here. |
| Recovery codes | No | The earlier strategy already expected people to lose them. Email reset covers it. |

### 2.3 Account

| Feature | Rank | Reason |
| - | - | - |
| Google, Apple, email and password | Core | Owner request. Offering Google also triggers Apple guideline 4.8, which Sign in with Apple satisfies. |
| Account screen: address, method, last sync, what syncs | Core | One place for every question. Apple advises showing how the person signed in. |
| Sync status in words | Core | Needed for trust and support. |
| Sign out with keep or remove | Core | Owner decision. |
| Delete the account in the app | Core | Apple 5.1.1(v) and Google Play both require it, even for optional accounts. |
| Public web page to delete the account | Core | Google Play requires a link that works without reinstalling the app. |
| Change password or email | Core, as a link | Keycloak has the pages. Quest already uses this pattern ("Changer le mot de passe"). |
| One account for the same verified address across methods | Core | Otherwise a student who picks Google one day and email the next sees an empty account. |
| "This account is empty" explanation | Core | Hide My Email creates a different address, so the mix-up will happen. |
| Signed-in device list with remote sign-out | Later, first follow-up | Useful for a lost phone. Changing the password and ending sessions covers the urgent need. |
| Sign out everywhere | Later | Comes with the device list. |
| Passkeys | Later | Worth having once the identity service is settled. Not needed for the job. |
| QR code to sign in on the web | Later, only on evidence | Google and Apple sign-in already avoid typing on a laptop. The camera is promised for calendars only, and login QR codes are a known phishing target. |
| Self-service data download | Later | Portability can be answered by support at launch. If built, it is a legal export on the web account page, never a restore file, which respects the owner's rule. |
| Profile name, photo | No | The app has no use for them, and data minimisation says not to ask. |
| Several accounts at once | No | Rare, and it multiplies every edge case. |
| School account sign-in (CAS, ENT) | No | Papillon and Univ EDT reviews are full of failing school logins. |
| Newsletter or product email | No | Breaks the trust the feature depends on. Only verification, reset and deletion emails. |
| Sharing with other people | No | Out of scope by owner decision. |
| Any feature reserved to accounts | No | The app works in full without one. |

## 3. Where a student finds it, and how they learn it exists

### 3.1 The T3 Connect pattern

Source: `pingdotgg/t3code`, commit [136ea92e](https://github.com/pingdotgg/t3code/tree/136ea92ecd0ef8ad58720837819a707e46f42b2b), read on 2026-12-23.

| What T3 Code does | Where | Use for TimeCalendar |
| - | - | - |
| Phone: one row "T3 Account" in Settings. Its value is "Sign in" or the address. | `apps/mobile/src/features/settings/SettingsRouteScreen.tsx:121-139` | **Copy.** Use a state as the value instead of an instruction. |
| Desktop and web: one plain line at the bottom of the Settings sidebar, replaced by an avatar once signed in. | `apps/web/src/components/clerk/T3ConnectSidebarSignIn.tsx:23-86` | **Copy** as one item in the web menu. |
| The row disappears when the build has no account service. | Same file | **Copy.** This is also our kill switch. |
| The docs call it "Optional" and describe the route that needs no account. | `docs/user/README.md`, `docs/user/remote-access.md` | **Copy.** |
| Leaving the browser during sign-in shows no error. | `apps/web/src/components/onboarding/DesktopSignInStep.tsx` | **Copy.** Cancelling is not a failure. |
| Troubleshooting names the first step that failed. | `docs/user/t3-connect-troubleshooting.md` | **Copy** in the support page. |
| Signing in and turning the feature on are two steps. | `docs/user/remote-access.md` | **Do not copy.** Here sync is the only purpose of the account. |
| Fresh desktop install: a full page, "Sign in below for the best experience", with "Skip for now". | `DesktopSignInStep.tsx` | **Do not copy.** This is a push. |
| Phone welcome screen: sign-in is the primary button, local connection the small one. | `apps/mobile/src/features/connection/WelcomeRouteScreen.tsx:99-161` | **Do not copy.** Their phone app is useless without a host. Ours is not. |

The owner's sentence describes the first two rows. The planner should not cite "like T3" as a reason to add a sign-in step to onboarding.

### 3.2 The learning path without a push

Rule: the option is stated where a student is already looking for this answer, in the same visual weight as its neighbours. It never appears by itself, never repeats, never counts how often it was ignored.

| The student thinks | Where they look | What they find |
| - | - | - |
| "Can I have this on my iPad or laptop?" | Settings | The row `Compte et synchronisation`. |
| "Why is my laptop different from my phone?" | Web sidebar, storage line | The existing sentence, plus one text link. |
| "I have a new phone" | School picker, Support page | The returning-user row (R9) and a support entry. |
| "What changed in this version?" | Store release notes, change history | One neutral line among the others. |
| "Do they want my data?" | Store page, privacy policy | "Compte facultatif", and the list of what is stored. |
| They write to support | The reply | A link to the support entry. |

**The change history has a trap.** The "what's new" sheet opens by itself when `CHANGELOG_VERSION` rises (`mobile/src/features/changelog/ui/changelog-gate.tsx:43-60`). If a release raised it only to announce accounts, that would be a prompt. So: add the line to a release that already has a sheet for other reasons, or show it only in the history screen. No button in that line.

### 3.3 Where it never appears

| Place | Code | Note |
| - | - | - |
| Welcome pages | `mobile/src/features/onboarding/ui/welcome-pages.tsx`, `welcome-page-catalog.ts` | No fourth page. |
| Import result | `mobile/src/features/calendar-sources/ui/calendar-import-result-screen.tsx:159-167` | The reminders card there is an existing nudge pattern. Do not reuse it for accounts. |
| Home, in every state | `mobile/src/features/home/ui/home-screen/home-setup.tsx:17-46` | Neither the empty state nor the agenda. |
| Tab bar | `mobile/src/components/app-tabs.tsx:10-22` | No badge, including for an expired session. |
| Notifications and widgets | | Never. |
| Personal event and task editors | | No "save to your account" line. |
| Deletion or reset screens | | Fear is not a teaching moment. |
| Website navigation bar | `web/src/components/navigation/navigationItems.ts` | "Se connecter" there would suggest an account is needed. |
| Rating requests, feedback form | `mobile/src/features/feedback` | |
| Any locked feature | | There are none. |

## 4. Entry points, screen by screen

### 4.1 Mobile

**Settings row (R1).** `mobile/src/features/settings/ui/settings-screen.tsx`.

- Add one destination to the `preferences` section, after Notifications (`:88-95`) and before About (`:96`). It is not at the top: the first section is the student's calendars, and a top account card is the style of apps that sell one.
- `NativeListRow` already accepts a `value` (used at `:156-164`), but the shared `destinations` loop does not pass one (`:216-229`). That is the only change of shape.
- Icon `person.crop.circle` on iOS, `account_circle` on Android, tone `gray`.
- No `badge`. That slot means unread activity (`:223-227`).
- On iPad the row opens inside the pane like Appearance and Notifications.
- When the feature flag is off and nobody is signed in, the row is absent.

**Returning-user row (R9).** `mobile/src/features/school-selection/ui/school-picker-screen.tsx`.

- In `ListHeaderComponent`, in the same card group as "Je ne trouve pas mon établissement" (`:166-177`), below it.
- Only for first launch. Hidden when `source` is `calendar-management`, `home` or `calendar` (`:53-56`), because those students are already using the app.
- It names people who already have an account and says nothing about benefits.
- Why it earns its place: a student who does not see it imports the timetable by hand, then signs in, and now has the same timetable twice under two tokens.
- If the owner says no, the path is Welcome, `Passer`, Settings, row. The duplicate must then be handled at merge time, which is needed anyway.

**Account screen.** New route next to the other Settings screens, for example `mobile/src/app/account.tsx`. The old `/profile` route only redirects to Settings (`mobile/src/app/profile.tsx`), and the Flutter app's "Profil" tab never had an account (`app/lib/modules/profile/screens/profile_screen.dart`), so there is no old habit to respect.

**Delete a calendar.** `mobile/src/features/calendar-sources/ui/user-calendar-detail-screen.tsx:55-74`. When signed in, the message must say that it disappears from every device. See 5.9.

**Camera.** No change in the first release. The permission text says the camera is used to add a calendar (`mobile/app.config.ts:343-344`).

### 4.2 Web

**Menu item.** `web/src/modules/calendar/components/CalendarToolbar/ToolbarMoreMenu.tsx`, between the divider at `:101` and the theme items at `:102`. The menu is always present, even with an empty workspace. The refresh item in the same menu (`:72-84`) must be renamed first (section 6).

**Storage line.** `web/src/modules/calendar/components/CalendarSidebar/CalendarSidebarContent.tsx:102-114` and `web/src/modules/calendar/components/WelcomeEmptyState/WelcomeEmptyStateUI.tsx:64-80`. Same sentence, plus a link. When signed in, both show the account state.

**Empty workspace.** One text link under the two cards (`WelcomeEmptyStateUI.tsx:49-63`), for returning users. Not a third card.

**Website pages.** Support page: two new entries (5.12). Footer or support page: a link to the deletion page. Nothing in the navigation bar.

## 5. The experience, with copy

Style: `vous`, sentence case, short sentences, no exclamation marks, no thanks for signing in. "Ce téléphone" becomes "cette tablette" or "ce navigateur" as needed; the English follows.

### 5.1 The Settings row

| State | FR value | EN value |
| - | - | - |
| Signed out | Désactivé | Off |
| Signed in, all sent | À jour | Up to date |
| Sending or receiving | En cours | Syncing |
| Offline or waiting | En attente | Waiting |
| Session ended | Reconnexion requise | Sign in again |
| App too old | Mise à jour requise | Update needed |

Hint, signed out: `Ouvre l'option de compte et de synchronisation` / `Opens the account and sync option`.

The value is a state and never the address: Hide My Email addresses are long, and a phone is often shown to friends.

### 5.2 Account screen, signed out

> **Compte et synchronisation**
> TimeCalendar fonctionne entièrement sans compte.
> Un compte sert à retrouver vos calendriers et vos modifications sur un autre appareil ou un nouveau téléphone.
>
> **Ce qui est synchronisé**
> Calendriers, matières, événements masqués, événements personnels, tâches et examens.
> **Ce qui reste sur cet appareil**
> Notifications, rappels de cours et apparence.
>
> [Continuer avec Apple] [Continuer avec Google] [Continuer avec une adresse e-mail]
>
> Vos données sont enregistrées sur nos serveurs. Vous pouvez supprimer votre compte à tout moment, ici.
> Politique de confidentialité

> **Account and sync**
> TimeCalendar works fully without an account.
> An account lets you find your calendars and changes on another device or a new phone.
>
> **What syncs**
> Calendars, subjects, hidden events, personal events, tasks and exams.
> **What stays on this device**
> Notifications, class reminders and appearance.
>
> [Continue with Apple] [Continue with Google] [Continue with email]
>
> Your data is stored on our servers. You can delete your account at any time, here.
> Privacy policy

Notes:

- The first sentence is the owner's principle, said to the student. It stays even if it lowers sign-ups.
- The Apple button must not be smaller than the others, and must be visible without scrolling ([Apple HIG](https://developer.apple.com/design/human-interface-guidelines/sign-in-with-apple)).
- Closing the sign-in page returns here with no message.
- Do not write "J'accepte" or "Je consens" on the button. The choice is a request for a service. See 11.4 for why that wording matters for students under 15.
- End-to-end encryption is not offered. The privacy policy says so plainly.

### 5.3 First sign-in, account empty, phone full

No question. The student asked for sync, and nothing can be overwritten.

| Moment | FR | EN |
| - | - | - |
| During | Envoi de vos données… Vous pouvez continuer à utiliser l'application. | Sending your data… You can keep using the app. |
| Done | Vos données sont dans votre compte. | Your data is in your account. |
| Counts | 3 calendriers, 14 événements personnels, 22 tâches | 3 calendars, 14 personal events, 22 tasks |
| Next step | Sur un autre appareil, connectez-vous avec la même adresse. | On another device, sign in with the same address. |
| Interrupted | L'envoi reprendra à la prochaine ouverture. Rien n'est perdu sur ce téléphone. | Sending will resume next time you open the app. Nothing is lost on this phone. |

"Done" appears only once the server has confirmed every item.

### 5.4 Second device, empty

> FR: **Vos données arrivent** … **Tout est là.** 3 calendriers, 14 événements personnels, 22 tâches.
> Les notifications et les rappels se règlent sur chaque appareil. [Régler les notifications]
>
> EN: **Your data is on its way** … **Everything is here.** 3 calendars, 14 personal events, 22 tasks.
> Notifications and reminders are set on each device. [Set up notifications]

The last line matters. A student who moves to a new phone and is told "everything is here" will expect class change alerts, and will miss a class without them. If they signed in from the school picker, onboarding ends and they land on Home.

### 5.5 Second device, already filled

Shown only when both sides hold student data and this phone's data was not last used with the same account.

> FR: **Votre compte contient déjà des données**
> Votre compte : 2 calendriers, 14 événements personnels, 9 tâches
> Ce téléphone : 1 calendrier, 3 événements personnels, 4 tâches
> [Tout réunir] recommandé. Rien ne sera supprimé.
> [Garder seulement les données du compte]
> [Annuler]
>
> EN: **Your account already has data**
> Your account: 2 calendars, 14 personal events, 9 tasks
> This phone: 1 calendar, 3 personal events, 4 tasks
> [Combine everything] Recommended. Nothing will be deleted.
> [Keep only the account's data]
> [Cancel]

- Cancel signs out and changes nothing.
- "Keep only" asks once more: `3 événements personnels et 4 tâches de ce téléphone seront effacés.` / `3 personal events and 4 tasks on this phone will be erased.`
- Things does the same: it offers to merge or keep one set, and its help recommends "Keep all to-dos".

### 5.6 Merge result

> FR: **Tout est réuni**
> 3 calendriers, 17 événements personnels, 13 tâches. Rien n'a été supprimé.
> 1 calendrier présent des deux côtés a été gardé une seule fois.
> 2 matières avaient des réglages différents : les plus récents sont gardés. [Voir]
> [OK]
>
> EN: **Everything is combined**
> 3 calendars, 17 personal events, 13 tasks. Nothing was deleted.
> 1 calendar that was on both sides was kept once.
> 2 subjects had different settings: the most recent are kept. [View]
> [OK]

- Lines with a zero count are not shown.
- "Voir" lists the subject with both values, so a colour or a name can be set again by hand.
- "Rien n'a été supprimé" is only allowed while the merge is a true union. If the design ever changes, this sentence goes first.
- After this first merge, everyday conflicts are resolved silently. A message for each one would be noise.

### 5.7 Everyday states on the account screen

| State | FR | EN |
| - | - | - |
| Up to date | À jour. Dernière synchronisation à 14:05. | Up to date. Last synced at 14:05. |
| Offline | Hors ligne. Vos modifications sont enregistrées sur ce téléphone et seront envoyées à la prochaine connexion. | You're offline. Your changes are saved on this phone and will be sent when you reconnect. |
| Waiting | 3 modifications en attente d'envoi. | 3 changes waiting to be sent. |
| Our fault | La synchronisation n'a pas abouti. Vos modifications restent sur ce téléphone. Nouvel essai automatique. [Réessayer] | Sync didn't finish. Your changes stay on this phone. We'll try again automatically. [Try again] |
| App too old | Mettez TimeCalendar à jour pour reprendre la synchronisation. Vos modifications restent sur ce téléphone. | Update TimeCalendar to resume syncing. Your changes stay on this phone. |
| Sign-in failed | La connexion n'a pas abouti. Réessayez, ou continuez sans compte. | Sign-in didn't finish. Try again, or continue without an account. |
| Sign-in service down | La connexion est indisponible pour le moment. L'application fonctionne normalement. | Sign-in is unavailable right now. The app works as usual. |

Every error answers two questions: is my work safe, and do I have to do something.

### 5.8 Session ended

- The app keeps working and edits keep being saved on the phone.
- The Settings row reads `Reconnexion requise`. Nothing appears on Home, on the tab bar or as a notification.
- Sessions should be long (months), so this stays rare. That is a requirement for the identity design.

> FR: **Votre session a expiré**
> TimeCalendar continue de fonctionner. Depuis le 12 mars, vos modifications restent sur ce téléphone. [Se reconnecter] [Se déconnecter]
>
> EN: **Your session has expired**
> TimeCalendar still works. Since 12 March, your changes stay on this phone. [Sign in again] [Sign out]

Signing in again with the same account resumes with no question. A different account goes to 5.10. A phone restored from an OS backup may hold the data without the session: it uses this same state.

### 5.9 Sign-out, and deleting a calendar

> FR: **Se déconnecter ?** Votre compte et vos autres appareils ne changent pas.
> [Garder les données sur ce téléphone]
> [Retirer les données de ce téléphone] (destructive)
> [Annuler]
>
> EN: **Sign out?** Your account and your other devices don't change.
> [Keep the data on this phone]
> [Remove the data from this phone] (destructive)
> [Cancel]

With unsent changes, "remove" first shows:

> FR: **3 modifications n'ont pas été envoyées.** Si vous retirez les données maintenant, elles seront perdues. [Synchroniser d'abord] [Retirer quand même] [Annuler]
> EN: **3 changes haven't been sent.** If you remove the data now, they will be lost. [Sync first] [Remove anyway] [Cancel]

Todoist protects the same moment with "Discard unsynced changes?".

- After **keep**: `Déconnecté. Vos données restent sur ce téléphone.` / `Signed out. Your data stays on this phone.` The app behaves exactly as it did before the account.
- After **remove**: Home shows its normal empty state, without replaying the welcome pages. Widgets are empty, planned reminders are cancelled, and this device stops receiving alerts for those calendars.
- Neither choice may add to `pendingCalendarDeletes` (`mobile/src/storage/index.ts:60`), which deletes calendars on the server.

Deleting one calendar while signed in:

> FR: **Supprimer « L3 Info » ?** Il disparaîtra de tous vos appareils connectés à ce compte.
> EN: **Delete "L3 Info"?** It will disappear from every device signed in to this account.

The web text "disparaîtra de ce navigateur" (`web/src/locales/fr/calendar.json:67`) needs the same signed-in variant.

### 5.10 Changing account

There is no account switcher. The student signs out, then signs in. If the phone still holds data last used with another account:

> FR: **Ces données viennent d'un autre compte**
> [Les ajouter à ce compte] [Les retirer de ce téléphone] [Annuler]
>
> EN: **This data comes from another account**
> [Add it to this account] [Remove it from this phone] [Cancel]

No option is preselected. Apple warns about the same trap: leftover data on a device "merges with your iCloud data and then syncs to your other devices". This is how a student who borrows a phone could end up with someone else's timetable.

Empty account after sign-in on an empty phone:

> FR: **Ce compte est vide.** Vous attendiez vos données ? Vous avez peut-être utilisé une autre méthode ou une autre adresse. [Essayer un autre compte] [Continuer]
> EN: **This account is empty.** Expecting your data? You may have used another method or address. [Try another account] [Continue]

The app cannot know which account is the right one, so it says "peut-être".

### 5.11 Deleting the account

One row at the bottom of the account screen, one confirmation. No survey, no typed word, no waiting period.

> FR: **Supprimer votre compte ?**
> Votre compte et les données enregistrées sur nos serveurs seront effacés définitivement.
> Vos données restent sur ce téléphone, et vos autres appareils sont déconnectés sans perdre les leurs.
> [Supprimer définitivement] [Annuler]
>
> EN: **Delete your account?**
> Your account and the data stored on our servers will be erased permanently.
> Your data stays on this phone, and your other devices are signed out without losing theirs.
> [Delete permanently] [Cancel]

| Moment | FR | EN |
| - | - | - |
| Done | Compte supprimé. Vos données restent sur ce téléphone. | Account deleted. Your data stays on this phone. |
| Failed | La suppression n'a pas pu être confirmée. Réessayez. | Deletion could not be confirmed. Try again. |
| On another device | Ce compte a été supprimé. Vos données restent sur cet appareil. | This account was deleted. Your data stays on this device. |

- Quest already ships this wording pattern in French and English (`quest/packages/player/src/locales/fr/account.json`), including "seront conservés" for local data. Reuse it.
- Imported calendars must keep refreshing on devices that still use them. The confirmation should therefore not claim that calendars leave the server. The privacy policy explains that a calendar link with no user is removed after one year, as today.
- If database backups keep deleted data for some days, the policy gives the number.
- Tokens issued by Sign in with Apple are revoked, as Apple asks.
- The public web page offers the same deletion after sign-in, and a contact address for someone who can no longer sign in.

### 5.12 Web

| Place | Signed out | Signed in |
| - | - | - |
| Menu item | Compte et synchronisation / Account and sync | Same label, second line "À jour" / "Up to date" |
| Storage line | Enregistré uniquement dans ce navigateur. Vider les données du site efface vos modifications. [Utiliser sur plusieurs appareils] | Enregistré dans votre compte. À jour à 14:05. |
| Same, EN | Saved in this browser only. Clearing site data removes your changes. [Use on several devices] | Saved in your account. Up to date at 14:05. |
| Empty workspace | [Retrouver mes données avec mon compte] / [Get my data back with my account] | Import options only |
| Storage blocked | Ce navigateur bloque l'enregistrement. Vos modifications disparaîtront à la fermeture. / This browser blocks storage. Your changes will disappear when you close it. | Ce navigateur bloque l'enregistrement. Gardez cette page ouverte jusqu'à « À jour ». / This browser blocks storage. Keep this page open until it says "Up to date". |

- "Chaque appareil reste indépendant pour le moment" is removed: it stops being true for everyone.
- Sign-out on the web lists `Retirer les données de ce navigateur` first, because of library and shared computers. On the phone, `Garder` comes first.
- Web parity is needed before the text "what syncs" can be true. The web store has calendars, preferences, subjects and exam marks (`web/src/modules/calendar/store/calendarStore.ts:70-76`). It has no hidden events, personal events or tasks.

New support entries:

> **Utiliser TimeCalendar sur plusieurs appareils** / **Use TimeCalendar on several devices**
> C'est facultatif. Ouvrez Réglages → Compte et synchronisation, puis connectez-vous avec la même adresse sur chaque appareil.
> It is optional. Open Settings → Account and sync, then sign in with the same address on each device.
>
> **J'ai changé de téléphone** / **I changed phones**
> Entre deux iPhone ou deux téléphones Android, la sauvegarde du système reprend en général vos données. Entre iPhone et Android, connectez-vous sur les deux. Des données jamais synchronisées ne peuvent pas être récupérées depuis un téléphone perdu.
> Between two iPhones or two Android phones, the system backup usually brings your data back. Between iPhone and Android, sign in on both. Data that was never synced cannot be recovered from a lost phone.

## 6. Vocabulary: one word, one meaning

OBSERVED: "Synchroniser" currently means "refresh from the school".

| Where | Today | Change to |
| - | - | - |
| `web/src/locales/fr/calendar.json:95-105` | Synchroniser, Synchronisation…, Synchronisé à {time}, Échec de la synchronisation | Actualiser, Actualisation…, Actualisé à {time}, Échec de l'actualisation |
| `web/src/locales/en/calendar.json:95-105` | Sync, Syncing…, Synced at, Sync failed | Refresh, Refreshing…, Refreshed at, Couldn't refresh |
| `web/src/locales/fr/calendar.json:5` | limite de {max} calendriers synchronisés | limite de {max} calendriers |
| `mobile/src/i18n/locales/fr.json:1176` | Synchronisation impossible | Actualisation impossible |
| `mobile/src/i18n/locales/fr.json:1380` | Votre emploi du temps est synchronisé et à jour | Votre emploi du temps est à jour |
| `web/src/locales/fr/privacyPolicy.json:15,35,85` | synchroniser vos calendriers | actualiser vos calendriers |
| `web/src/locales/fr/about.json:21-22`, `school.json:70,128` | Synchronisation, synchronisés | Mises à jour, à jour |

Mobile already says "Actualiser" almost everywhere, and the support page does too. GitHub issue 33, "Problèmes synchro application", is a user saying "l'application n'arrive plus à synchroniser l'emploi du temps" about the school feed. If both meanings ship, support will not be able to tell a school outage from an account problem.

## 7. Published promises that become false

All OBSERVED. They must change in the same release as the first account, not after it.

| Text | Where | New idea |
| - | - | - |
| "sans compte ni mot de passe", "Aucun compte" | `mobile/store/app-store/fr-FR.md:18,35`, `mobile/store/google-play/fr-FR.md:14,31`, and `en-US` | "Compte facultatif : tout fonctionne sans" |
| "restent sur votre appareil" | Same files `:36` and `:32`; `web/src/locales/fr/home.json:100`, `about.json:27` | "restent sur votre appareil, sauf si vous choisissez de les synchroniser" |
| "Gratuit, sans compte et open source" | `web/src/locales/fr/home.json:99` | "Gratuit, sans compte obligatoire et open source" |
| "Sans compte" | `web/src/locales/fr/school.json:171` | "Compte facultatif" |
| "ne demande ni compte ni mot de passe" | `web/src/locales/fr/support.json:39` | "fonctionne sans compte ni mot de passe" (still true) |
| Policy summary, legal basis, rights, retention, children | `web/src/locales/fr/privacyPolicy.json:12,14,61,95,103` | New account section; identity now exists |
| "There is no user account, so nothing is linked", `Linked: false` for all | `mobile/app.config.ts:64-66,87` | Email, user ID and user content become linked |
| App Privacy answers | `mobile/store/app-privacy.md:6-7,24` | Same. `mobile/store/store.test.ts` checks these texts against the config, so both move together |
| "None. The app has no account" and no deletion URL | `mobile/store/data-safety.md:9,42` | Declare the methods and the URL |
| "no demo account", sign-in off | `mobile/store/review-notes.md:3,7` | Provide a demo account |
| "Account deletion: not applicable", age answer | `mobile/store/ratings-and-compliance.md:26,68` | Answer again |

For comparison, Univ EDT, a French student app with accounts, declares email address, user ID and other user content as linked to the user on its [App Store page](https://apps.apple.com/fr/app/univ-edt/id6633411160).

One more conflict: calendars unused for a year are deleted today (`privacyPolicy.json:95`). A student who returns after a gap year would find an account pointing at deleted calendars. Calendars held by a live account should be kept, and the policy should say so.

## 8. Accessibility

| Need | Requirement |
| - | - |
| Screen readers | The row reads as one item: "Compte et synchronisation, reconnexion requise, bouton". |
| Announcements | Sign-in done, merge result, sign-out and deletion are announced once. The app already does this on calendar deletion (`user-calendar-detail-screen.tsx:66-68`). Progress is not announced step by step. On the web, use a polite live region. |
| Colour | Every state is a word. An icon or colour is extra. |
| Large text | Buttons grow and wrap. Merge counts stack in one column. Test at the largest accessibility size and at 200 percent on the web. |
| Targets | 44 pt on iOS, 48 dp on Android, for text links too. |
| Focus | After the sign-in page closes, focus goes to the result title. After a dialog closes, focus returns to the row. |
| Order | The safe choice comes first in reading order. Destructive actions say what they do, never just "OK". |
| Motion | No success animation. Any spinner respects reduced motion and has a text label. |
| Signing in | [WCAG 2.2 SC 3.3.8](https://www.w3.org/WAI/WCAG22/Understanding/accessible-authentication-minimum.html): paste and password managers work, codes can be pasted, no puzzle. This applies to the Keycloak pages, which must also be in French, readable at 200 percent, and usable in dark mode. |
| Language | The sign-in pages and emails follow the app's language. |
| Time | A verification code or link lasts long enough to switch apps, and can be sent again. |

## 9. P-outcomes and acceptance evidence

| # | Outcome for the student | Evidence required |
| - | - | - |
| P1 | The app is complete without an account. | Full signed-out end-to-end run with the identity service unreachable. No request to it before the student opens the account screen. |
| P2 | Nobody is pushed. | A test with an allow list of the files that may show account text. A walk through first launch, 30 simulated days, an update and a failed refresh shows no mention outside the list. |
| P3 | A student who wants it finds it. | Two taps from Home. In simulated sessions with only the screen texts, at least 8 of 10 name the right row. Confirmed by 5 informal tries with real people during the beta. |
| P4 | A full phone goes up intact. | Fixture with 5 calendars, 200 personal events, 500 tasks, 100 hidden events and 60 subjects. Contents identical on a clean second device. Repeated with the app killed at each stage. |
| P5 | A second device shows the same thing. | Two clients converge within 10 seconds of opening the second one on a normal connection, for every type in 2.1. |
| P6 | A merge loses nothing. | Randomised test: every item from both sides exists afterwards, and the counts on screen match the database. |
| P7 | iPhone to Android works. | Recorded run on two real phones, both ways, with no manual import. |
| P8 | Offline work is safe. | Edits made in airplane mode, with restarts and a clock change, reach the other device after reconnection. |
| P9 | An ended session blocks nothing. | Token revoked during use: every feature still works, the row changes, edits are sent after signing in again. |
| P10 | Sign-out does what it says. | Keep: contents unchanged. Remove: no token, event, widget content, planned reminder or alert left. Both: the other device and the server calendars are unchanged. |
| P11 | Deletion is real and easy. | Three taps from Settings. No row for that user on the server afterwards. Other devices show the deleted state and keep their data. The web page works without the app. |
| P12 | Web and phone are equal. | Each type created, edited and deleted on the web appears on the phone, and the reverse. |
| P13 | Published texts are true. | Policy live, store forms updated and `store.test.ts` passing before the flag opens to anyone outside the team. |
| P14 | Everyone can use it. | VoiceOver, TalkBack and keyboard walks of every flow in section 5. No automated violation. Largest text size captured. |
| P15 | Support can help. | From a user's message and email alone, a documented procedure tells an account problem from a school problem. |

The numbers in P3, P4 and P5 are my proposals, not measurements.

## 10. Success metrics that respect the privacy stance

The policy promises no third-party analytics and only aggregated statistics (`privacyPolicy.json:61`). So: server-side totals only, no event sent for a tap, no per-person funnel, nothing measured about signed-out students.

| Metric | Source | Reading |
| - | - | - |
| Sync attempts that succeed | Server counter by result | Target above 99.5 percent, excluding offline devices |
| Items rejected or lost in a merge | Server counter by type | Target zero. Any other value stops the rollout |
| Conflicts by type | Server counter | Unexpected growth means a bug or a confusing editor |
| Accounts with two or more active devices | Daily total | The clearest sign of real use |
| Accounts empty after 7 days | Daily total | Signals wrong-method sign-ins |
| Sign-ins that do not finish, by step | Identity service totals | Finds a broken provider |
| Accounts that ended with an expired session and never returned | Weekly total | Checks session length |
| Deletions, and time to complete them | Server counter | All complete in the promised time |
| Support messages about sync, by cause | Manual tag | The best quality signal at this scale |
| Written store reviews mentioning lost data | Manual reading | Target zero |

**Sign-up rate is watched and never targeted.** A target would push the team to add prompts. A low rate with happy multi-device users is a success. Small totals (under about 10) are not published on dashboards, since they could describe one person.

## 11. Beta plan

### 11.1 Before any beta

1. Vocabulary rename shipped (section 6). Useful alone, no dependency.
2. Policy and store texts ready (section 7).
3. The new mobile app live and stable in the stores. The owner asked for this order.
4. Web parity for the types that will be announced as synced.

### 11.2 Simulated interviews

They replace real interviews by owner decision. They can find a confusing sentence. They cannot measure demand, frequency or trust, and the report must say so.

- **Ten profiles:** iPhone with iPad; Android with a Windows laptop; iPhone with a library computer; moving from Android to iPhone tomorrow; apprentice with a work computer; first-year student aged 17; screen reader user; privacy-minded student; a student who shares a tablet with a sibling; a student who tried twice with two methods.
- **Material:** the exact texts of section 5, one screen at a time, in French. No introduction and no feature name.
- **Tasks:** find how to see the timetable on a laptop; say what will be sent; predict what each merge button does; predict what happens to the tablet when signing out on the phone; predict what deletion leaves behind.
- **Method:** at least three different models, separate sessions, neutral questions, and a second model that checks the notes against the transcripts.
- **Rule:** any wrong prediction about losing data in 2 or more of 10 sessions sends the text back for rewriting. Agreement is not evidence of demand.

### 11.3 Stages

| Stage | Who | Length | To move on |
| - | - | - | - |
| 0 | Automated fixtures and the owner's own devices | 2 weeks | P4 to P11 pass |
| 1 | Internal testers through TestFlight and a Play test track | 2 to 3 weeks | No lost item, every flow of section 5 seen on a real device |
| 2 | Volunteers who asked for it or wrote about it, about 30 to 100 | 4 weeks, over a real timetable change | No lost item, no open question about what a button did |
| 3 | Everyone, in steps by flag (5, 25, 100 percent) | 3 weeks | Metrics steady at each step |

- Volunteers are found through the support page and replies to past messages. No in-app invitation.
- Length matters more than numbers: problems appear when a session expires, a term ends or a school changes a link.
- The server has a feature-flag module (`server/src/modules/feature-flag`), suitable for the steps.

**Stop switch.** Turning the flag off hides the row for signed-out students and pauses sync for others. It must keep sign-out and deletion available, and must never clear local data. Test it before stage 2.

**Season.** Open to everyone between February and June. Do not start stage 3 in September, October or January.

### 11.4 A point for legal review

The app targets ages 13 and over (`mobile/store/ratings-and-compliance.md`). In France, a child under 15 and a parent must agree together when processing relies on non-contractual consent ([CNIL, recommendation 4](https://www.cnil.fr/fr/recommandation-4-rechercher-le-consentement-dun-parent-pour-les-mineurs-de-moins-de-15-ans)). The CNIL page treats processing under an online contract separately. INFERRED: sync requested by the student fits "performance of the service", so no age question is needed, provided the interface does not present it as a consent. This is not legal advice and needs a competent reading.

## 12. Promises to avoid

| Do not say | Why | Say |
| - | - | - |
| Instantané, en temps réel / Instant, real-time | No real-time by design; a closed app may not sync for hours | "à l'ouverture de l'application" / "when you open the app" |
| Sauvegarde / Backup | A deletion also syncs. A backup lets you go back; this does not | "Retrouvez vos données" / "Find your data" |
| Vous ne perdrez plus jamais rien / Never lose anything | Unsent edits on a broken phone are gone | "Les modifications envoyées sont dans votre compte" / "Changes that were sent are in your account" |
| Tout est synchronisé / Everything syncs | Notifications, reminders and appearance do not | The two lists in 5.2 |
| Sans doublon / No duplicates | Two links to one timetable cannot always be recognised | Nothing |
| Aucun conflit / No conflicts | Two edits to one colour: one wins | "les plus récents sont gardés" / "the most recent are kept" |
| Synchronisé en arrière-plan / Syncs in the background | iOS and Android decide | "à l'ouverture" / "when opened" |
| Vos alertes vous suivent / Your alerts follow you | They are set per device | "se règlent sur chaque appareil" / "set on each device" |
| Vous seul pouvez lire / Only you can read | No end-to-end encryption | "enregistrées sur nos serveurs" / "stored on our servers" |
| Récupérez votre ancien téléphone / Recover your old phone | Only what was synced | The support text in 5.12 |
| Supprimé partout immédiatement / Deleted everywhere at once | Other devices keep their copy, and backups expire later | The text in 5.11 |

"Seamless" can honestly mean: no question at the first sign-in, no waiting screen, no lost edit offline, nothing to press afterwards.

## 13. Evidence

### 13.1 Demand for TimeCalendar

OBSERVED:

- **App Store, France.** Apple's public review feed for app 1479613630 returned 34 written reviews, from 2020-09-25 to 2026-09-09, averaging 2.9 out of 5. That is the average of written reviews only; search results show 3.5 for all 129 ratings, on an undated page. By my reading, about 18 concern imports or refresh failing, 7 ask for a widget, and 3 touch this project:
  - 2023-10-25, 3 stars, titled "Synchroniser": "Dommage qu'on ne puisse pas le synchroniser entre nos appareils".
  - 2024-12-03, 1 star: "J'ai changé de portable depuis impossible de réimporter un calendrier".
  - 2022-09-07, 3 stars: happy on iPhone, then unable to import on their iPad.
- 13 of the 34 were written in September and 7 in January.
- **Google Play.** The [listing](https://play.google.com/store/apps/details?id=fr.samuelprak.timecalendar&hl=fr) shows more than 50,000 downloads and about 229 reviews. The three visible ones are about connection and import failures. [A third-party copy](https://allbestapps.fr/android/timecalendar) of reviews from 2019 to 2022 has none about sync, accounts or a new phone; two say the timetable vanished from the app.
- **GitHub.** Six issues in total on `timecalendar/timecalendar`. None asks for sync or an account.
- **Our own support page** has no entry about several devices or a new phone. Its closest text offers help to find a calendar or event missing after version 4 (`web/src/locales/fr/support.json:84`).
- **The website already says** each device stays independent "pour le moment" (`web/src/locales/fr/calendar.json:333`), so the gap is known and public.
- **Legacy app.** A "Profil" tab with no account behind it. No sync, no backup, no export found.

INFERRED:

- Sync is wanted by a minority and noticed at a precise moment. That supports a quiet option, and does not support an urgent project.
- Reliability of import and refresh matters more to more people. If the two compete for the same weeks, reliability should win.
- Silence in reviews is weak evidence. People who lost edits on a new phone may simply have left, and the web app is recent.

### 13.2 Comparable apps

| App | Account and sync | Lesson |
| - | - | - |
| [Things](https://culturedcode.com/things/support/articles/2997514/) | A switch in Settings → Things Cloud. Signing in on a device with data offers to merge or keep one set. | Closest model for our row and our one question. A 1-star US review of 2026-04-02 shows the cost of quiet: "I wasn't warned about creating an account… Lost a lot when I switched phones." |
| [Structured](https://help.structured.app/en/articles/330754) | Settings → Sync. Email and a code. Status "Fully Synced". Needed for Android and web. | Same place, same wording style. A 3-star French review of 2026-01-31: "on synchronise, tout disparaît. Obligé de n'avoir qu'un seul appareil." |
| [Bear](https://bear.app/faq/sync-troubleshooting/) | Paid sync through iCloud, with status icons. | A 3-star review of 2025-07-21 says devices disconnect and "I'm not able to catch the disconnect". Status must be readable. |
| [Obsidian Sync](https://obsidian.md/help/sync/messages) | Account in Settings. Four states: Synced, Syncing, Paused, Disconnected. Warns before merging into a non-empty vault. | A handful of states is enough. Its raw error messages are what to avoid. |
| [Anki](https://docs.ankiweb.net/syncing.html) | First sync asks to upload or download when it cannot merge. | Choosing a side is a data-loss trap. Union avoids it. |
| [My Study Life](https://mystudylife.com/) | Starts with a free account, on web and mobile. | Students lost data in account migrations: "had to make a whole new account which didn't bring any of my old data over" (2025-01-26), "I now have 25 classes instead of 7" (2024-10-07), "I lost my account and all my data" (2026-04-11). |
| [Todoist](https://www.todoist.com/help/account-and-billing/account/log-in-and-out-of-todoist-myuVsMaFa) | Asks "Discard unsynced changes?" at log-out. | Copy the protection. I could not find an official sentence saying that an account is mandatory. |
| [Apple Account](https://support.apple.com/122682) | "Sign Out But Don't Erase", with a warning when unsynced data would be removed. | Same keep or remove choice as the owner's. Leftover data merges into the next account. |
| [Firefox](https://support.mozilla.org/en-US/kb/delete-sync-data-firefox-signing-out-firefox-account) | Signing out offers "Delete data from this device". | Same pattern. Seen through search results only; the page did not load. |

French student apps:

| App | Observed |
| - | - |
| [Univ EDT](https://apps.apple.com/fr/app/univ-edt/id6633411160) | Has its own accounts and device sync. Release notes show accounts rebuilt in November 2025 and an unwanted sign-out fixed later. A 1-star review of 2025-09-16 is titled "Impossibilite a créer un compte". |
| [Papillon](https://apps.apple.com/fr/app/papillon-cours-notes-t%C3%A2ches/id6477761165) | Uses school logins. Among its latest 100 French reviews, 37 matched login or sync words, and most of those I read are failed school logins. |
| [Emploi du Temps et Agenda](https://apps.apple.com/fr/app/emploi-du-temps-et-agenda/id1278473923) | iCloud sync, "no data collected". Reviews complain that sync is paid (2023-09-10), hard to find (2022-10-02), and that an update erased everything (2024-10-04). |
| [TimeTo](https://apps.apple.com/fr/app/emploi-du-temps-agenda-timeto/id489566160) | A 2-star review of 2024-09-12 says the tablet was wiped after an edit. A 5-star review of 2021-01-27 says support restored vanished data the same day. |
| [Edt UMLP](https://apps.apple.com/fr/app/edt-umlp/id1045008599) | Single university. Sign-in is optional and adds details. |

The TimeTo pair is the best argument for keeping deleted items on the server for a while: the same kind of accident produced either a lost user or a five-star review.

Method: I read the public App Store feeds (up to 150 recent reviews per app and country) and searched them for account and sync words. These are self-selected opinions, and I could not verify any story behind them.

### 13.3 Store and platform rules

- [Apple 5.1.1(v)](https://developer.apple.com/app-store/review/guidelines/): an app without significant account features must be usable without a login, and an app that creates accounts must offer deletion inside the app.
- [Apple 4.8](https://developer.apple.com/app-store/review/guidelines/): offering Google sign-in requires an equivalent option that limits data to name and email, can hide the email and does not track. Sign in with Apple fits.
- [Apple on account deletion](https://developer.apple.com/support/offering-account-deletion-in-your-app/): easy to find, a confirmation is fine, deactivation is not enough, tell people how long it takes, revoke Apple tokens.
- [Apple HIG, accounts](https://developer.apple.com/design/human-interface-guidelines/managing-accounts): "Delay sign-in for as long as possible"; the deletion flow should be equally simple in the app and on the web.
- [Google Play](https://support.google.com/googleplay/android-developer/answer/13327111?hl=en): applies "even if some features can be accessed without an account"; needs both an in-app path and a web link that does not require reinstalling.

### 13.4 Not checked

- The support inbox and the feedback tool. They are private and probably the best demand evidence available.
- Production data, such as how many calendars are used from two devices. No access, by rule.
- App Store Connect and Play Console, including reviews not shown publicly.
- Real students. Everything about comprehension here is inference.
- How the competitor flows look on a device. I read help pages, listings and reviews, and did not install the apps.
- Hosting location and backup retention, needed for the final policy text.

## What would change my mind

- **On keeping it to Settings only:** support messages showing that students lost work on a new phone and did not know the option existed. I would then improve the support page and store text first, and only afterwards reopen the question with the owner.
- **On the priority of the project:** a support inbox where sync is almost never requested. I would then ship the vocabulary change and web parity, and hold the account.
- **On the opposite:** many requests from students moving between iOS and Android, which would justify an earlier start.
- **On asking when both sides hold data:** simulated and beta sessions where people cannot explain the two choices. A silent union with a clear result would then be better.
- **On leaving out QR sign-in:** identity totals showing many unfinished web sign-ins.
- **On leaving out the device list:** a lost-phone case that changing the password does not solve.
- **On the release window:** owner evidence that spring has too few active students to test properly.
- **On plain naming:** students who read "Compte" as their school account. The row would then become "Synchronisation".

## Open questions

| # | Question | My default |
| - | - | - |
| Q1 | Is the returning-user row on the school picker acceptable under "no nudges"? | Yes, first launch only, no benefit text. If not, Settings only. |
| Q2 | May the web storage line carry a link? | Yes. The line already exists and already describes the limit. |
| Q3 | May the "what's new" sheet mention it? | One line, no button, and only in a release that shows the sheet for other reasons. |
| Q4 | May a signed-in student see a sync problem outside Settings? | No. Review after the beta, using the expired-session total. |
| Q5 | After deleting the account, does the data stay on the phone? | Yes, always. Signing out with "remove" covers the other wish. |
| Q6 | How long does an unused account live? | Two years, with one email 30 days before deletion. To be confirmed by legal review. |
| Q7 | Do calendars held by an account escape the one-year deletion? | Yes, while the account is alive. |
| Q8 | How long are deleted items kept for support? | 30 days, stated in the policy. |
| Q9 | Is self-service export required at launch? | No. Support answers requests. Build it if requests exceed a few per month. |
| Q10 | Do we ask for an age? | No, subject to legal review (11.4). |
| Q11 | Which choice comes first at sign-out? | Keep on the phone, remove on the web. |
| Q12 | Can someone read the support inbox for sync requests and share only counts? | Yes, before the roadmap is approved. It is the cheapest way to check demand. |
| Q13 | Does the vocabulary rename ship before this project? | Yes, as a small separate change. |
