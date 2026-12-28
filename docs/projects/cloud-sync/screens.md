# Cloud sync: screens and words

What the student sees and reads, in French and English. [design.md](design.md) says how it works.
This page is approved with the design.

Earlier drafts of these texts were read by 24 simulated students, eight in each report
([S01](research/S01-interviews-opus.md), [S02](research/S02-interviews-gpt.md),
[S03](research/S03-interviews-gemini.md)). Sentences that led to a wrong prediction about losing or
exposing data were rewritten. **The rewritten texts below have not been tried again**, and no real
student has read any of them.

## Rules for every text

- `vous`, sentence case, short sentences, no exclamation mark, no thanks for signing in.
- Every error answers two questions: is my work safe, and do I have to do something?
- "Synchroniser" is about the account. Fetching the school's timetable is "Actualiser".
- "Ce téléphone" becomes "cette tablette" or "ce navigateur" where needed.
- The app's own words stay: "matières", "événements masqués", "événements personnels", "tâches".
- **A screen shows before it explains.** One symbol that says how things are, a title of a few words, at
  most one short sentence, then the button. What only some students want to know is one tap away. What is lost is always
  said before it is lost. Pictures: [phone](account-screens/phone.jpg),
  [website](account-screens/website.jpg), before and after.
- Never write that the most recent value wins, that everything is saved forever, that data is
  encrypted end to end, or that a lost phone can be recovered without an account.

## Where the account appears

These places, and no others. An automated test holds this list.

| Place | Who sees it | What |
| --- | --- | --- |
| Phone, Settings, section "Calendriers", last row | Everyone | "Compte et synchronisation". No value when signed out. Then "Connecté" / "Signed in", "En cours" / "In progress" while the account is joined, or "En pause" / "Paused" |
| Phone, first launch only, school picker, under "Je ne trouve pas mon établissement" | A fresh install | "J'ai déjà un compte TimeCalendar" / "I already have a TimeCalendar account" |
| Phone, Home, next to the last update time | Signed in, and the student must act: session ended, or app too old | On two lines: "Mis à jour à 8:12", "Synchronisation en pause" / "Updated 8:12", "Sync paused" |
| Phone and web, calendar deletion | Signed in | The sentence about the other devices |
| Phone and web, one line at the next opening | The device still offers the text: signed in, or on a phone or tablet that kept its data after a sign-out or after the account was deleted | A text thrown away by a deletion, with [Restaurer] |
| Phone and web, on the item itself | Signed in | "Trop long pour être synchronisé" |
| Phone and web, one line at the next opening | Was signed in, account deleted from another device | "Ce compte a été supprimé" |
| Web, toolbar menu, above the theme | Everyone | "Compte et synchronisation" |
| Web, storage line of the sidebar | Everyone | Where the data is saved. A link to the account sheet when signed in |
| Web, empty calendar, text link under the two cards | A browser with no calendar | "J'ai déjà un compte TimeCalendar" |
| Support page and deletion page of the website | Visitors | Help and the public deletion page |

The website's navigation bar has no "Se connecter". Nothing about the account ever appears as a
notification, badge, dot, banner, card or pop-up. The row is absent while the server says that
sign-in is not offered, except for a student who is signed in.

## The account screen, signed out

On the phone, under a symbol of two devices:

> **Votre calendrier sur tous vos appareils**
> Facultatif. Ce n'est pas le compte de votre établissement.
> [Continuer avec Apple] [Continuer avec Google] [Continuer par e-mail]
> [Ce qui est enregistré] [Politique de confidentialité]

> **Your calendar on all your devices**
> Optional. Not your school account.
> [Continue with Apple] [Continue with Google] [Continue with email]
> [What is saved] [Privacy policy]

[Ce qui est enregistré] / [What is saved] opens a page of its own, also once signed in. Each row has a title and a line:

| FR | EN |
| --- | --- |
| **Dans votre compte** Calendriers, événements personnels, tâches, examens marqués, événements masqués, et les noms, couleurs et notes de vos matières. | **In your account** Calendars, personal events, tasks, marked exams, hidden events, and the names, colours and notes of your subjects. |
| **Sur chaque appareil seulement** Notifications, rappels de cours, thème et affichage. | **On each device only** Notifications, class reminders, theme and display. |
| **Sur nos serveurs en Allemagne** Sans chiffrement de bout en bout. Évitez d'y noter des informations de santé ou d'autres données sensibles. | **On our servers in Germany** Without end-to-end encryption. Avoid writing health or other sensitive details. |
| **Ni publicité, ni revente** | **No ads, no resale** |
| **Supprimable à tout moment** Une fois connecté, supprimez votre compte depuis Compte et synchronisation. | **Yours to delete** Once signed in, delete your account from Account and sync. |

The website still says the same in full sentences, on one page.

- Apple comes first on iPhone, Google first elsewhere. The three buttons have the same size, and the
  Apple button is visible without scrolling.
- Closing the sign-in page returns here with no message. So does [Annuler] / [Cancel] while joining.
- Sign-in stays unavailable while the import of the old app's data is unfinished: "Vos données de
  l'ancienne version sont en cours de reprise. Réessayez dans un instant." / "Your data from the
  previous version is still being moved. Try again in a moment."

## Signing in with an email address

Google and Apple open directly. The email path runs in the sign-in page of our Keycloak realm, with
the TimeCalendar theme. A page that says one thing opens with a symbol, a title and at most one short sentence. A title
has no full stop. Pictures of every page and email: [login-pages](login-pages).

| Step | FR | EN |
| --- | --- | --- |
| Sign in | Adresse e-mail, mot de passe, [Se connecter], [Mot de passe oublié ?], Première fois ? [Créer un compte] | Email address, password, [Sign in], [Forgot password?], First time? [Create an account] |
| Create | Votre adresse e-mail. Mieux vaut une adresse personnelle que celle de l'école. [Recevoir le lien] | Your email address. A personal address is better than a school one. [Send me the link] |
| Wait | **Regardez vos mails** {adresse}. Ouvrez le lien, choisissez un mot de passe, puis revenez. [J'ai ouvert le lien] Rien reçu ? Regardez dans les indésirables. [Renvoyer] [Changer d'adresse] | **Check your email** {address}. Open the link, choose a password, then come back. [I opened the link] Nothing yet? Check your spam folder. [Send again] [Change address] |
| In the browser, after the link | **Confirmez votre adresse** {adresse} [Continuer], then: **Choisissez un mot de passe** [Enregistrer] | **Confirm your address** {address} [Continue], then: **Choose a password** [Save] |
| End, in the browser | **C'est prêt** Retournez dans TimeCalendar et entrez ce mot de passe. | **All set** Go back to TimeCalendar and enter this password. |
| Back in the app | **Entrez le mot de passe que vous venez de choisir** Pas encore choisi ? [Choisir un mot de passe] | **Enter the password you just chose** Not chosen yet? [Choose a password] |

