# C03. Design: the student's experience decides, the machinery follows

Date: 2026-12-23. Stance: every moment is designed first, then the protocol that the moment needs.
Code paths refer to `origin/main` at `02f4ed27`. Reports are cited as `R07 5`, `X02 4`.

Labels: **OBSERVED** (I read the code, or ran it), **REPORT** (another report's evidence), **JUDGEMENT** (mine).
S01, S02 and S03 are invented students. I use them as leads, never as proof of demand.

---

## 1. The design in 15 lines

1. One quiet row, "Compte et synchronisation", in the first section of Settings. No badge, no card, no message anywhere else.
2. After sign-in there is **one** sheet at most. It appears when the account is empty, or when this device and the account hold different timetables. Otherwise nothing is asked.
3. In a normal week the student sees nothing about sync. No spinner, no icon, no "synced" message.
4. **The last thing you typed wins**, field by field, even if it reaches the server late. A change loses only if another device typed the same field later and this device had not seen it.
5. **An edit made after a delete brings the item back whole.** Ticking, moving or recolouring does not. Deleted content is kept 30 days.
6. Removing a calendar removes it everywhere, and the dialog says so, counts the tasks that lose their class, and offers to hide it instead.
7. A first merge can be undone for 30 days: the device keeps a copy of what it held before.
8. On a shared computer the account lives in memory only. Closing the browser is enough to leave no trace of the timetable.
9. On the student's own computer the web keeps a local queue, like the phone.
10. When a session ends, the app keeps working. The line already on Home adds "Synchronisation en pause", for people who had signed in, and only for them.
11. Mechanism: one `POST /v1/sync`, one generic record table, one counter per account, one time stamp per field, one small shared package.
12. Mobile captures edits with generated SQLite triggers, so no edit can be forgotten silently (X05).
13. Before any account exists, everyone gets: refresh on return to the app, tasks that follow their class, no alerts for hidden classes, and hidden events, personal events and tasks on the web.
14. The web gets a small task list. A student would not accept tasks that can only be found by opening each class.
15. Refused for good: sharing, encryption by password, backup files, conflict screens, account switcher, any invitation to sign in.

---

## 2. The student's experience, moment by moment

### 2.0 Information architecture, checked against the real screens

**Mobile (OBSERVED in code).**

| Place | Today | Change |
| --- | --- | --- |
| `mobile/src/features/settings/ui/settings-screen.tsx`, section "Calendriers" | Row "Calendriers", value "3 calendriers", then the weekends switch | Add one row after the switch: **Compte et synchronisation**. No value when signed out. "Connecté" or "En pause" when signed in. `NativeListRow` already has `value` |
| `mobile/src/app/account.tsx` | Does not exist | The one new screen: signed out, signed in, paused |
| Arrival sheet | Does not exist | The one new sheet, three variants (2.3) |
| `mobile/src/features/school-selection/ui/school-picker-screen.tsx`, list header | Card "Je ne trouve pas mon établissement" | On first launch only, a second plain row: "J'ai déjà un compte TimeCalendar" |
| `mobile/src/features/home/ui/home-screen.tsx:426-437` | "Mis à jour à 8:12" | Signed in and paused only: " · Synchronisation en pause", and the line opens the account screen |
| `user-calendar-detail-screen.tsx` | `Alert` before deleting | New text when signed in (2.7) |
| Tasks | `tasks-hub` | New group "Tâches sans cours" at the end |

Why the "Calendriers" section and not "Préférences": in S03 four invented students looked for sync in Settings, Calendriers first. The row sits next to what it protects. If the owner dislikes it there, "Préférences" after Notifications is the fallback.

**Web (OBSERVED in code).**

| Place | Today | Change |
| --- | --- | --- |
| `ToolbarMoreMenu.tsx` | Always visible, also on the welcome screen. "Synchroniser" refreshes the school feed | Rename that item **"Actualiser"** first. Add "Compte et synchronisation" above the theme items |
| `CalendarSidebarContent.tsx`, storage line | "Enregistré uniquement dans ce navigateur…" | The state line when signed in, and it opens the account sheet |
| `WelcomeEmptyStateUI.tsx` | Two cards and the storage line | A plain text link under them: "J'ai déjà un compte TimeCalendar" |
| Account sheet | None | `ResponsiveSheet` from `design/`. No new page |
| Website navigation (`navigationItems.ts`) | No sign-in | Unchanged. "Se connecter" there would suggest that an account is needed (R07) |

**Design system.** `design/src/components` has AppButton, EmptyState, PageHeader, ResponsiveSheet, StatusBadge, SurfaceCard, Toaster. Missing: a sectioned list, a date-time field and a checklist row. All three are needed for web parity, none for accounts.

**The budget.** New for accounts: one screen, one sheet, one sign-out sheet, one deletion screen, two rows, one suffix on an existing line. Everything else in this section uses what exists. If a later idea needs a seventh element, it has to replace one.

### 2.1 Finding the option without being pushed

- **Expects:** nothing. A student who never wants an account must never learn that one exists, unless they read Settings.
- **Sees:** the row. Behind it:

> FR: **Compte et synchronisation**
> TimeCalendar fonctionne entièrement sans compte. Un compte sert à retrouver vos calendriers et vos modifications sur un autre appareil ou un nouveau téléphone.
> [Continuer avec Apple] [Continuer avec Google] [Continuer avec une adresse e-mail]
> *Enregistré dans le compte : calendriers, noms et couleurs des matières, notes, cours masqués, événements personnels, tâches, examens marqués. Nos serveurs sont en Allemagne. Ni publicité, ni revente.* [Politique de confidentialité]
>
> EN: **Account and sync**
> TimeCalendar works fully without an account. An account lets you find your calendars and your changes on another device or a new phone.
> [Continue with Apple] [Continue with Google] [Continue with an email address]
> *Saved in the account: calendars, subject names and colours, notes, hidden classes, personal events, tasks, marked exams. Our servers are in Germany. No ads, no resale.* [Privacy policy]

- **Must never happen:** a badge, a dot, a card, a notification, a "Désactivé" value that reads as something to repair. (R07 proposes "Désactivé". I drop it: a state word on something the student never asked for is a small push.)
- **Rule and mechanism:** the row exists only when the server flag `cloud-sync-enabled` allows it, or when somebody is signed in. When the flag service does not answer, keep the last known answer.
- **Owner to confirm:** the first-launch row on the school picker. It is not a proposal to sign in, it is the only way for a returning student on a new phone to avoid importing everything again. S01 says re-importing is the real competitor of this feature.

### 2.2 Signing in with Google, Apple or email

- **Expects:** Google or Apple: two taps. Email: an address, a password, and the app again.
- **Sees:** three buttons, Apple first on iPhone, Google first on Android. Google and Apple open directly (`kc_idp_hint`). No name asked, no profile, no "bienvenue".
- **Must never happen:** a dead page; an account taken over by somebody who registered the address first; a second account the student does not notice; a stolen phone that keeps receiving changes with no way to stop it.

**The email path, page by page (X04 3.6).** Every page belongs to our Keycloak theme. The app gains no screen.

| # | Where | FR | EN |
| --- | --- | --- | --- |
| 1 | Sheet | Adresse e-mail, mot de passe, [Se connecter], [Première fois ? Créer un compte], [Mot de passe oublié ?] | Email address, password, [Sign in], [First time? Create an account], [Forgot password?] |
| 2 | Sheet | Votre adresse e-mail. *Ce n'est pas le compte de votre établissement.* [Recevoir le lien] | Your email address. *This is not your school account.* [Send me the link] |
| 3 | Sheet, waits | **Ouvrez le mail envoyé à {adresse}.** Choisissez votre mot de passe, puis revenez ici. [C'est fait] · Rien reçu ? Regardez dans les indésirables. [Renvoyer] [Changer d'adresse] | **Open the email sent to {address}.** Choose your password, then come back here. [Done] · Nothing yet? Check your spam folder. [Send again] [Change address] |
| 4 | Safari | Confirmez votre adresse : {adresse} [Continuer] | Confirm your address: {address} [Continue] |
| 5 | Safari | Choisissez un mot de passe pour TimeCalendar. [Enregistrer] | Choose a password for TimeCalendar. [Save] |
| 6 | Safari | **C'est prêt.** Retournez dans TimeCalendar et entrez ce mot de passe. | **All set.** Go back to TimeCalendar and enter this password. |
| 7 | Sheet | **Entrez le mot de passe que vous venez de choisir.** Pas encore choisi ? [Choisir un mot de passe] | **Enter the password you just chose.** Not chosen yet? [Choose a password] |

Seven pages and a mail, against two taps. That is why Google and Apple stay above. On Android step 5 returns to the app by itself, if the mail opens in the same browser. Otherwise the path is the iPhone one.

**Where it can break.**

| The student | What happens |
| --- | --- |
| Comes back too early | Same page 3. Three reloads sent no extra mail (OBSERVED, X04 `06d`) |
| Comes back when done | Page 3 reloads when it becomes visible. **[C'est fait] does the same by hand**, so the path does not depend on an event nobody has seen fire on an iPhone |
| Finds the address field empty on page 7 | The page remembers the address in its own tab and fills it in (untested) |
| Closed Safari at page 5 | Address confirmed, account without a password. Only a new mail repairs it: [Choisir un mot de passe] on page 7 is "forgot password" with the address filled in |
| Closed the sheet, or the phone killed the app | The account screen, signed out, no message. The email button again, then address and password (OBSERVED to work) |
| Opens the link on another device | Same as Safari |
| Opens it after 24 hours | "Ce lien n'est plus valable. Demandez-en un autre dans TimeCalendar." / "This link has expired. Ask for a new one in TimeCalendar." |
| Starts again with the same address | **A trap:** the address now exists, so Keycloak refuses it as already used. That message therefore carries the way out: "Cette adresse a déjà un compte. Déjà venu avec Google ou Apple ? Utilisez le même bouton. Sinon : [Recevoir un nouveau lien]" / "This address already has an account. Used Google or Apple before? Use the same button. Otherwise: [Send me a new link]". The button is "forgot password". Not tested for an address that was never confirmed |
| Opens it twice, or a mail scanner opens it first | "Votre adresse est déjà confirmée. Retournez dans TimeCalendar." / "Your address is already confirmed. Go back to TimeCalendar." A scanner only sees page 4, so page 4 stays |
| Forgets a password later | The same mail, then page 5, page 6 and the sign-in form |

**Would a six-digit code be better? Yes.** Three pages, no Safari, nothing to come back to. The official guide of Keycloak describes only links (whole text searched, https://www.keycloak.org/docs/latest/server_admin/, 2026-12-23). A code needs a third-party or home-made extension in the login server that other products share. So: links first, and the count of email sign-ups that start and never reach the app decides (section 12).

**The five sign-in problems of X04, and what the first version does.**

| Problem | First version? | How, and the screens it costs |
| --- | --- | --- |
| 1. The password is chosen in Safari | **Must solve** | The path above. 0 new app screens, 7 reworded pages |
| 2. Google first, password later: "wrong password" with no hint | **Must solve** | One sentence, the same for **every** failure, so it reveals nothing about who has an account: "Adresse ou mot de passe incorrect. Déjà venu avec Google ou Apple ? Utilisez le même bouton." / "Wrong address or password. Used Google or Apple before? Use the same button." Both buttons are on that page. The "already used" message above says it too. 0 screens |
| 3. Google, then Apple with a hidden address: a second, empty account | **Must solve** | Variant A of 2.3 stops the student **before** anything is uploaded. [Utiliser un autre compte] also deletes the empty account just made, so that this Apple identity is free again. 0 extra screens |
| 4. "Change password" and "link Apple" begin with a new sign-in | **No** | Neither row exists. "Mot de passe oublié ?" changes a password. Linking comes later, with one sentence before it: "Vous devrez d'abord vous reconnecter." |
| 5. A reset does not sign out a stolen phone | **Must solve, but not with X04's default** | See below. 0 screens |

**Problem 5: I leave the box unticked, against X04 4.** Sessions last 400 days, so passwords are mostly forgotten while signing in on a **second** device, with the phone still signed in. A ticked box would pause that phone in the most ordinary case, and the student would not know why. And students who use Google or Apple never see the box. So the real answer is a line in the account screen, on the phone and on the web: **"Se déconnecter partout"**. The box keeps plain words: "☐ Déconnecter mes autres appareils. À cocher si un téléphone a été perdu ou volé." / "☐ Sign out my other devices. Tick this if a phone was lost or stolen." OWASP accepts asking after an ordinary reset, and wants sessions ended when an account may be compromised (Forgot Password Cheat Sheet, read 2026-12-23): that is the case the sentence names. *The security reviewer may overrule me: it is one attribute in one page.*

**Rules behind it.** The link lives 24 hours. The password is chosen after the link, which blocks the takeover (X04 3.4): the old form stays off. Send `max_age=0`, never `prompt=login` (X04 3.8). A paused device remembers its method, so [Se reconnecter] opens Google, Apple or the filled-in address directly, and nobody picks the wrong button there.

### 2.3 Arriving: the first merge on a second phone, tablet or laptop

- **Expects:** "My things are here." The student does not think of it as a merge. The ordinary case is a device where the same timetable is already imported (S01), because that is what people do today.
- **Must never happen:** the same timetable twice; a note overwritten in silence; a sister's timetable joining the account; anything uploaded before the student knows which account it goes to; "0 tâche" on the screen while events are still loading.

**One sheet, three variants. Nothing is uploaded before the variant is known.**

| Case | What the student sees |
| --- | --- |
| **A. The account is empty** | The sheet, to confirm the account |
| **B. The device is empty, or every calendar on it is also in the account** | No question |
| **C. The device and the account hold different timetables, or the device holds data from another account** | The question |

**Variant A.** It covers "first account ever" and "wrong account" with the same words.

> FR: **Ce compte est vide**
> Vous êtes connecté avec Apple : lea.m@example.fr
> Les données de ce téléphone y seront enregistrées : 2 calendriers, 4 événements personnels, 7 tâches.
> *Vous aviez déjà un compte ? Vous avez peut-être utilisé une autre méthode de connexion ou une autre adresse.*
> [Continuer] [Utiliser un autre compte]
>
> EN: **This account is empty**
> You are signed in with Apple: lea.m@example.com
> The data on this phone will be saved to it: 2 calendars, 4 personal events, 7 tasks.
> *Already had an account? You may have used another sign-in method or another address.*
> [Continue] [Use another account]

On an empty device the third line disappears. A relay address reads "Apple (adresse masquée)" / "Apple (hidden address)", because the student has never seen an address made of random letters. The hint is always there: the student with a full phone and the wrong Apple account is exactly the one who needs it.

**Variant B.** On an empty device:

> FR: **Vos données arrivent**, then **Tout est là.** 3 calendriers, 14 événements personnels, 22 tâches. *Les notifications et les rappels se règlent sur chaque appareil.* [Régler les notifications] [Terminé]
>
> EN: **Your data is on its way**, then **Everything is here.** 3 calendars, 14 personal events, 22 tasks. *Notifications and reminders are set on each device.* [Set up notifications] [Done]

On a device that already had the timetable, the account screen simply says "À jour". No sheet.

**Variant C.**

> FR: **Que faire des données de cet appareil ?**
> Dans votre compte : L3 Info, Anglais B2 · 22 tâches
> Sur cet appareil : 4e B Collège Jean Moulin · 6 tâches
> *(tablet and browser only)* Vous partagez cet appareil ? Vérifiez que ces calendriers sont les vôtres.
> [Tout réunir] Les calendriers de cet appareil rejoignent votre compte et apparaissent sur vos autres appareils.
> [Garder seulement les données du compte] Les données de cet appareil sont mises de côté pendant 30 jours, puis effacées.
> [Annuler]
>
> EN: **What should happen to the data on this device?**
> In your account: L3 Info, Anglais B2 · 22 tasks
> On this device: 4e B Collège Jean Moulin · 6 tasks
> *(tablet and browser only)* Do you share this device? Check that these calendars are yours.
> [Combine everything] The calendars on this device join your account and appear on your other devices.
> [Keep only the account's data] The data on this device is set aside for 30 days, then erased.
> [Cancel]

When the device's data came from another account, the title becomes "Ces données viennent d'un autre compte" / "This data comes from another account". The buttons do not change.

**Why no question in case B, although R10 J11 asks whenever both sides hold data.** Same school feed means same student. The question would be asked in the most common case, and there it has only one sensible answer. A question that always has the same answer teaches people to tap without reading, and then it no longer protects the shared tablet. JUDGEMENT.

**What "combine" does, value by value.**

| Data on both sides | Result |
| --- | --- |
| Same school feed, two imports | One calendar. The account's name and colour are kept |
| Same field with two values | The account's value |
| Field never filled in the account, filled here | The device's value |
| Field **cleared** in the account, filled here | It stays cleared (R10 1.1) |
| Two different notes on one subject | Both, one under the other. A note is the only thing that cannot be found again by looking |
| Personal event with the same title, start and end | One event, with the tasks of both |
| Everything else | Both |

**Cleared notes that come back (R10 1.1), answered.** There are two different situations and only one is a merge:

- *A device joining an account for the first time.* The server knows "never set", "set" and "cleared" as three states. "Cleared" is a value, so it wins like any account value.
- *A device returning to its own account* (session ended, signed out with "keep", app update). This is not a merge at all. The device sends its queue and **never fills gaps**, so an old note cannot come back. After "keep" it also downloads everything once, because a delete made while signed out was not recorded and the item has to return. Resuming from the old cursor there is a planted bug in X01 (X-5), and my first text had it.

**Undo.** In variants B and C, when the device held anything, it writes a copy of its own data before joining. For 30 days the sign-out sheet offers to put it back (2.12). This single mechanism repairs the shared tablet, the wrong button and the wrong account. It never touches the account.

- **Rule and mechanism:** download everything to a staging area, compare feeds on the server (the device knows tokens, not feeds), decide the variant, write the copy, then join in one local transaction, then upload. "Tout est là" appears only when the account data **and** the classes of its calendars are stored. Until then tasks have no class to join (`tasks-hub/data/selectors.ts:69-78`), and any count would be wrong. Setting `onboarding.firstLaunchHandled` belongs to the same step, or the student is sent to the school picker again (R03).

### 2.4 A normal week

- **Expects:** to add a task on the laptop in the library, and see it on the phone on the bus.
- **Sees:** the task.
- **Must never happen:** a spinner for sync; a banner "synchronisé"; opening the phone one minute later and not seeing the task.
- **Rule and mechanism:** an edit is stored on the device first and leaves 2 seconds after the last keystroke. The device asks for news at launch, at **every** return to the front (at most once per 30 seconds), when the network comes back, on pull to refresh, and every 5 minutes while the screen is open.
- **Where I differ from X05 5:** it reuses the 5 minute cooldown of the school refresh. That is right for school calendars and wrong here. "I typed it a minute ago on my laptop" is the moment that decides whether the student believes in sync, and an empty pull costs about 0.5 ms on the server (R04).
- **School timetable too:** returning to the front refreshes the school calendars when the last success is older than 15 minutes. Today it happens only after a failed attempt (OBSERVED, `mobile/src/features/calendar/data/sync/startup.ts`). This helps everybody and ships first.

### 2.5 A conflict

- **Expects:** the last thing I typed. Every invented student gave that meaning to "last" (S01).
- **Sees:** nothing. No dialog, no copy "(2)", no message.
- **Must never happen:**
  1. On Monday the phone, offline, renames an event "Exposé". On Wednesday the laptop renames it "Exposé reporté". On Friday the phone finds Wi-Fi, and "Exposé" wins. This is exactly what arrival order does (R01 4.3).
  2. The student types A, then B, on one phone, and gets A back because the phone's clock moved.
- **Rule:** *a change loses only if another device typed the same field later, and this device had not seen it.* Different fields never fight.
- **Mechanism:** each change carries what the device had seen (its cursor) and how long ago it was typed. Section 3, point 1.

### 2.6 A deleted event

- **Expects:** deleted means gone everywhere, "Annuler" means exactly as before, and an event I changed after that delete is not lost. In S03, six of eight invented students expected the later edit to survive.
- **Sees:** the message that exists today, with [Annuler], for personal events too: "Événement supprimé. [Annuler]" / "Event deleted. [Undo]".
- **Must never happen:** an event that comes back empty, or without its tasks; a deleted event that returns because somebody ticked an old task on another device; an undo that creates a copy.
- **Rule:** the later action wins. Only an edit of the **content** (title, time, place, notes, task text) revives. Ticking, order and colour do not. The revived item is complete, with the tasks that were deleted with it.
- **Mechanism:** the server keeps deleted content for 30 days, then blanks it and keeps only "deleted". Google Calendar's bin also keeps 30 days (https://support.google.com/calendar/answer/37113, read 2026-12-23). There is no "recently deleted" screen in the first release: the undo covers seconds, support can restore within 30 days, and a screen has to earn its place with real requests.

### 2.7 Removing or hiding a calendar, here or everywhere

- **Expects:** S01 and S03 disagree between "here" and "everywhere", so the dialog must say it.
- **Sees, signed in:**

> FR: **Supprimer « TD2 Info » ?**
> Il sera supprimé de tous vos appareils connectés à ce compte. 4 tâches liées à ses cours resteront dans « Tâches sans cours ».
> [Masquer plutôt] [Supprimer] [Annuler]
>
> EN: **Delete "TD2 Info"?**
> It will be deleted from all your devices signed in to this account. 4 tasks linked to its classes will stay in "Tasks without a class".
> [Hide it instead] [Delete] [Cancel]

- **Sees, signed out:** the same without the first sentence. The sentence on tasks appears only when the count is above zero.
- **Must never happen:** homework disappearing without a word. Another person's calendar vanishing because they share the link.
- **Group change in October (R10 X2), answered.** The student removes TD2 and adds TD5. Tasks on a session with the same title and start in TD5 follow on their own (2.14). The others go to "Tâches sans cours", with their old class name and date, and "Rattacher à un cours". The dialog has announced the number.
- **"Here only":** hiding a calendar also follows the student, because "everything the student changed follows them" is the owner's rule. "Only on this device" is left out and named as a gap in section 11. R10 4.2 defers it too.
- **Rule and mechanism:** a client can never delete the server's calendar. "Remove" deletes the student's subscription. Section 3, point 7.

### 2.8 A paused sync

- **Expects:** the app to work, and to know since when it stopped. Bear is punished in reviews for silent disconnects (R07). Seven of eight invented students found a message only in Settings too hidden (S03).
- **Sees:** on Home, signed-in students only: "Mis à jour à 8:12 · Synchronisation en pause" / "Updated at 8:12 · Sync paused". One tap opens:

> FR: **Synchronisation en pause depuis le 12 mars**
> TimeCalendar continue de fonctionner. Vos modifications restent sur ce téléphone et seront envoyées quand vous vous reconnecterez.
> [Se reconnecter] [Se déconnecter]
>
> EN: **Sync paused since 12 March**
> TimeCalendar keeps working. Your changes stay on this phone and will be sent when you sign in again.
> [Sign in again] [Sign out]

- **The four states**, all in the account screen. Only the last one ever leaves it:

| State | FR | EN |
| --- | --- | --- |
| Normal | À jour. Dernière synchronisation à 14:05. | Up to date. Last synced at 14:05. |
| Offline | Hors ligne. Vos modifications partiront à la prochaine connexion. | Offline. Your changes will be sent when you are back online. |
| Our problem | La synchronisation n'a pas abouti. Vos modifications restent sur ce téléphone. Nouvel essai automatique. | Sync did not go through. Your changes stay on this phone. It will try again on its own. |
| Session ended | En pause depuis le 12 mars | Paused since 12 March |

- **Must never happen:** a push, a modal, a red dot, a loss of waiting edits, or the "en pause" line for somebody who never signed in. A server problem on our side must not make 100% of signed-in students read a warning on Home: that state stays in the account screen.
- **Rule and mechanism:** only Keycloak's `invalid_grant` ends a session. A 401 from our API, a hotel Wi-Fi page or a 503 never does (R10 Y7). Reconnecting to the same account asks nothing.
- **Is this a nudge?** The owner said not to push for sign-in. This student asked for sync and believes it runs. Telling them that it stopped is honesty, not promotion. **Owner to confirm**, default yes.

### 2.9 A library computer

- **Expects:** to check the timetable, and to leave nothing behind, even when they forget to sign out.
- **Sees:** in the web account sheet, before the buttons, an unticked box:

> FR: ☐ Rester connecté sur cet ordinateur. À cocher seulement s'il est à vous.
> EN: ☐ Stay signed in on this computer. Tick only if it is yours.

After sign-out:

> FR: **Vous êtes déconnecté.** Il ne reste rien de TimeCalendar dans ce navigateur. Si vous avez utilisé Google ou Apple, déconnectez-vous aussi de leur site sur cet ordinateur.
> EN: **You are signed out.** Nothing from TimeCalendar is left in this browser. If you used Google or Apple, also sign out of their site on this computer.

- **Must never happen:** the next person clicks "Se connecter" and lands in this account (R10 X13). A timetable that stays on disk. A question about merging the library's own leftover calendar.
- **Rule and mechanism, box unticked:**
  - The account's data lives **in the tab's memory only**. Nothing goes to IndexedDB. Whatever the browser already held without an account is neither shown nor merged nor touched.
  - Edits are sent at once. If one is still waiting, the browser asks before closing the tab.
  - The session ends with the browser, and after 12 hours at most.
  - Always ask Keycloak for an offline session, on the web too. X04 (summary 7) observed that the browser then keeps **no** Keycloak session, so even a student who closes the lid without signing out leaves no open door at our side. Sign-out also revokes it. We cannot close the Google session, so we say it.
- **Later tick:** the account sheet shows "Session temporaire. Rien n'est gardé sur cet ordinateur. [Rester connecté]". That runs the arrival of 2.3.

### 2.10 A shared family tablet

The chain found by S01 3.6: Théo signs in on the family tablet, joins everything, deletes "that strange calendar" on his phone, and it disappears from his sister's tablet.

| Step | What this design does |
| --- | --- |
| Théo signs in | His account has L3 Info, the tablet has 4e B. Different timetables, so variant C, with both names |
| He reads | "Vous partagez cet appareil ? Vérifiez que ces calendriers sont les vôtres." |
| He picks "Garder seulement les données du compte" | His sister's data is set aside, not erased. When he signs out, the tablet can become hers again |
| He picks "Tout réunir" anyway | Her calendar enters his account. He can still delete it. On the tablet, "Remettre cette tablette comme avant" brings hers back for 30 days |

- **Must never happen:** her data leaving the tablet for good within the month. After 30 days it is gone: accepted.
- **What we do not build:** two profiles on one device. The sister can keep her own timetable by using the web, or her own phone.
- **Also a legal point:** she may be under 15 (R10 X7), one more reason to show names before anything is uploaded.

### 2.11 A new phone

| Case | What happens |
| --- | --- |
| Same system, restored from the phone's own backup | Everything is there already. The sign-in is not, because the token never enters a backup. The student sees "En pause", reconnects, no question. The phone takes a new device id (R10 K13) |
| iPhone to Android, or no backup | School picker, "J'ai déjà un compte TimeCalendar", sign in, "Vos données arrivent", "Tout est là" |
| Old phone lost, and never had an account | Nothing to find. The account screen must not promise otherwise. Variant A says "Vous aviez déjà un compte ?" |

- **Must never happen:** an empty home that says "0 tâche"; the student importing the timetable again because nothing told them to wait; duplicates when they did import first (variant B merges it).

### 2.12 The wrong account, and leaving

- **Wrong account:** variant A shows the method and the address before anything is uploaded. "Utiliser un autre compte" deletes the account if it is less than a day old and never held anything, then opens the three buttons again.
- **Sign-out on a phone:**

> FR: **Se déconnecter ?** Votre compte et vos autres appareils ne changent pas.
> [Garder les données sur ce téléphone] Vos prochaines modifications ne seront plus envoyées.
> [Retirer les données de ce téléphone] Vous les retrouverez en vous reconnectant.
> *(only while the copy exists)* [Remettre ce téléphone comme avant le 12 mars] Les données présentes avant votre connexion reviennent.
> [Annuler]
>
> EN: **Sign out?** Your account and your other devices do not change.
> [Keep the data on this phone] Your next changes will no longer be sent.
> [Remove the data from this phone] You will find it again when you sign back in.
> *(only while the copy exists)* [Put this phone back as it was before 12 March] The data that was here before you signed in comes back.
> [Cancel]

- **With unsent edits**, "Retirer" first tries to send, then says: "3 modifications n'ont pas été envoyées. Si vous continuez, elles seront perdues. [Réessayer] [Retirer quand même] [Annuler]" / "3 changes were not sent. If you continue, they will be lost. [Try again] [Remove anyway] [Cancel]".
- **On the web**, sign-out always removes. No question, except the "comme avant" button when a copy exists.
- **Coming back after "keep":** same account, no question. Edits made meanwhile are sent. Deletions made while signed out are not, and the item comes back. One surprise is better than an old phone in a drawer emptying the account (R06, X01's core does the same).
- **"Se déconnecter partout"** / "Sign out everywhere" is one line at the bottom of the account screen, on the web too. Its confirmation is honest about a stolen phone: "Vos autres appareils ne recevront plus rien. Ce qu'ils contiennent déjà y reste." / "Your other devices will receive nothing more. What they already hold stays on them."

### 2.13 Deleting the account

> FR: **Supprimer votre compte ?**
> Votre compte et tout ce qu'il contient seront effacés de nos serveurs. Les copies de sécurité disparaissent en 30 jours. Vos données restent sur ce téléphone, et vos autres appareils gardent les leurs.
> [Supprimer mon compte] [Annuler]
>
> EN: **Delete your account?**
> Your account and everything in it will be erased from our servers. Backup copies disappear within 30 days. Your data stays on this phone, and your other devices keep theirs.
> [Delete my account] [Cancel]

- **Must never happen:** data erased from the devices; "supprimé" shown while the server has done nothing; the account coming back because another phone pushed again (R04 saw 147 of 150 come back with a naive guard).
- **Rule:** the same button in the app and on `timecalendar.app/account-deletion`. No password asked again: students who used Apple have none, and a stolen unlocked phone already shows everything. The screen says "effacé" when our data is really gone. Keycloak follows by a retrying job (section 7).
- **Other devices:** "Ce compte a été supprimé. Vos données restent sur cet appareil." / "This account was deleted. Your data stays on this device." Then they behave as never signed in.

### 2.14 Without an account: phone and web

This is the largest gain of the project for most students, because most will never sign in.

| Moment | Today | After |
| --- | --- | --- |
| The school moves a class | Tasks, hidden marks and exam marks hang on an id that names a **position** in the timetable (X02) | They follow the class when title, time and place say it is the same. Otherwise tasks are listed under "Tâches sans cours", never attached to a wrong class |
| A hidden class changes room | The phone still rings (R10 5) | It does not ring |
| The app comes back to the front | Old timetable until relaunch | Fresh within seconds |
| On the web, the student hides a class, adds a dentist appointment or a task | Impossible | Possible, kept in this browser |
| On the web, "what is due this week?" | Nothing | A "Tâches" button opens a sheet |

**A hidden class that still sends an alert, answered.** R10's default is to leave it. I disagree. "I hid it and it still rings" is a broken promise to people who will never have an account, and with sync it becomes worse: hidden on the laptop, ringing on the phone. The change items carry `uid` and `title` (OBSERVED, `server/src/modules/notification-pipeline/models/merge-calendar-changes.ts`), so the filter is one step after `filterByDaysAhead` in `notification-drain.service.ts:51`. The device sends its hidden ids and titles with its push registration, which already exists per FCM token and is not linked to any account.
*Cost, stated plainly:* the server learns which classes an anonymous device hides. The privacy policy needs one sentence, and the "nothing leaves your phone" texts must be checked. If the owner refuses that, the fallback is R10's default plus a footer on the hide screen: "Les alertes de changement restent actives pour ce cours."

**Tasks on the web, answered.** X03 leaves the hub out, and adds that it is the one students would miss. Would a student accept that? **No.** A checklist hidden inside a class two weeks away is a reminder that does not remind. Parity of data without a way to see it is parity for engineers. But the full hub (1,000 to 1,380 lines) is not needed either. Build one sheet: En retard, Cette semaine, Plus tard, Sans cours. Tick, and open the event. No quick add, no filters. About 300 to 400 lines (JUDGEMENT).

**Too long to sync (R10 Y3), answered.** Limits go into the forms before sync exists, with a counter near the end. An old imported text above the limit stays on the phone, uncut, and the item itself says: "Trop long pour être synchronisé. Raccourcissez-le pour le retrouver ailleurs." / "Too long to sync. Shorten it to find it elsewhere." It does not block anything else.

### 2.15 Where the simplest protocol would betray the student

| Simplest choice | The betrayal | What it costs to avoid |
| --- | --- | --- |
| Arrival order at the server | Monday's title replaces Wednesday's | One stamp per field, one comparison |
| Delete always wins | An edit typed after the delete vanishes with the event | Content kept 30 days, one more comparison |
| Whole records | Two devices edit title and place, one is lost | Per-field changes (R01: 95.6% bad runs with whole records) |
| Web online-only | A task typed in the train tunnel is refused | Nothing: the queue is smaller than the online-only code (X03 2) |
| Always ask, or never ask, at first sign-in | Either a pointless question for everyone, or the sister's timetable | One server call to compare feeds |
| "Fill the gaps from the phone" at each full download | Cleared notes come back (R10 1.1) | Treat "returning" as continuing, not merging |
| Capture edits in each repository | A forgotten call: the edit never leaves, and nobody sees it | Generated triggers (X05) |
| One cooldown for everything | "I typed it a minute ago and it is not there" | A second, shorter cooldown |

---

## 3. Answers to the 12 points

### 1. Conflict unit and winner

**Answer: per field. The last thing typed wins.** The server applies a change unless all three are true: the stored value came later than what this device had seen, another device wrote it, and it was typed later.

```ts
// stored: { version, typedAt, device } for this field.   change: { base, typedAt }
const loses =
  stored.version > change.base &&      // this device had not seen the stored value
  stored.device !== request.device &&  // and did not write it itself
  stored.typedAt > change.typedAt      // and it was typed later. A tie goes to the change that arrives
```

`typedAt` is computed by the server: `min(now, now - (sentAt - at))`, where `sentAt` and `at` are both read on the device. A clock that is wrong by hours or years therefore has no effect. `base` is simply the device's cursor when the student typed.

**Evidence I produced (OBSERVED, in memory, nothing saved).** One record, three fields, three devices with clocks up to two hours wrong, long offline periods, 25% lost answers. It is a stress mix: the shares compare rules, they do not predict real life.

| Rule, 20,000 histories each | Final value is not the last typed | A value the device had replaced came back |
| --- | --- | --- |
| Arrival order | 57.6% | 0% |
| Device clock, as sent | 3.4% (19.6% if clocks are changed by hand) | 0% (1.2%) |
| **This rule** | **0%** (1.8% if clocks are changed by hand) | **0%** (0%) |

- **X01 must be read with this.** Its working files plant "last write by client clock" as a mutant (V3), and it fails: a phone whose clock moved back loses its own second edit. That is why the first two lines of the rule exist. The rule is not V3. X01's simulator has not run it: **it must, before this point is final.**
- **Established practice:** Android's own guide describes last write wins with time stamps attached by the devices (https://developer.android.com/topic/architecture/data-layer/offline-first, read 2026-12-23). Todoist and Figma use arrival order (R01 4.2). Both schools exist.
- **Strongest counter-argument:** arrival order needs no stamps, cannot be fooled by any clock, and X01 and R10 J2 choose it. The Monday-Friday case needs one person, one field, two devices and a long offline period. It is rare. **My reply:** when it happens, the student sees an old text replace a new one, for no visible reason, days later. That is the story people tell about sync. The price is one `jsonb` column and about 40 lines.
- **What still fails:** a clock changed by hand between typing and sending. Accepted.

### 2. Delete, undo, retention

**Answer: the later action wins, with the same comparison.** "Deleted" is one more stamped value on the record, next to its fields. Content edits revive, other edits do not.

- **A trap my own model found:** my first version threw away an edit that lost against a delete. When a later edit then revived the event, the student's earlier edit was missing, and an old value was back (2% of histories). **Fields must always be merged, also on a deleted record.** A second, later delete must raise the stamp. With both, 60,000 histories lost no later edit and undid no later delete.
- **Undo:** same id. The client writes the record again, and an edit by the same device after its own delete wins by rule. Mobile already re-inserts the same uuid (`tasks-hub/data/hooks.ts`, `restoreTask`), so no `restore` command is needed. R10 J9 wants a new id for tasks because deletes are final there. They are not here.
- **Retention:** content 30 days, then blank. The word "deleted" for the life of the account. After 30 days a late edit loses.
- **Strongest counter-argument:** "delete wins" (R10 J3, Todoist, Figma) is simpler, and a deleted thing that returns looks like a bug. **My reply:** the two errors are not equal. Deleting again is one tap. Retyping what you wrote is not possible when you no longer know it is gone.

### 3. Web when signed in

**Answer: the local queue, on a computer the student calls theirs. Memory only on any other.** One store interface, two adapters: Dexie and memory. The memory adapter also serves the tests.

- **R10 J13 against X03 Part 2, decided:** from the student's side it is not close. Online-only refuses an edit in the train, on weak library Wi-Fi, or during our deployment. X03 also measured the queue as the smaller option, 230 to 370 lines against 350 to 580.
- **Strongest counter-argument:** a queue on a laptop that is closed for three weeks sends old edits later. With arrival order that would hurt. With point 1 they lose to anything typed since.
- **Unsolved:** Safari deletes a site's storage after 7 days without a visit (R10 K14). An edit made offline and never sent can disappear. Rare, accepted, written in the help page.

### 4. Personal events and checklist order

**Answer:** start and end are **one** field, `time`. Title, place, notes and colour are separate. The form sends only what changed. Task order is a position between its neighbours (a short text key), with ties broken by id. Adding, ticking, renaming and moving are independent.

- **Strongest counter-argument:** a changed start with an unchanged length feels like two facts. But two separate fields can build an event that ends before it starts (R06, X01 mutant R06-8).

### 5. First sign-in with data on both sides

**Answer:** section 2.3. Ask only when the timetables differ, the account is empty, or the data belongs to another account. Same rule on phone, tablet and browser. The account's value wins a direct clash, two notes are both kept, cleared stays cleared. A copy allows undo for 30 days.

- **Support from X01's working files** (`results/order.txt`): two full phones joining one account in either order gave the same set of records in 60 pairs out of 60. In 7 of them a field differed, because the first to join wins.
- **Strongest counter-argument:** R10 J11 asks each time both sides hold data, which is simpler to explain and safer if two people share one school feed on one tablet. **My reply:** twins in the same class get the copy.
- **Second counter-argument:** the account winning contradicts "the last thing typed wins". True. Before the first sign-in the device has no trustworthy times for old edits, so the sheet says what happens instead of pretending.

### 6. Server storage and validation

**Answer: one generic table of records**, with values and stamps in `jsonb`, plus one real table for the link to school calendars. One file, `client-core/kinds.json`, lists the kinds, their fields, limits and whether an edit revives. The server is the authority, the clients read the same file for form limits.

- Validation is per change. A bad field is refused alone. The batch never fails because of one record.
- Unknown fields from a newer client are stored and returned, within the size limit. Unknown kinds are refused as `unsupported` and stay in the client's queue.
- **Strongest counter-argument:** seven typed tables give constraints and readable SQL. But the server never queries inside this data, it stores and returns it. Every new field would need a migration on three sides.

### 7. Calendars

**Answer: nobody can delete a shared server calendar from a client. The server forgets it when nobody needs it.**

| Who | What "remove" does |
| --- | --- |
| Signed-in student | Deletes the subscription record. It disappears from all their devices. The server link is dropped |
| Signed-out holder | Removes it from this device and tells the server "I no longer need it" |
| Old app version (`POST /v1/calendars/delete`, token only) | Same endpoint, new meaning: "forget in 30 days, unless somebody still uses it". Harmless for ever |
| 365-day purge | Skips any calendar linked to an account |

- **This must land before #706 reaches production.** V01 2 confirms it is only in preprod, and today possession of a token is enough to delete the row for every holder (`calendar-v1.controller.ts`).
- The subscription has its **own id**, created on the device. The server calendar's token is a field that can be replaced, because today the local id must equal the server's (R10 K2).
- Name, colour, visibility and order belong to the student's record. The school's own name stays the default and is never written into it. The existing public rename (`PATCH :token`, "visible to every holder") is no longer used by signed-in clients.
- **Strongest counter-argument:** unused calendars live 30 days longer. That is a few rows.

### 8. Session end

| Where | How long | What the student sees |
| --- | --- | --- |
| Phone, tablet | 400 days without use | 2.8 |
| Browser, "Rester connecté" | **90 days** without use | The storage line: "En pause depuis le 3 juin. Se reconnecter" |
| Browser, not ticked | Until the browser closes, 12 hours at most | The signed-out page |

- Why 90 and not R05's 30: a laptop closed from mid-June to early September would otherwise ask for a new sign-in on the first day of term, the worst day of the year for the server and for the student.
- Waiting edits stay in the queue. Same account: sent without a question. X04 3.1 observed that the realm value governs and that raising it later does not save old sessions: **set 400 days (`9600h`) before the first user.**
- **Strongest counter-argument:** long sessions help whoever steals an unlocked device. "Se déconnecter partout" is the answer, and it works for Google and Apple too. X04 4 wants "sign out other devices" ticked by default. I do not (2.2).

### 9. Event identity

**Answer: X02 as it stands.** Each mark or task stores a small description of its class: raw id, raw title, normalised title, start, end, place, whether it had a twin, the calendar as a hint, and the owner type. A pure function finds the class each time the screen reads. It never rewrites the record.

- Order: same id with same title and start; then title, start and place; then title and start when there is only one candidate and there was no twin; then same id if title or start still agrees and the move is at most 120 days; otherwise no class.
- **A wrong class is worse than no class.** Homework shown under the wrong course is believed. Homework under "Tâches sans cours" is found and fixed.
- **Strongest counter-argument:** it stores a copy of the class title and time in the account. It is the student's own timetable, and the policy says so.

### 10. Client architecture

**Answer:** generated SQLite triggers on mobile and one write function on the web fill a list of **changed field names**, never values. One frozen batch at a time. One transaction to apply a page. A shared package holds the rules, not the storage.

- **Why triggers, in student terms:** if capture is forgotten in one repository, the edit stays on the phone, looks saved, and never arrives. Nobody sees it, not even us. Triggers fail the other way, by sending too much, which a test sees. X05 adds the decisive reason: after an OTA rollback an old bundle still records its edits.
- **Strongest counter-argument:** logic in SQL that no one reads, plus one real danger, reproduced in X05: an old bundle that resets its database queues a delete for every record. Hence the brake in section 5.

### 11. What ships when, and what is refused

| When | What |
| --- | --- |
| **Before accounts, for everyone** | Refresh on return to the front. Calendar that no longer exists says so. Delayed calendar deletion. Class descriptions, resolver and "Tâches sans cours". Hidden and exam marks as rows. Hidden classes stop ringing. Text limits. Web: "Actualiser", hidden events, personal events, checklists, task sheet, one record per item with Dexie |
| **First signed-in release** | Three sign-in methods, all kinds of data, phone, tablet and web, the arrival sheet with undo, both kinds of browser session, sign-out, sign out everywhere, account deletion in the app and on the web |
| **Later, if people ask** | Linking a second sign-in method from the app, "recently deleted", quick add and full task hub on the web, "hide on this device only", data export button |
| **Never** | Sharing with others, end-to-end encryption, paid plan, backup file, field-by-field conflict screen, message per conflict, several accounts on one device, silent push or background task for sync, server-side reminders, school login, any invitation to sign in |

All kinds of data ship together. A first release with "calendars only" would teach students that sync loses their notes.

- **Strongest counter-argument:** the web as part of the first signed-in release makes it bigger. R11 puts it last. But phone plus laptop is the honest reason for the project (R09), and a sync between two phones that nobody owns helps nobody. The web may arrive in the beta later than mobile. It may not arrive after the public launch.

### 12. Off switch, old clients, restore, deletion

| Case | Answer |
| --- | --- |
| Off switch | `cloud-sync-enabled` off: 503 `paused` with `Retry-After`. The app shows "n'a pas abouti", not "en pause". Reading and account deletion still work when only `cloud-sync-writes-enabled` is off |
| Old client | 426 `too_old`: "Mettez TimeCalendar à jour pour reprendre la synchronisation." / "Update TimeCalendar to resume syncing." The queue stays |
| Database restore | By hand: new `epoch`, `restore_point` = the restored counter. Devices that had seen more send their newer values again. Nothing is ever deleted because it is missing. Accepted: something deleted in the lost minutes may return once |
| Account deletion | Our data first, under a lock, then Keycloak by a job. A fence keeps the identity from being recreated by another phone |

- **Strongest counter-argument:** `epoch` and `restore_point` serve an event that may never come. But they cannot be added afterwards: the clients that need them are the ones already installed.

---

## 4. Server

### 4.1 Tables

```sql
CREATE TABLE app_user (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),   -- internal, never the Keycloak id
  issuer        text NOT NULL,
  subject       text NOT NULL,
  epoch         uuid   NOT NULL DEFAULT gen_random_uuid(),    -- changed by hand after a restore
  restore_point bigint NOT NULL DEFAULT 0,                    -- counter value at that restore
  version       bigint NOT NULL DEFAULT 0,                    -- the per-account counter
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_seen_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (issuer, subject)
);

CREATE TABLE sync_record (
  user_id    uuid   NOT NULL REFERENCES app_user ON DELETE CASCADE,
  kind       text   NOT NULL,
  id         text   NOT NULL CHECK (octet_length(id) <= 700),
  version    bigint NOT NULL,
  data       jsonb  NOT NULL,                 -- { "title": "...", "location": null }  null means cleared
  stamps     jsonb  NOT NULL,                 -- { "title": [version, typedAtMs, "device"] }
  deleted    jsonb,                           -- [version, typedAtMs, "device"], or null when alive
  deleted_with text,                          -- id of the event whose deletion took this task along
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, kind, id)
);
CREATE INDEX sync_record_pull ON sync_record (user_id, version);

CREATE TABLE sync_batch (                     -- a repeated batch gives its first answer
  user_id uuid NOT NULL REFERENCES app_user ON DELETE CASCADE,
  id      uuid NOT NULL,
  results jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),   -- purged after 90 days
  PRIMARY KEY (user_id, id)
);

CREATE TABLE user_calendar (                  -- keeps the school calendar alive, merges two imports
  user_id     uuid NOT NULL REFERENCES app_user ON DELETE CASCADE,
  record_id   text NOT NULL,
  calendar_id uuid NOT NULL REFERENCES calendar ON DELETE RESTRICT,
  source_key  text NOT NULL,                  -- SHA-256 of the normalised feed address and its options
  PRIMARY KEY (user_id, record_id),
  UNIQUE (user_id, source_key)
);

CREATE TABLE account_deletion (               -- fence and job, no user data
  issuer text NOT NULL, subject text NOT NULL,
  requested_at timestamptz NOT NULL DEFAULT now(),
  identity_deleted_at timestamptz, attempts int NOT NULL DEFAULT 0,
  PRIMARY KEY (issuer, subject)
);

ALTER TABLE calendar ADD COLUMN "forgetRequestedAt" timestamptz;
ALTER TABLE notification_subscription ADD COLUMN "hiddenEvents" jsonb;   -- {uids:[], titles:[]}
```

- The email address is never stored in our database (R10 J16). It is in the token when a screen needs it.
- The purge query (`data-retention.repository.ts`, `deleteInactiveCalendarsBatch`) gains `AND NOT EXISTS (SELECT 1 FROM user_calendar …)`, in both the select and the delete. A forgotten calendar goes when `forgetRequestedAt` is 30 days old **and** `lastAccessedAt` is older than the request.
- Size: R04 measured 511 bytes per record. Stamps add about 40 bytes per field. For the 202 records of R01's typical student: well under 200 KB.
- PostgreSQL 14 or 18 is still unverified (V01). Nothing above needs more than 13.

### 4.2 Kinds

| Kind | Id | Fields (limit in characters) | Revives | Can be deleted |
| --- | --- | --- | --- | --- |
| `calendar` | UUID made on the device | `token`, `name` (100), `colour`, `visible`, `position`, `schoolName`, `schoolId`, `createdAt` | `name`, `token` | yes |
| `event` | UUID, or an imported id up to 512 bytes (R10 K5) | `title` (200), **`time`** {start, end}, `place` (200), `notes` (4,000), `colour` | all but `colour` | yes |
| `task` | UUID | `text` (1,000), `done`, `position`, **`owner`** (description of the class, X02) | `text`, `owner` | yes |
| `hidden` | `uid:<calendar>:<uid>` or `title:<normalised>` | `hidden` true/false, `owner` | | no, set to false |
| `exam` | `uid:<calendar>:<uid>` | `choice` exam/not/auto, `owner` | | no, set to auto |
| `subject` | normalised title | `title` (80), `colour`, `emoji`, `note` (500) | | no, fields are cleared |

Item limit 64 kB, request limit 1 MB, and quotas as in X01 (30 calendars, 5,000 events, 20,000 tasks). Keys keep room for an optional scope (R10 X6).

### 4.3 `POST /v1/sync`

One endpoint sends and receives. Bearer token, `typ` and `azp` checked (X04 3.9). Header `X-Client: mobile/4.1.0`.

```json
{
  "device": "7c0f4b0e-0c37-4a57-9a50-2d6f5c1f7a11",
  "epoch": "b1d6…", "cursor": 412,
  "sentAt": 1774432802000,
  "batch": {
    "id": "0d5e3a3c-…",
    "changes": [
      { "kind": "event", "id": "e-91", "at": 1774432795000, "base": 412,
        "set": { "title": "Exposé reporté" } },
      { "kind": "task", "id": "t-12", "at": 1774432799000, "base": 412,
        "set": { "done": true } },
      { "kind": "subject", "id": "algebre", "at": 1774432710000, "base": 409,
        "set": { "note": null } },
      { "kind": "event", "id": "e-40", "at": 1774432700000, "base": 409, "delete": true }
    ]
  }
}
```

```json
{
  "epoch": "b1d6…", "restorePoint": 0, "cursor": 418, "more": false,
  "results": [
    { "status": "applied" },
    { "status": "applied" },
    { "status": "older" },
    { "status": "applied" }
  ],
  "records": [
    { "kind": "subject", "id": "algebre", "version": 411,
      "data": { "title": "Algèbre", "note": "Salle B12, apporter la calculatrice" } },
    { "kind": "event", "id": "e-91", "version": 413,
      "data": { "title": "Exposé reporté", "time": { "start": "2027-03-26T08:00:00Z", "end": "2027-03-26T09:30:00Z" } } },
    { "kind": "event", "id": "e-40", "version": 415, "deleted": true }
  ]
}
```

- `at` and `base` are frozen with the batch. `sentAt` is new at each attempt.
- `older` is not an error and shows nothing to the student.
- `status` can also be `refused` with `code`: `too_long`, `invalid`, `quota`, `unsupported`, `gone` (deleted more than 30 days ago).
- **A trap to test:** a change that loses does not raise the version, and the device may already be past that version, because it protected its unsent field during an earlier pull. So the answer always contains the current record for **every** change that was not `applied`, and for every repeated batch. Otherwise the losing device shows its own value for ever. X01's working files plant a close relative of this bug (X-15), and its simulator catches it.

### 4.4 Transaction steps

1. Find or create the user. Creation takes `pg_advisory_xact_lock(hashtextextended(issuer||'|'||subject, 0))` and reads `account_deletion` first. A deleted identity whose Keycloak user still exists gets 410.
2. `SELECT … FROM app_user WHERE id = $1 FOR UPDATE`. This lock makes one account's batches run one after another. R04: a per-account counter lost 0 changes, a global sequence lost 26%.
3. Wrong `epoch`, or a cursor above the counter: answer `{ "epoch", "restorePoint", "reset": true }`, write nothing.
4. If `batch.id` is known: skip to 8 with the stored results.
5. Load every record of the batch in one query, plus the tasks of deleted events, and the alive calendars when one is created.
6. For each change, in order: check the fields, compute `typedAt`, merge the fields by the rule of point 1 **also when the record is deleted**, then decide `deleted`. Deleting an event marks its live tasks with `deleted_with`. Reviving it brings those back. Each touched record takes the next version.
7. Write the records, the counter, the batch results and the calendar links. A calendar whose feed the account already has answers `{ "status": "merged", "into": "<id>" }`.
8. Read records with `version > cursor`, at most 500, and add those of the trap above. Commit.

A pull is the same call without `batch`, and needs no row lock: it reads the counter first, then the records. A full download is `cursor: 0`.

### 4.5 Other endpoints

| Endpoint | Request | Answer |
| --- | --- | --- |
| `GET /v1/account` | | `{ "id", "createdAt", "empty": true, "epoch", "restorePoint", "version" }`. Creates the user on first call |
| `POST /v1/account/calendars/match` | `{ "tokens": ["…", "…"] }` | `{ "matches": [ { "token": "…", "recordId": "c-1" }, { "token": "…", "recordId": null } ] }`. Decides variant B or C |
| `DELETE /v1/account` | `{ "confirm": true }`, or `{ "onlyIfNew": true }` from variant A | 202 when our data is erased. With `onlyIfNew`: 409 unless `version` is 0 and the account is under a day old |
| `POST /v1/account/sign-out-everywhere` | | 204, through `logoutUser` (X04 3.3) |
| `GET /v1/client-configuration` | | `{ "accounts": "on", "signUps": "on", "minimumVersion": "4.1.0" }`, public |
| `POST /v1/calendars/delete` | unchanged | 204, now means "forget in 30 days unless used" |
| Push registration | plus optional `hiddenEvents: { "uids": [], "titles": [] }`, 500 each | unchanged |

### 4.6 Errors

| Code | Meaning | What the app does | What the student sees |
| --- | --- | --- | --- |
| 401 | Access token old | Refresh once, retry | Nothing |
| 410 `account_deleted` | Deleted elsewhere | Forget the account, keep the data | The sentence of 2.13 |
| 413 | Batch too big | Cut in two, retry | Nothing |
| 426 `too_old` | App too old | Stop, keep the queue | "Mettez TimeCalendar à jour…" |
| 429, 503 `paused` | Later | Wait `Retry-After`, with random spread | "n'a pas abouti" in the account screen |
| Anything else, HTML, timeout | Unknown | Wait longer each time | Same |

Rate limits are per account, never per address: a whole lecture hall shares one (R04).

---

## 5. Mobile

**Local tables**, added by additive migrations only (X05 6):

```sql
sync_state (id = 1, account, method, address, epoch, cursor, device, environment, install_marker,
            status, paused_since, last_ok_at, kinds_version)
sync_unsent (id INTEGER PRIMARY KEY AUTOINCREMENT, kind, record_id, field, at, base, refused)
sync_batch (id TEXT, body TEXT, entry_ids TEXT)       -- the frozen batch, at most one row
before_join (created_at, body TEXT)                   -- the 30-day copy, at most one row
event_rules (kind, scope, key, value, owner)          -- hidden and exam, moved out of MMKV
```

- **Capture.** The triggers of X05, with two more columns: `at` is the time in milliseconds, `base` is `(SELECT cursor FROM sync_state)`. Editing a field again replaces its line, so forty keystrokes stay one line with the latest time. Never signed in: no row in `sync_state`, nothing recorded. Paused: everything is recorded. After "keep" (`status = 'kept'`): edits are recorded, deletes are not.
- **Two guards:** applying a page, and the bulk rename from the school (`updateNames`).
- **Send.** Freeze a batch in one transaction (values read now, line ids remembered), send it, then in one transaction remove those line ids, apply the records and store the cursor. A line edited meanwhile has a new id and survives. When a deleted event is in the batch, its tasks' deletes are left out and the server takes them along.
- **Apply.** One synchronous transaction per page. X05 saw 2 renders for 200 records, against about 185 one by one. A field with an unsent line keeps its local value. A deleted record with an unsent **content** line stays until the server has judged it. This differs from X05's prototype, where a pulled delete wins.
- **While typing.** A focused text field is never replaced under the cursor (`event-checklist.tsx:405-440`). The new value is shown when the field loses focus.
- **Not sent:** an empty task (it has no text yet), a text above its limit.
- **Full download** (cursor 0, unsent lines kept, deletions included): new device, new `epoch`, return after "keep", and an app update whose `kinds.json` knows more than the last one. Without the last case, a field the old app skipped never arrives (X01, X-6).
- **Triggers for a run:** as in 2.4. One runner, one run at a time, modelled on `notification-sync-runtime.ts`. No background task.
- **After a pull:** if hidden rules changed, renew the push registration, so that hiding on the laptop silences the phone at its next opening. If calendars changed, fetch their classes and register them.
- **The brake.** Send nothing if the environment or the install marker differs. If a queue holds more than 20 deletes and more than half of the known records, drop those deletes and download everything (X05 "danger that remains"). A student who really empties the app does it again by hand: accepted.
- **Hidden rules on the first frame.** Read synchronously, not through a live query, or a hidden class flashes (X05 4).
- **Order at launch:** migrations, environment gate, Flutter import, moving the hidden and exam marks, then sync.

**Changes that do not depend on accounts:** `startup.ts` refreshes on each return to the front after 15 minutes; `resetBackendDatabaseWith` empties `sync_state` first; the personal event form gets limits and sends only changed fields.

---

## 6. Web

- **Store.** One Dexie record per item, through one write function that also fills the list of unsent fields in the same transaction (X03). The first Dexie release must contain the `versionchange` guard from X03, or later upgrades hang and a second tab can recreate a deleted database.

| Database | When | Life |
| --- | --- | --- |
| `timecalendar` (Dexie) | No account | Until the student clears it |
| `timecalendar-account` (Dexie) | Signed in, "Rester connecté" | Deleted at sign-out |
| Memory | Signed in, box not ticked | The tab |

- **Joining on the web** copies the no-account database into the account one, according to 2.3, and leaves the original as the 30-day copy. Undo is then "open the original again". No extra code for the copy.
- **Two tabs:** a Web Lock elects the sender, a `BroadcastChannel` message refreshes the others. In memory mode each tab is on its own and pulls on focus.
- **The state line** in the sidebar replaces the storage line:

| State | FR | EN |
| --- | --- | --- |
| No account | Enregistré uniquement dans ce navigateur. Vider les données du site efface vos modifications. | Saved only in this browser. Clearing site data erases your changes. |
| Signed in | Enregistré dans votre compte. À jour à 14:05. | Saved in your account. Up to date at 14:05. |
| An edit waits more than 5 seconds | Enregistré dans ce navigateur, pas encore envoyé. | Saved in this browser, not sent yet. |
| Same, box not ticked | Pas encore envoyé. Gardez cette page ouverte. | Not sent yet. Keep this page open. |
| Paused | Synchronisation en pause depuis le 3 juin. | Sync paused since 3 June. |

- **Session.** The browser holds only an `HttpOnly` cookie. The tokens stay in Redis on the web server, encrypted, with one refresh at a time per session (R05). Server functions call the API.
- **The 12-calendar limit** (`workspaceReducers.ts:16`, `calendarSchemas.ts:39`) breaks the whole request for a phone user with 13 calendars (R10 Y14). Raise it to 30, the account's quota, and split the request by 12.
- **`hasCalendars` gate** (`CalendarWorkspace.tsx:48-96`): it must also accept "has personal events", or a student who only adds an appointment stares at the welcome screen.
- **Parity slices** from X03 4.3, in this order: shared rules, safe store, hide, personal events, checklists, orphans, then the task sheet of 2.14.

**Shared package `client-core/`** (`@timecalendar/client-core`), TypeScript source, no React, no DOM, no storage:

| Inside | Outside |
| --- | --- |
| `kinds.json` and limits, title normalising, class resolver, exam rules, position keys, batch building, page applying as pure decisions, the join of 2.3 | Drizzle, Dexie, HTTP, screens, texts |

`mobile-ota.yaml` must watch the folder. The server reads `kinds.json` only, and its Docker build must copy that file. The server's merge rule stays on the server: a rule that lives in installed apps lives as long as the oldest of them (R01).

---

## 7. Identity and account

- **Realm** settings: X04 5 as tested, with three changes: offline idle `9600h` instead of `8760h`, web client idle `7776000` (90 days) instead of 30, link lifetime 24 hours. Keycloak **26.8.4 before the first Google or Apple user**: V01 1 confirms a critical flaw in the running 26.8.2 that concerns exactly this kind of account.
- **Login address:** our own name (`sso.timecalendar.app`) from day one. The issuer is stored in every account row.
- **Phone:** system browser sheet, PKCE. Token in the keychain, this device only. A marker file detects a reinstall and clears an old token. At most two retries of a refresh with the same token, only after a network error, and one refresh at a time (X04 3.2).
- **Guard on the API:** signature, issuer, audience `app`, plus `typ = Bearer` and `azp` in the two known clients. Without this the web's ID token is accepted (X04 3.9).
- **Address and method** come from the token, and are shown in the account screen in one line: "Connecté avec Google · lea@example.fr".
- **Two accounts by mistake:** normally stopped at variant A. Noticed only weeks later: sign out with "keep", sign in to the right one, "Ces données viennent d'un autre compte", "Tout réunir". No linking screen in the first release.
- **Theme:** the seven pages of 2.2, the box, the two error sentences, a visible "Utiliser un autre compte" instead of the small icon (X04 3.8). `prompt=create` opens page 2 directly if a later version wants two email buttons (official guide, same page).
- **Never-verified email accounts** are deleted after 7 days.
- **Unused accounts** are deleted after 2 years, with one email 30 days before. That is the only email we send besides sign-in.

**Deletion, in order:**

1. The app asks once, sends `DELETE /v1/account`.
2. One transaction: advisory lock on the identity, insert into `account_deletion`, delete `app_user` (records, batches and links follow by cascade).
3. Answer 202. The app forgets the account, keeps the data, shows "Votre compte est effacé."
4. Job, with retries: revoke Apple's token, delete the Keycloak user (404 counts as done, X04 3.7), end web sessions in Redis.
5. The fence row stays until the job is done plus one hour. An access token lives 5 minutes, so nothing can recreate the account. Signing up again with the same Google account works afterwards: it has a new `sub`.
6. A keyed hash of the identity stays 40 days, so that a restored backup can be cleaned again (R08).

---

## 8. Operations and rollout, in order

| # | Step | Gate to pass |
| --- | --- | --- |
| 1 | **Server: "forget" instead of "delete"**, before #706 is promoted | Test: an old app's delete does not remove a calendar that another holder reads |
| 2 | **v4 standalone** ships first (owner). It should already contain `expo-secure-store`, the second URL scheme and the version header, because they need a store build (R11) | v4 stable |
| 3 | **Everyone, no account:** refresh on return, limits, class descriptions, resolver, "Tâches sans cours", marks as rows, silent hidden classes, "Actualiser" on the web | X02's replay as a test with parser fixtures (R10 X1) |
| 4 | **Web without account**, slice by slice, one release each | Each slice passes "write, change, undo, reload, two tabs" |
| 5 | **Keycloak** 26.8.4, realm, theme, mail | The whole table of 2.2 on a real iPhone and one Android phone, **first device check of the project**. If page 7 does not complete the sign-in there, R05's plan with a deep link |
| 6 | **Protocol in the simulator**, server dark in preprod | X01's simulator with the rule of point 1, its planted bugs, plus mine: "edit on a deleted record thrown away", "loser not told", "base read when sending", "resume from the old cursor after keep" |
| 7 | **Mobile and web signed in**, internal | Two phones and a laptop for two weeks, real timetable |
| 8 | **Rehearsals:** restore with new epoch, off switch, deletion with Keycloak down, full Redis loss, 20,000-record account | Written results |
| 9 | **Beta:** 50 to 200 students who asked | Two weeks with no unexplained loss |
| 10 | **Public**, phone and web together, between February and June. Never September, October or January | Store texts, privacy policy and in-app texts changed in the same release |

- **Switches** in the existing feature flag table: `cloud-sync-enabled`, `cloud-sync-writes-enabled`, `cloud-sync-signups-enabled`, and the minimum version. Account deletion works whatever they say.
- **What we watch:** share of syncs that fail, age of the oldest unsent change reported by clients, number of `older` answers, number of brakes, refresh refusals by reason, deletion jobs waiting, email sign-ups started and never finished, accounts deleted from variant A. Never titles, notes or tokens in logs.
- **`older` answers per 1,000 changes** is the number that says whether point 1 was worth its cost.
- **Support:** one read-only lookup by account id: last sync, counts per kind, refused changes, deleted items of the last 30 days, and one action, "restore this item".
- **Nightly device tests** have failed since at least 17 December (V01 5). They must be green before step 7.

---

## 9. Edge cases

| Case | Decision |
| --- | --- |
| Same edit on two devices, any order, any clock error that does not change | **Cover** |
| Clock changed by hand between typing and sending | **Accept.** The older text may win once |
| Answer lost, app killed, batch sent twice | **Cover:** frozen batch, first answer repeated, current records returned |
| Event deleted on the laptop, retitled later on the offline phone | **Cover:** it returns, whole, with its tasks |
| Same, more than 30 days later | **Accept:** it stays deleted |
| Task ticked on one device after being deleted on another | **Cover:** it stays deleted |
| Notes changed on two devices at the same time | **Accept:** the last typed text wins, the other is lost. See section 11 |
| Cleared note returns | **Cover** (2.3) |
| Two imports of one feed | **Cover:** one calendar, tasks and marks follow |
| Same school, address changed (`webcal`, capitals) | **Cover** for scheme and host. **Accept** two calendars otherwise |
| Shared family tablet | **Cover** for 30 days (2.10) |
| Group change in October | **Cover** (2.7) |
| School changes its software: ids and titles change the same day | **Accept:** tasks go to "sans cours", nothing is lost |
| Hidden class rings | **Cover**, with the privacy sentence |
| Hidden on the laptop, phone not opened since | **Accept:** one alert may still arrive |
| Alert shows the school's title, not the student's own name for it | **Accept.** The server must not know it |
| New device, account data arrived, classes not yet | **Cover:** "Vos données arrivent", never "0 tâche" |
| Offline during arrival | **Cover:** the state stays, "Hors ligne", and resumes. Nothing is half joined |
| Email sign-up abandoned between the link and the password | **Cover:** page 7 offers a new mail (2.2) |
| Second account through another method | **Cover** at arrival. **Accept** if the student taps Continuer |
| Stolen phone | **Cover** for new changes. **Accept** that what it holds stays: the phone's own lock and remote erase do that |
| Library computer, forgot to sign out | **Cover** for TimeCalendar, **say it** for Google |
| Browser storage full | **Cover:** the write fails visibly, the text stays in the form |
| Safari deletes an unsent offline edit after 7 days | **Accept** |
| Phone restored from backup, or cloned | **Cover:** new device id, same batch counted once |
| Phone in a drawer for two years | **Cover:** its edits lose to later ones. Deletes made while signed out are not sent |
| 13 calendars or more | **Cover** |
| Imported ids with spaces, null characters, half an emoji | **Cover:** trimmed or cleaned on the device before sending (R10 Y1, Y6) |
| App older than the server's data | **Cover:** unknown fields come back untouched, unknown kinds are ignored |
| Student under 15 | **Refuse to guess.** Policy text and the R08 path. No age question in the app |
| Two people, one account | **Refuse.** Works by accident, not supported |
| Full merge of two accounts by support | **Refuse.** 7 explains the way with "keep" |

---

## 10. Size

Basis: X05's measured patch (+843 production, +1,018 tests for three kinds), X01's working files (client 232 lines, server 175), X03 4.3, R05, R11 7. Tests about as many lines again. Lines are INFERRED, except where a spike measured them.

| Part | Production lines | Tickets |
| --- | --- | --- |
| Before accounts, mobile and server: forget, refresh, limits, descriptions and resolver, orphans list, marks as rows, silent hidden classes | 1,700 to 2,300 | 7 |
| Web without account, X03 slices 1 to 6 | 3,200 to 4,600 | 7 |
| Web task sheet | 300 to 400 | 1 |
| Keycloak realm, theme, mail (`platform` and theme) | 900 to 1,300 | 4 |
| Server: sync, users, calendar links, deletion, switches | 1,500 to 2,000 | 6 |
| Shared package: kinds, batch, apply, join, simulator | 700 to 950 | 3 |
| Mobile: remaining capture, runner, sign-in, account screen, arrival, sign-out, copy | 2,200 to 3,000 | 7 |
| Web: session, account sheet, arrival, memory mode, sender | 1,700 to 2,300 | 5 |
| Operations: dashboard, alerts, lookup, rehearsals, texts and policy | 500 to 800 | 4 |
| **Total** | **12,700 to 17,650** | **44** |

This is inside R11's 41 to 50 pull requests. What my stance adds compared with the plainest design:

| Extra | Production lines | Why it earns its place |
| --- | --- | --- |
| Time stamps per field | about 40 | Monday's title |
| Revive after delete | about 60 | The edit that vanishes |
| Copy before joining, and undo | about 150 | The sister's timetable |
| Comparing feeds, to avoid the question | about 80 | One question less for most people |
| Memory mode on the web | about 120 | The library |
| Web task sheet | 300 to 400 | Tasks one can find |
| Hidden classes that do not ring | about 200 | The promise of "hide" |
| **Sum** | **about 1,000** | **6 to 8% of the project** |

---

## 11. The three weakest points

**1. The winner rule is mine, and only a small model supports it.** Each half is established practice, but the combination (seen, same device, then time) is not something I can point to in a named product. My model has one record and three devices. It has no restore, no sign-out and no feeds. X01's simulator covers those and prefers arrival order. If the rule has a hole, it will be in a corner that arrival order does not even have. I already found two holes in my own first version within an hour, and X01's planted bugs showed me a third, in the return after "keep" (2.3). *What I would do if the planner wants less risk:* ship arrival order, but keep `at` and `base` in the request from day one. The server can then change its mind without a new app. Do not ship without those two values.

**2. Long notes lose silently.** When the phone and the laptop both change the same note offline, the last one wins and the other text is gone, with no message. I looked at keeping both. It works once, at the first merge, but during normal typing it stacks up copies of half-finished notes. So the design accepts the loss exactly where a loss hurts most. The `older` counter must be split for texts above 100 characters. If it is not close to zero, notes need a real answer.

**3. "Here only" does not exist, and the student has no way to say it.** Every removal and every hiding goes everywhere. That is the owner's rule and it is consistent, but it is not always what people want, and S01 names it as a gap. The dialogs explain it well, and an explanation is what one writes when the design does not fit. The later fix, a "hide on this device" switch, is cheap because it stays local. The design simply bets that few people need it.

*Also uncomfortable:* the arrival sheet, the copy and the four sentences on Home, web line and dialogs were tested on invented people only. Five real students and a paper version of variant C would be worth more than all of section 2.3.

---

## 12. What would make me drop it

| Evidence | What I would change |
| --- | --- |
| X01's simulator finds a case where point 1 loses something that arrival order keeps | Arrival order, `at` and `base` kept in the protocol |
| In the beta, `older` answers are below 1 per 10,000 changes | Remove the stamps from the server at the next change of schema |
| Real students read variant C and still pick the wrong button | Ask nothing, never join different timetables, and offer "Ajouter ces calendriers" afterwards in the account screen |
| Most web sign-ins leave the box unticked | Web online-only. X03 says the same |
| Students complain that deleted events return | "Delete wins", with a "recently deleted" list |
| The email path fails on a real iPhone, or in the beta more than one email sign-up in four never reaches the app (my threshold, not a measured one) | A six-digit code by mail, with an extension reviewed for the shared login server |
| The owner refuses the pause line on Home | Account screen only, plus the web line. The design survives, but expect "it stopped months ago and nobody told me" |
| The owner refuses to send hidden classes without an account | R10's default and the footer text of 2.14 |
| The support inbox shows no request for a second device or a new phone (V01, still open) | Ship steps 1 to 4 of section 8, and stop there. They are worth it alone |

**Checks I could not do:** nothing here ran on a device or against the real server. X01 had no report when I finished (2026-12-23, 04:16), and its runs were still going. I read its working files and raw results. In its last three random runs, two found no failure in about 2,100 scripts each and one lost a value (`core-603.txt`), so its own core was not clean yet. Its rule is arrival order, and nobody has run point 1 in it. **Read the X01 report before deciding point 1.** I did not verify the PostgreSQL version, the share of calendars with unstable ids in production, or whether any student wants this.