Messages, the same whether the account exists or not:

| Case | FR | EN |
| --- | --- | --- |
| Any refused password | Adresse ou mot de passe incorrect. Déjà venu avec Google ou Apple ? Utilisez le même bouton. | Wrong address or password. Used Google or Apple before? Use the same button. |
| Address already used | Cette adresse a déjà un compte. Déjà venu avec Google ou Apple ? Utilisez le même bouton. Sinon : [Recevoir un nouveau lien] | This address already has an account. Used Google or Apple before? Use the same button. Otherwise: [Send me a new link] |
| Link too old | Ce lien n'est plus valable. Demandez-en un autre dans TimeCalendar. | This link has expired. Ask for a new one in TimeCalendar. |
| Link already used | Votre adresse est déjà confirmée. Retournez dans TimeCalendar. | Your address is already confirmed. Go back to TimeCalendar. |
| Address confirmed in another tab, back in the first one | Cette page ne sert plus. Si vous avez confirmé votre adresse dans un autre onglet, la connexion est faite. [Revenir dans TimeCalendar] | This page is no longer needed. If you confirmed your address in another tab, you are signed in. [Back to TimeCalendar] |
| New password, option unticked | ☐ Déconnecter mes autres appareils | ☐ Sign out my other devices |
| Blocked after several wrong passwords | Ce compte est bloqué pour le moment. Réessayez dans 15 minutes, ou écrivez à hello@timecalendar.app. | This account is blocked for now. Try again in 15 minutes, or write to hello@timecalendar.app. |
| After "Mot de passe oublié ?" | Si cette adresse a un compte, un lien arrive. Choisissez votre mot de passe, puis entrez-le ici. | If this address has an account, a link is on its way. Choose your password, then enter it here. |
| Google or Apple gives an address that already has an account | **Cette adresse a déjà un compte** {adresse}. Ajoutez Google pour l'ouvrir aussi de cette façon. [Ajouter Google à ce compte] [Utiliser un autre compte] | **This address already has an account** {address}. Add Google as one more way to open it. [Add Google to this account] [Use another account] |
| That Google account already opens another account | **Ce compte Google est déjà utilisé** Il ouvre un autre compte TimeCalendar. | **This Google account is already in use** It opens another TimeCalendar account. |
| Another account is signed in, in this browser | **Un autre compte est ouvert ici** Déconnectez {adresse}, puis recommencez. | **Another account is open here** Sign out of {address}, then start again. |
| An error page that knows no way back | Also: Vous pouvez fermer cette page. | Also: You can close this page. |
| Clock far off | La connexion n'a pas abouti. Vérifiez la date et l'heure de votre téléphone. | Sign-in did not finish. Check your phone's date and time. |
| Failed for another reason | La connexion n'a pas abouti. Réessayez, ou continuez sans compte. | Sign-in did not finish. Try again, or continue without an account. |
| The same, on a sign-in page, which a signed-in student can see too | La connexion n'a pas abouti. Réessayez. | Sign-in did not finish. Try again. |
| No network, on the phone | Pas de connexion internet. L'application fonctionne normalement. Réessayez une fois en ligne. | No internet connection. The app works as usual. Try again when you are back online. |
| Service down | La connexion est indisponible pour le moment. L'application fonctionne normalement. | Sign-in is unavailable right now. The app works as usual. |

The first sentence of "Address already used" tells a stranger that the address has an account. This
is Keycloak's normal behaviour for a sign-up form. It is limited by the attempt limits of the realm.

The emails have a title, one sentence, one button, how long the link works, and "Ce n'est pas vous ? Ignorez ce mail :
rien ne change." / "Not you? Ignore this email: nothing changes."

| Email | FR | EN |
| --- | --- | --- |
| New address | **Confirmez votre adresse** Vous vous connecterez à TimeCalendar avec {adresse}. [Confirmer mon adresse] | **Confirm your address** You will sign in to TimeCalendar with {address}. [Confirm my address] |
| Password | **Choisissez un mot de passe** Pour le compte TimeCalendar de {adresse}. [Choisir un mot de passe] | **Choose a password** For the TimeCalendar account of {address}. [Choose a password] |
| Change of address | **Confirmez votre nouvelle adresse** {adresse} remplacera l'ancienne dès que vous confirmez. [Confirmer cette adresse] | **Confirm your new address** {address} will replace the old one once you confirm. [Confirm this address] |
| Google or Apple on an account | **Relier Google à votre compte** Seulement si c'est vous : Google pourra ouvrir le compte TimeCalendar de {adresse}. [Relier Google] | **Link Google to your account** Only if it is you: Google will be able to open the TimeCalendar account of {address}. [Link Google] |

## Joining: one sheet

After sign-in the device compares itself with the account. **Nothing the student typed leaves the
device, and nothing in the account changes, before this is settled.**

| Situation | What the student sees |
| --- | --- |
| The account exists, and the device holds nothing that it lacks | No question, except in the next row |
| Values differ, and an older copy is already set aside | The sheet below, with the values that no copy will hold |
| The device was already using this account (session ended, sign-out with "keep", restored phone) | No question. Sync resumes |
| The device holds a calendar or anything typed that the account lacks | The sheet below |
| The device is empty, and the account does not exist yet | The sheet, without the "add" question |

On the phone, a card shows both sides, one under the other:

> **Ajouter les données de ce téléphone ?**
> lea.m@example.fr, with the symbol of Apple
> **Ce téléphone** L3 Info<br>4 événements personnels, 7 tâches
> **Votre compte** L3 Info, Anglais B2<br>14 événements personnels, 22 tâches
> Tout reste aussi sur ce téléphone.
> [Ajouter à mon compte]
> [Ne pas ajouter]

> **Add this phone's data?**
> lea.m@example.fr, with the symbol of Apple
> **This phone** L3 Info<br>4 personal events, 7 tasks
> **Your account** L3 Info, Anglais B2<br>14 personal events, 22 tasks
> Everything stays on this phone too.
> [Add to my account]
> [Do not add]

[Ne pas ajouter] says what it does, then asks: "**Ne pas ajouter ces données ?** Ces données sont mises de côté sur ce
téléphone pendant 30 jours, puis effacées. [Annuler] [Mettre de côté]" / "**Leave this data out?** This data is set aside
on this phone for 30 days, then erased. [Cancel] [Set aside]". The cross of the sheet cancels: nothing changes, and the
student stays signed out.

The website asks the same in one text:

> **Ajouter les données de ce navigateur à votre compte ?**
> Vous êtes connecté avec Apple : lea.m@example.fr
> **Dans ce navigateur :** L3 Info<br>4 événements personnels, 7 tâches
> **Dans votre compte :** L3 Info, Anglais B2<br>14 événements personnels, 22 tâches
> *Vous partagez cet appareil ? Vérifiez que ces calendriers sont les vôtres.*
> [Ajouter] Rien n'est supprimé.
> [Ne pas ajouter] Ces données sont mises de côté dans ce navigateur pendant 30 jours, puis effacées.
> [Annuler] Rien ne change et vous restez déconnecté.

> **Add this browser's data to your account?**
> You are signed in with Apple: lea.m@example.com
> **In this browser:** L3 Info<br>4 personal events, 7 tasks
> **In your account:** L3 Info, Anglais B2<br>14 personal events, 22 tasks
> *Do you share this device? Check that these calendars are yours.*
> [Add] Nothing is deleted.
> [Do not add] This data is set aside in this browser for 30 days, then erased.
> [Cancel] Nothing changes and you stay signed out.

| Variant | Change |
| --- | --- |
| The browser already had this account, and our server lost it | [Annuler] "Rien ne change." / [Cancel] "Nothing changes.": the student stays signed in |
| The same, and this browser holds something | "Votre compte n'a plus vos données. Ajoutez-les pour les y remettre." / "Your account no longer has your data. Add it to put it back." replaces the sentence about an empty account |
| The account is empty, on the phone | "Vide pour l'instant" / "Empty for now" in the card. Beside the address, [Changer] / [Change], read aloud as "Utiliser un autre compte" / "Use a different account", asks: "**Ce n'est pas le bon compte ?** Vous avez peut-être utilisé une autre méthode de connexion ou une autre adresse. Votre autre appareil l'indique dans Compte et synchronisation. [Rester ici] [Essayer une autre connexion]" / "**Not the right account?** You may have used another sign-in method or address. Your other device shows it under Account and sync. [Stay here] [Try another sign-in]" |
| The account is empty, on the website | "Votre compte est vide. Vous en aviez déjà un ? Vous avez peut-être utilisé une autre méthode de connexion ou une autre adresse. Votre autre appareil l'indique dans Compte et synchronisation." / "Your account is empty. Already had one? You may have used another sign-in method or address. Your other device shows it under Account and sync." |
| The account does not exist yet and the device is empty | Title "Ce compte est vide" / "This account is empty". Buttons [Utiliser ce compte] [Essayer une autre connexion] / [Use this account] [Try another sign-in] |
| This device's data belongs to another account | Title "Ces données viennent d'un autre compte" / "This data comes from another account" |
| Apple's hidden address | On the phone, "Adresse masquée" / "Hidden address" beside the symbol of Apple. On the website, "Apple (adresse masquée)" / "Apple (hidden address)" |
| The student was still signed in ([Reprendre la synchronisation] / [Resume syncing]) | Under [Annuler] / [Cancel]: "Rien ne change ici et vous serez déconnecté." / "Nothing changes here and you will be signed out." |
| Tablet and browser | "Vous partagez cet appareil ? Vérifiez que ces calendriers sont les vôtres." / "Do you share this device? Check that these calendars are yours." is always shown. On a phone it is not |
| A copy is already set aside | In the question of [Ne pas ajouter], on the phone: "Elles y remplacent vos données d'avant le 12 mars, qui seront effacées tout de suite." / "It replaces your data from before 12 March, which is erased right away." On the website, under the button |
| Website, the page keeps nothing (box unticked, or a browser without storage), and our server lost the account | Under [Ne pas ajouter]: "Rien n'est gardé dans ce navigateur : ces données seront effacées." / Under [Do not add]: "Nothing is kept in this browser: this data will be deleted." No question counts them after that |
| Website, first sign-in in a browser without storage that still has the calendar of the old version | Under [Ne pas ajouter]: "Elles restent dans ce navigateur. Vous les retrouverez après votre déconnexion." / Under [Do not add]: "It stays in this browser. You get it back after you sign out." |

**Values that no copy will hold.** When an older copy is already set aside and values differ, the sheet also says:

| Where | FR | EN |
| --- | --- | --- |
| Under the two sides, when only names, colours and notes of subjects differ | "1 matière a un nom, une couleur ou une note différents ici. Votre compte garde les siens." / "2 matières ont un nom, une couleur ou une note différents ici. Votre compte garde les siens." | "1 subject has a different name, colour or note here. Your account keeps its own." / "2 subjects have a different name, colour or note here. Your account keeps its own." |
| Same place, anything else | "1 élément est différent ici. Votre compte garde ses valeurs." / "2 éléments sont différents ici. Votre compte garde ses valeurs." | "1 item is different here. Your account keeps its values." / "2 items are different here. Your account keeps its values." |
| Next to it | [Comparer] | [Compare] |
| Under [Ajouter à mon compte], in place of "Tout reste aussi sur ce téléphone.", or of "Rien n'est supprimé." on the website | "Les valeurs différentes de ce téléphone sont effacées." | "The different values on this phone are erased." |
| Title when there is nothing to add, same person | "Votre compte a d'autres valeurs" | "Your account has other values" |
| Buttons when there is nothing to add | [Continuer] [Mettre de côté] | [Continue] [Set aside] |

Use "cette tablette" or "ce navigateur" where needed. The title "Ces données viennent d'un autre compte" stays first.
[Continuer] does the same as [Ajouter à mon compte], and [Mettre de côté] the same as [Ne pas ajouter].
On the website, a page that keeps nothing sets nothing aside: the button stays [Ne pas ajouter] /
[Do not add], with the sentence of that page under it.

**While it runs:** "Vos données arrivent" / "Your data is on its way". The app stays usable.

**At the end,** under a green check: "Tout est prêt" / "You're all set", the calendars and the counts, then [Terminé]
[Régler les notifications] / [Done] [Set up notifications], with "Les notifications et les rappels se règlent sur chaque
appareil." / "Notifications and reminders are set on each device." under the second one. The counts appear only once the
classes of the calendars are loaded, so a full account never reads "0 tâche". From the school picker, first launch ends
here. The website starts with "Vos calendriers et vos modifications sont sur cet appareil." / "Your calendars and changes
are on this device."

On the website, two other first sentences:

| Situation | FR | EN |
| --- | --- | --- |
| Nothing is here. The counts are not shown | Votre compte est vide pour le moment. Ce que vous ajouterez ici y sera enregistré. | Your account is empty for now. What you add here will be saved in it. |
| The page keeps nothing | Les données de votre compte sont affichées sur cette page. Elles ne sont pas gardées sur cet ordinateur. | Your account's data is shown on this page. It is not kept on this computer. |

On the website, [Essayer une autre connexion] / [Try another sign-in] signs out, loads the calendar again and opens the
account screen on the three buttons. A sign-out that fails keeps its page with [Réessayer] / [Try again], then does the
same.

**When values differed:** "2 matières avaient un nom, une couleur ou une note différents. Ceux de
votre compte ont été gardés. [Comparer]" / "2 subjects had a different name, colour or note. The ones
in your account were kept. [Compare]". The list shows both values. On a phone where the sheet was closed
before its end, the account screen shows the same sentence with [Comparer], until the list is opened or
the app is closed.

When something else than the name, colour or note of a subject differed, the phone and the website say "2 éléments étaient différents. Les valeurs de votre compte
ont été gardées." / "2 items were different. The values in your account were kept."

Without a personal event or a task, the phone counts what is left: "2 matières modifiées, 3 cours modifiés" / "2 changed
subjects, 3 changed classes".

**When joining fails on the phone.** Each one has [Réessayer] and [Fermer] / [Try again] and [Close], except the paused
accounts and the other person, which have [Fermer] / [Close] only. The words of the website are under "Web only".

| Case | FR | EN |
| --- | --- | --- |
| Offline | **Vous êtes hors ligne.** Rien n'a changé : vos données sont toujours sur ce téléphone. Réessayez avec une connexion. | **You are offline.** Nothing changed: your data is still on this phone. Try again with a connection. |
| Our server does not answer | **La connexion est indisponible pour le moment.** Rien n'a changé : vos données sont toujours sur ce téléphone. Réessayez plus tard. | **Sign-in is unavailable right now.** Nothing changed: your data is still on this phone. Try again later. |
| New accounts are paused | **La création de comptes est en pause.** Rien n'a changé : vos données sont toujours sur ce téléphone. L'application fonctionne normalement. Réessayez dans quelques jours. | **New accounts are paused.** Nothing changed: your data is still on this phone. The app works as usual. Try again in a few days. |
| The phone is full | **Il n'y a plus assez de place sur ce téléphone.** Rien n'a changé : vos données sont toujours là. Libérez de la place, puis réessayez. | **There is not enough room left on this phone.** Nothing changed: your data is still here. Free up some space, then try again. |
| Another person signed in meanwhile | **Une autre personne s'est connectée.** Rien n'a changé : vos données sont toujours sur ce téléphone. Pour les ajouter, reconnectez-vous à votre compte. | **Somebody else signed in.** Nothing changed: your data is still on this phone. To add it, sign in to your account again. |
| The data of the old app is not moved yet | **Vos données de l'ancienne version sont en cours de reprise.** Réessayez dans un instant. | **Your data from the previous version is still being moved.** Try again in a moment. |

## Everyday states, on the account screen only

On the phone, the screen opens with one symbol and one title: a green cloud when all is well, an orange symbol when the
student should look. Under it, the address with "Connecté avec Google" / "Signed in with Google" and [Ce qui est
enregistré] / [What is saved]. The website shows the method, the address and one line.

| State, on the phone | FR | EN |
| --- | --- | --- |
| Up to date | **À jour** Dernière synchronisation à 14:05 | **Up to date** Last synced at 14:05 |
| The same, on another day | **À jour** Dernière synchronisation le 12 mars à 14:05 | **Up to date** Last synced on 12 March at 14:05 |
| Waiting | **3 modifications à envoyer** Enregistré sur ce téléphone | **3 changes to send** Saved on this phone |
| Offline | **Hors ligne** Vos modifications partiront dès que vous serez en ligne. | **Offline** Your changes will be sent when you are back online. |
| Our problem, or paused by us | **La synchronisation n'a pas abouti** Vos modifications restent sur ce téléphone. Nouvel essai automatique. | **Sync did not go through** Your changes stay on this phone. It will try again on its own. |
| App too old | **Mettez TimeCalendar à jour** La synchronisation reprendra ensuite. Vos modifications restent sur ce téléphone. | **Update TimeCalendar** Sync resumes after the update. Your changes stay on this phone. |
| The account lost the data of this device | **Synchronisation en pause depuis le 12 mars** Votre compte n'a plus les données de ce téléphone. Elles sont toujours ici. Reprenez la synchronisation pour les y remettre. [Reprendre la synchronisation] | **Sync paused since 12 March** Your account no longer has the data from this phone. It is still here. Resume syncing to put it back. [Resume syncing] |
| Item too long | **1 élément est trop long pour être synchronisé** Le reste se synchronise normalement. [Voir] | **1 item is too long to sync** The rest syncs as usual. [View] |
| Item refused for another reason | **1 élément n'est pas synchronisé** Le reste se synchronise normalement. [Voir] | **1 item is not synced** The rest syncs as usual. [View] |

On the item itself: "Trop long pour être synchronisé. Raccourcissez-le pour le retrouver ailleurs." / "Too long to sync.
Shorten it to find it elsewhere."

While the sync is stopped, a row under the address says what waits and when it last worked: "3 modifications à envoyer" /
"3 changes to send", or "Dernière synchronisation à 14:05" / "Last synced at 14:05".

| State, on the website | FR | EN |
| --- | --- | --- |
| Up to date | À jour. Dernière synchronisation à 14:05. | Up to date. Last synced at 14:05. |
| The same, on another day | À jour. Dernière synchronisation le 12 mars à 14:05. | Up to date. Last synced on 12 March at 14:05. |
| Waiting | 3 modifications en attente d'envoi. Elles sont enregistrées dans ce navigateur. | 3 changes waiting to be sent. They are saved in this browser. |
| Offline | Hors ligne. Vos modifications partiront dès que vous serez en ligne. | Offline. Your changes will be sent when you are back online. |
| Our problem, or paused by us | La synchronisation n'a pas abouti. Vos modifications restent dans ce navigateur. Nouvel essai automatique. | Sync did not go through. Your changes stay in this browser. It will try again on its own. |
| App too old | Mettez TimeCalendar à jour pour reprendre la synchronisation. Vos modifications restent dans ce navigateur. | Update TimeCalendar to resume syncing. Your changes stay in this browser. |
| Item too long | 1 élément est trop long pour être synchronisé. [Voir] | 1 item is too long to sync. [View] |

No screen shows a support code: a student who asks for help gives their address.

**Session ended.** With "App too old", the only states that also show on Home.

> **Synchronisation en pause depuis le 12 mars**
> Vos modifications restent sur ce téléphone. Reconnectez-vous pour les envoyer.
> [Se reconnecter]

> **Sync paused since 12 March**
> Your changes stay on this phone. Sign in again to send them.
> [Sign in again]

Signing out stays where it always is, lower on the same screen.

[Se reconnecter] opens the method used last time. When the phone does not know it, the three buttons are there instead.
Closing the sign-in page, or [Annuler] / [Cancel] while joining, shows no message: the ended session is shown again as it was.
On the website, the box stays ticked for the same student only: whoever else signs in with it gets a session with the box
unticked.

| On the phone | FR | EN |
| --- | --- | --- |
| Beside the address, once the session has ended | Google, déconnecté | Google, signed out |
| Signing in again failed. The other cases keep the messages of "Signing in with an email address" | La connexion n'a pas abouti. Vos modifications restent sur ce téléphone. Réessayez. | Sign-in did not go through. Your changes stay on this phone. Try again. |
| Title of the refused items, after [Voir] / [View] | Éléments non synchronisés | Items not synced |
| Nothing is refused any more | Tous les éléments sont synchronisés. | Every item is synced. |

On each refused item, the phone says why with the words of the website, listed under "Web only".

## Conflicts

Two devices that change different things: silent. Two devices that change the same field: silent.

A deletion on one device that throws away text typed on another: one line, once, on each device that held the
item. An item that lived again and was deleted with another text has one line for each text.

> « Dentiste » a été supprimé, mais vous l'aviez modifié sur un autre appareil. [Restaurer]
> "Dentist" was deleted, but you had changed it on another device. [Restore]

The device that deleted the item shows this sentence. On every other device its end is shorter:

> « Dentiste » a été supprimé sur un autre appareil. [Restaurer]
> "Dentist" was deleted on another device. [Restore]

[Restaurer] brings the event back with its tasks. The line stays until it is used or closed, and disappears by
itself when the item was restored from another device. When the account kept another text instead, the one that
was brought back is offered again. When two texts would give the same sentence on
Home, the text itself is shown under it.

On a phone or tablet the line stays after signing out with the data kept, and after the account was deleted, on Home and
in "Compte et synchronisation". [Restaurer] then brings the item back on this device.

| On the phone | FR | EN |
| --- | --- | --- |
| Title of the list, on the account screen | Textes supprimés | Deleted texts |
| Under it | Gardés 30 jours sur ce téléphone. | Kept for 30 days on this phone. |
| A task that went with its event | Tâche : Rendre le TP | Task: Rendre le TP |
| Restored, for a screen reader | « Dentiste » a été restauré. | "Dentist" was restored. |
| Only a part came back | « Dentiste » n'a pas pu être restauré en entier. Son texte reste dans Compte et synchronisation pendant 30 jours. | "Dentist" could not be fully restored. Its text stays in Account and sync for 30 days. |
| It failed | « Dentiste » n'a pas pu être restauré. Son texte est toujours là. Réessayez. | "Dentist" could not be restored. Its text is still there. Try again. |

## Deleting a calendar, an event or a task

> **Supprimer « TD2 Info » ?**
> Il sera supprimé de tous vos appareils connectés à ce compte. 4 tâches liées à ses cours resteront
> dans « Tâches sans cours ».
> [Masquer plutôt] [Supprimer] [Annuler]

> **Delete "TD2 Info"?**
> It will be deleted from all your devices signed in to this account. 4 tasks linked to its classes
> will stay in "Tasks without a class".
> [Hide it instead] [Delete] [Cancel]

The sentence on devices appears when signed in. The sentence on tasks appears when there are some.
Deleting an event or a task keeps the message with [Annuler] that exists today for tasks.

**Tâches sans cours** / **Tasks without a class.** The last group of the task list. Each task shows the
name and date of the class it came from, and can be edited, ticked, deleted or attached to another
class with [Rattacher à un cours] / [Attach to a class].

**Examens sans cours** / **Exams without a class.** A group of the page "Tâches", right under "Examens à venir", shown
under "Tout" and "Examens". It lists each exam the student marked whose class is not found, until its end. No countdown
and no link to a class. It never feeds Home, the next exam, reminders, widgets or search.

| | French | English |
| --- | --- | --- |
| Under the name | Était prévu : {{when}} | Was planned: {{when}} |
| Footer | Le cours n’est plus dans votre calendrier. L’examen a peut-être été déplacé ou annulé : vérifiez auprès de votre établissement. | The class is no longer in your calendar. The exam may have been moved or cancelled: check with your school. |
| Button | Retirer | Remove |
| Button, spoken | Retirer {{title}} des examens | Remove {{title}} from exams |
| After removal | Retiré des examens, [Annuler] | Removed from exams, [Undo] |

## Signing out

**On a phone or tablet**

> **Se déconnecter ?**
> Votre compte et vos autres appareils ne changent pas.
> [Garder les données sur ce téléphone]
> [Retirer les données de ce téléphone]

> **Sign out?**
> Your account and your other devices do not change.
> [Keep the data on this phone]
> [Remove the data from this phone]

Both choices first try to send what is waiting. When something on this device is still not in the account, because
the network failed or because the account refused it:

| Choice | Text |
| --- | --- |
| Keep | "3 modifications ne sont pas encore dans votre compte. Elles restent sur ce téléphone et partiront si vous vous reconnectez." / "3 changes are not in your account yet. They stay on this phone and will be sent if you sign in again." |
| Remove | "3 modifications ne sont pas dans votre compte. Si vous continuez, elles seront perdues. [Réessayer] [Retirer quand même]" / "3 changes are not in your account. If you continue, they will be lost. [Try again] [Remove anyway]" |
| Remove, when nothing waits to be sent | [Voir] / [View] replaces [Réessayer] / [Try again], and opens the refused items and the texts thrown away, by name |
| Website, the session has ended | [Se reconnecter] / [Sign in again] replaces [Réessayer] / [Try again], or the three ways to sign in when the last one is not known |

"Keep" counts only what waits or was refused. A text thrown away stays offered on the phone.

While data is set aside, one more button: "Remettre les données d'avant le 12 mars" / "Put back the
data from before 12 March". It replaces what the phone shows, so it uses the same warning as "Remove". On the website,
only when this data does not come back by itself.

On a phone, the account screen shows the same offer when nobody is signed in, also after a deleted account. It always
asks before it replaces anything.

| Where | French | English |
| --- | --- | --- |
| Account screen, signed out or account deleted: row above the sign-in part | Remettre les données d'avant le 12 mars | Put back the data from before 12 March |
| Under that row | Mises de côté sur ce téléphone pendant 30 jours, puis effacées. | Set aside on this phone for 30 days, then erased. |
| Question, always shown | **Remettre les données d'avant le 12 mars ?** Elles remplaceront ce que montre ce téléphone. [Remettre] [Annuler] | **Put back the data from before 12 March?** It will replace what this phone shows. [Put back] [Cancel] |
| Added when something would be lost, one | 1 élément de ce téléphone n'est dans aucun compte. Si vous continuez, il sera perdu. | 1 item on this phone is not in any account. If you continue, it will be lost. |
| Added when something would be lost, several | 3 éléments de ce téléphone ne sont dans aucun compte. Si vous continuez, ils seront perdus. | 3 items on this phone are not in any account. If you continue, they will be lost. |
| It failed | Les données n'ont pas pu être remises. Rien n'a changé. Réessayez. | The data could not be put back. Nothing changed. Try again. |

**On the web**, no choice, and the same warning when something is not in the account:

> **Se déconnecter ?** Vos données seront retirées de cet ordinateur. Votre compte ne change pas.
> [Se déconnecter] [Annuler]
> Then: **Vous êtes déconnecté.** Pensez aussi à vous déconnecter de Google sur cet ordinateur.

> **Sign out?** Your data will be removed from this computer. Your account does not change.
> [Sign out] [Cancel]
> Then: **You are signed out.** Remember to sign out of Google on this computer too.

The last sentence appears for students who used Google or Apple.

| In the question | FR | EN |
| --- | --- | --- |
| The calendar of before comes back by itself | Votre calendrier d'avant la connexion reviendra. | Your calendar from before you signed in will come back. |
| It does not: under [Remettre les données d'avant le 12 mars] / [Put back the data from before 12 March] | Vous serez déconnecté, et ces données reviendront dans ce navigateur. | You will be signed out, and this data will come back to this browser. |
| After [Réessayer] / [Try again], something is still not sent | Tout n'a pas pu être envoyé. | Not everything could be sent. |
| After [Réessayer] / [Try again], all is sent | Vos modifications ont été envoyées. | Your changes were sent. |

With a loss, a list names what would be lost. Each line starts with its kind, and the last one says how many changes have
no line: deletions, other tabs, or the copy set aside.

| Line | FR | EN |
| --- | --- | --- |
| A calendar | Calendrier : L3 Info | Calendar: L3 Info |
| A subject | Matière : Algèbre linéaire | Subject: Algèbre linéaire |
| A class | Cours : Algèbre linéaire | Class: Algèbre linéaire |
| A personal event | Événement personnel : Dentiste | Personal event: Dentiste |
| A task | Tâche : Rendre le TP | Task: Rendre le TP |
| The last line, one | Et 1 autre modification. | And 1 other change. |
| The last line, several | Et 2 autres modifications. | And 2 other changes. |

When our server cannot be reached, "La déconnexion n'est pas terminée" / "Sign-out is not finished" replaces "Vous êtes
déconnecté." until the sign-out is finished: "Vos données ont été retirées de ce navigateur. Sur un ordinateur partagé,
réessayez avant de partir." / "Your data was removed from this browser. On a shared computer, try again before you
leave."

When other tabs that keep nothing are open: "Vos autres onglets TimeCalendar seront vidés aussi. Ce qu'ils n'ont pas
encore envoyé sera perdu." / "Your other TimeCalendar tabs will be emptied too. Anything they have not sent yet will be
lost."

**Everywhere,** at the bottom of the account screen: "Déconnecter mes autres appareils" / "Sign out on my other devices",
beside "Se déconnecter de ce téléphone" / "Sign out on this phone". The website says "Sign out my other devices". "Vos autres appareils ne recevront plus rien. Ce qu'ils contiennent déjà y reste." /
"Your other devices will receive nothing more. What they already hold stays on them."

When the session of the phone has ended: "Vos autres appareils sont peut-être encore connectés. Rien n'a
changé ici. Reconnectez-vous, puis réessayez." / "Your other devices may still be signed in. Nothing
changed here. Sign in again, then try again."

**The same moments on the phone:**

| Moment | FR | EN |
| --- | --- | --- |
| While it sends what waits | Envoi de vos dernières modifications… | Sending your last changes… |
| While it signs out | Déconnexion… | Signing out… |
| Under [Retirer les données de ce téléphone] / [Remove the data from this phone], while data is set aside | Les données d'avant le 12 mars seront effacées. | The data from before 12 March will be erased. |
| Under [Remettre les données d'avant le 12 mars] / [Put back the data from before 12 March] | Elles remplaceront ce que montre ce téléphone. | It will replace what this phone shows. |
| The button of its warning | [Remettre quand même] | [Put back anyway] |
| Sign-out failed | La déconnexion n'a pas abouti. Vos données restent sur ce téléphone. Réessayez. | Sign-out did not go through. Your data is still on this phone. Try again. |
| While the data is removed | Retrait des données de ce téléphone… | Removing the data from this phone… |
| The removal stopped halfway | **Le retrait n'est pas terminé** Des données sont encore sur ce téléphone. Réessayez. | **The removal is not finished** Some data is still on this phone. Try again. |
| Other devices, the question | Déconnecter vos autres appareils ? | Sign out your other devices? |
| Other devices, done | Vos autres appareils sont déconnectés. | Your other devices are signed out. |
| Other devices, failed | Vos autres appareils sont peut-être encore connectés. Rien n'a changé ici. Réessayez. | Your other devices may still be signed in. Nothing changed here. Try again. |

## Web only

**The account sheet, signed out.** A symbol, the title and one line, the box, the three buttons, then two rows.

> **Votre calendrier sur tous vos appareils**
> Facultatif. Ce n'est pas le compte de votre établissement.
> ☐ Rester connecté sur cet ordinateur. Seulement s'il est à vous
> [Continuer avec Google] [Continuer avec Apple] [Continuer par e-mail]
> Ce qui est enregistré ⌄
> Politique de confidentialité ›

> **Your calendar on all your devices**
> Optional. Not your school account.
> ☐ Stay signed in on this computer. Only if it is yours
> [Continue with Google] [Continue with Apple] [Continue with email]
> What is saved ⌄
> Privacy policy ›

In place of "Only if it is yours", while the box is unticked and this browser holds a calendar or typed data without an account:

> Cochez si c'est le vôtre, pour ajouter ce calendrier à votre compte

> Tick it if it is yours, to add this calendar to your account

"Ce qui est enregistré" / "What is saved" opens four rows:

| Row | FR | EN |
| --- | --- | --- |
| Saved | **Dans votre compte** Calendriers, événements personnels, tâches, examens marqués, événements masqués, et les noms, couleurs et notes de vos matières. | **In your account** Calendars, personal events, tasks, marked exams, hidden events, and the names, colours and notes of your subjects. |
| Not saved | **Sur chaque appareil seulement** Notifications, rappels de cours, thème et affichage. | **On each device only** Notifications, class reminders, theme and display. |
| Where | **Sur nos serveurs en Allemagne** Ni publicité, ni revente. Sans chiffrement de bout en bout : évitez d'y noter des informations de santé ou d'autres données sensibles. | **On our servers in Germany** No ads, no resale. Without end-to-end encryption: avoid writing health or other sensitive details. |
| Until when | **Supprimable à tout moment** Une fois connecté, supprimez votre compte depuis cet écran. | **Delete it any time** Once signed in, delete your account from this screen. |

**The joining question.** A symbol, the title, the address with [Changer] / [Change], then two rows: what this browser
holds, and what the account holds. Closing the sheet changes nothing and signs out.

> **Ajouter les données de ce navigateur ?**
> [Ajouter à mon compte] Rien n'est supprimé.
> [Ne pas ajouter] Gardées 30 jours dans ce navigateur, puis effacées.

> **Add this browser's data?**
> [Add to my account] Nothing is deleted.
> [Do not add] Kept in this browser for 30 days, then erased.

**The state of the sync,** signed in: a symbol, then a title and one line.

| State | FR | EN |
| --- | --- | --- |
| Up to date | **À jour** Dernière synchronisation à 14:05 | **Up to date** Last synced at 14:05 |
| Waiting | **3 modifications à envoyer** Enregistré dans ce navigateur | **3 changes to send** Saved in this browser |
| Offline | **Hors ligne** Vos modifications partiront dès que vous serez en ligne. | **Offline** Your changes will be sent when you are back online. |
| Failed | **La synchronisation n'a pas abouti** Vos modifications restent dans ce navigateur. Nouvel essai automatique. | **Sync did not go through** Your changes stay in this browser. It will try again on its own. |
| Too old | **Mettez TimeCalendar à jour** La synchronisation reprendra ensuite. Vos modifications restent dans ce navigateur. [Recharger] | **Update TimeCalendar** Sync resumes after the update. Your changes stay in this browser. [Reload] |
| Too long | **1 élément est trop long pour être synchronisé** Le reste se synchronise normalement. [Voir] | **1 item is too long to sync** The rest syncs as usual. [View] |
| Session over | **Synchronisation en pause depuis le 12 mars** Vos modifications restent dans ce navigateur. Reconnectez-vous pour les envoyer. [Se reconnecter] | **Sync paused since 12 March** Your changes stay in this browser. Sign in again to send them. [Sign in again] |

With the box unticked, "Gardez cette page ouverte." / "Keep this page open." takes the place of the words about this
browser.

| Line in the sidebar | FR | EN |
| --- | --- | --- |
| Signed out | Enregistré uniquement dans ce navigateur. Vider les données du site efface vos modifications. | Saved in this browser only. Clearing site data removes your changes. |
| Signed in | Enregistré dans votre compte à 14:05. | Saved in your account at 14:05. |
| Waiting, box ticked | Enregistré dans ce navigateur, pas encore envoyé. | Saved in this browser, not sent yet. |
| Waiting, box unticked | Pas encore envoyé. Gardez cette page ouverte. | Not sent yet. Keep this page open. |
| Sync stopped, box ticked | Synchronisation en pause. Vos modifications restent dans ce navigateur. | Sync paused. Your changes stay in this browser. |
| Box unticked | Session temporaire. Rien n'est gardé sur cet ordinateur. | Temporary session. Nothing is kept on this computer. |
| Storage blocked | Ce navigateur bloque l'enregistrement. Vos modifications disparaîtront à la fermeture. | This browser blocks storage. Your changes will disappear when you close it. |

With the box unticked, the calendar this browser held without an account is neither shown nor joined nor touched. It
comes back after sign-out. The page says so before signing in, under the box, and after: on the sheet "Ce compte est
vide" / "This account is empty", at the end of joining, and on the account screen. If the browser keeps another account,
the question about that account comes first.

> **Votre calendrier d'avant est gardé** Il revient après votre déconnexion. Pour l'ajouter à votre compte,
> reconnectez-vous en cochant « Rester connecté ».

> **Your earlier calendar is kept** It comes back after you sign out. To add it to your account, sign in again with "Stay
> signed in" ticked.

**Another account is kept in this browser.** This page replaces the calendar. It shows nothing of the first account, and
its first line is the address that was just used.

> **Un autre compte est déjà ici**
> Pour continuer, retirez ses données de ce navigateur. L'autre compte ne change pas.
> [Annuler] Rien n'est retiré, et vous êtes déconnecté.
> [Retirer et continuer]

> **Another account is already here**
> To continue, remove its data from this browser. The other account does not change.
> [Cancel] Nothing is removed, and you are signed out.
> [Remove and continue]

| Moment | FR | EN |
| --- | --- | --- |
| Changes not in the first account. The button is then the one of signing out with a loss | 2 modifications ne sont pas dans l'autre compte. Si vous continuez, elles seront perdues. Pour les garder, annulez, puis reconnectez-vous avec l'autre compte. | 2 changes are not in the other account. If you continue, they will be lost. To keep them, cancel, then sign in with the other account. |
| Their number is not known. Same button | Certaines modifications ne sont peut-être pas dans l'autre compte. Si vous continuez, elles seront perdues. | Some changes may not be in the other account. If you continue, they will be lost. |
| A button did nothing | Cela n'a pas abouti. Rien n'a changé. Réessayez. | That did not go through. Nothing changed. Try again. |
| The removal stopped halfway, here or at a sign-out | Des données sont peut-être encore dans ce navigateur. Réessayez. | Some data may still be in this browser. Try again. |
| In a tab that another one emptied | 1 modification n'avait pas été envoyée. Elle est perdue. | 1 change had not been sent. It is lost. |

**Other moments on the web**

| Moment | FR | EN |
| --- | --- | --- |
| New accounts are paused | **La création de comptes est en pause** Rien n'a changé, et TimeCalendar fonctionne sans compte. Réessayez plus tard. | **New accounts are paused** Nothing changed, and TimeCalendar works without an account. Try again later. |
| No space, while joining | **Le stockage de ce navigateur est plein** Rien n'a changé. Libérez de la place, puis réessayez. | **This browser's storage is full** Nothing changed. Free up some space, then try again. |
| Network lost, while joining | **Vous êtes hors ligne** Rien n'a changé. Réessayez une fois en ligne. | **You are offline** Nothing changed. Try again when you are back online. |
| Items refused for another reason than their length | **2 éléments ne sont pas synchronisés** Le reste se synchronise normalement. [Voir] | **2 items are not synced** The rest syncs as usual. [View] |
| One of them | Non synchronisé. Modifiez-le pour réessayer. | Not synced. Edit it to try again. |
| One of them, the account is full | Votre compte est plein. Supprimez d'autres éléments, puis modifiez celui-ci pour réessayer. | Your account is full. Delete other items, then edit this one to try again. |
| One of them, too many calendars | Votre compte contient déjà 30 calendriers. Supprimez-en un autre, puis modifiez celui-ci pour réessayer. | Your account already has 30 calendars. Delete another one, then edit this one to try again. |
| Other devices signed out | Vos autres appareils seront déconnectés dans 5 minutes au plus. | Your other devices will be signed out within 5 minutes. |
| That failed | Vos autres appareils sont peut-être encore connectés. Réessayez. | Your other devices may still be signed in. Try again. |
| Another account took its place in another tab | **Un autre compte est connecté** Cette page ne montre plus le compte précédent. Pour le retrouver, reconnectez-vous avec ce compte. [Ouvrir le calendrier] | **Another account is signed in** This page no longer shows the previous account. To get it back, sign in with that account again. [Open the calendar] |
| The server lost the account, box ticked | **Votre compte n'a plus vos données** Elles sont toujours ici. Reprenez la synchronisation pour les y remettre. [Reprendre la synchronisation] | **Your account no longer has your data** It is still here. Resume syncing to put it back. [Resume syncing] |
| The server lost the account, box unticked | **Votre compte n'a plus vos données** Elles sont toujours sur cette page. Gardez-la ouverte et reprenez la synchronisation. [Reprendre la synchronisation] | **Your account no longer has your data** It is still on this page. Keep it open and resume syncing. [Resume syncing] |
| Something is not sent, box unticked: under the line of state | Ce qui n'est pas envoyé dans les 12 heures sera perdu. | Anything not sent within 12 hours will be lost. |
| The session is over, box unticked | **Vous êtes déconnecté.** Sans « Rester connecté », une session dure 12 heures au plus. | **You are signed out.** Without "Stay signed in", a session lasts 12 hours at most. |
| After a sign-out, when the browser held a calendar before | Votre calendrier d'avant la connexion reviendra. | Your calendar from before you signed in will come back. |
| The data from before cannot come back, the storage is full | Le stockage de ce navigateur est plein. Vos données d'avant sont gardées, mais pas encore remises. Libérez de la place, puis réessayez. [Réessayer] | This browser's storage is full. Your earlier data is kept, but not put back yet. Free up some space, then try again. [Try again] |
| First line of the account, once the sign-in has ended | lea.m@example.fr, then: Google, déconnecté | lea.m@example.fr, then: Google, signed out |
| A deletion without an answer | Nous ne savons pas si votre compte a été supprimé. Réessayez. | We do not know whether your account was deleted. Try again. |
| A deletion, while the browser is cleaned | **Compte supprimé** Nous retirons vos données de ce navigateur. | **Account deleted** Your data is being removed from this browser. |
| A deletion, when that failed | **Compte supprimé** Des données sont peut-être encore dans ce navigateur. Réessayez. | **Account deleted** Some data may still be in this browser. Try again. |

## Deleting the account

One row for each place, then the button. The cross of the sheet cancels. The phone says:

> **Supprimer votre compte ?**
> **Effacé de nos serveurs** Votre compte et tout ce qu'il contient. Les copies de sauvegarde disparaissent en 30 jours au
> plus.
> **Retiré de vos navigateurs** Dès que votre calendrier y sera ouvert, avec une connexion à Internet.
> **Reste sur vos téléphones et tablettes** Ce téléphone et les autres gardent leurs données.
> [Supprimer mon compte]

> **Delete your account?**
> **Erased from our servers** Your account and everything in it. Backup copies disappear within 30 days at most.
> **Removed from your browsers** The next time your calendar is opened there, with an internet connection.
> **Stays on your phones and tablets** This phone and the others keep their data.
> [Delete my account]

On the website, a few words change. The row of the browsers says "Ici tout de suite. Ailleurs, dès que votre calendrier y
est ouvert, avec une connexion à Internet." / "Here right away. Elsewhere, the next time your calendar is opened there,
with an internet connection." The row of the phones has a title only. The address of the account is
under the title, and "Cette action est définitive." / "This cannot be undone." above the button. And [Annuler] / [Cancel] is under the button.

| Moment | FR | EN |
| --- | --- | --- |
| Done | Compte supprimé. Vos données restent sur ce téléphone. | Account deleted. Your data stays on this phone. |
| Done, Apple step skipped or failed | Also: Pour retirer TimeCalendar de votre identifiant Apple, sur un iPhone ou un iPad, ouvrez Réglages, votre nom, puis Se connecter avec Apple. | Also: To remove TimeCalendar from your Apple Account, on an iPhone or iPad, open Settings, your name, then Sign in with Apple. |
| Apple used, before deleting | Confirmez avec Apple pour que TimeCalendar soit aussi retiré de votre identifiant Apple. [Continuer avec Apple] [Supprimer sans cette étape] | Confirm with Apple so that TimeCalendar is also removed from your Apple Account. [Continue with Apple] [Delete without this step] |
| Apple confirmed, on the website | Apple a confirmé. Votre compte n'est pas encore supprimé. | Apple confirmed. Your account is not deleted yet. |
| Apple answered for another account, on the website | Apple a répondu pour un autre compte. Rien n'a été supprimé. Réessayez avec l'identifiant Apple de ce compte, ou supprimez sans cette étape. | Apple answered for another account. Nothing was deleted. Try again with the Apple Account of this account, or delete without this step. |
| Failed | La suppression n'a pas abouti. Votre compte existe toujours. Réessayez. | Deletion did not go through. Your account still exists. Try again. |
| No answer from our server, which may have deleted it, or an answer about another account | Nous n'avons pas pu confirmer la suppression. Votre compte existe peut-être encore. Réessayez. | We could not confirm the deletion. Your account may still exist. Try again. |
| The same after another try, when that one was refused | The line above, until the sheet closes | The same |
| The session of the phone has ended, maybe during the request | Nous n'avons pas pu confirmer la suppression. Reconnectez-vous, puis réessayez. | We could not confirm the deletion. Sign in again, then try again. |
| Our server no longer has the account, after a restore | The sentence of the same case on the account screen | The same |
| On another phone or tablet | Ce compte a été supprimé. Vos données restent sur cet appareil. | This account was deleted. Your data stays on this device. |
| In another browser | **Compte supprimé** Vos données ont été retirées de ce navigateur. | **Account deleted** Your data was removed from this browser. |
| Done, on the website | **Compte supprimé** Vos données ont été retirées de ce navigateur. | **Account deleted** Your data was removed from this browser. |
| Apple refused, on the phone | Apple n'a pas confirmé. Votre compte existe toujours. Réessayez, ou supprimez-le sans cette étape. | Apple did not confirm. Your account still exists. Try again, or delete it without this step. |
| Apple answered for another person, on the phone | Cet identifiant Apple n'est pas celui de votre compte. Votre compte existe toujours. Réessayez avec le bon, ou supprimez-le sans cette étape. | This Apple Account is not the one of your account. Your account still exists. Try again with the right one, or delete it without this step. |
| After the deletion, on the phone: the student also removes the data | **Retirer les données de ce téléphone ?** Votre compte n'existe plus. Vous ne pourrez pas retrouver ces données. [Retirer] [Annuler] | **Remove the data from this phone?** Your account no longer exists. You will not be able to get this data back. [Remove] [Cancel] |

The public page `timecalendar.app/account-deletion` starts with [Se connecter et supprimer] / [Sign in and delete], then
one row for each thing that is erased or stays, then the support address for somebody who can no longer sign in.

## Texts to correct elsewhere

- **Before any account exists:** "Synchroniser" becomes "Actualiser" wherever it means the school's
  timetable. The list, with file and line, is in [R07](research/R07-product.md), section 6.
- **With the first version that can sign in:** every published sentence that says there is no account,
  or that data never leaves the device. The list is in [R07](research/R07-product.md), section 7, and
  [R08](research/R08-privacy-security-ops.md), section 3. The new idea is "Compte facultatif : tout
  fonctionne sans" and "restent sur votre appareil, sauf si vous choisissez de les synchroniser".
