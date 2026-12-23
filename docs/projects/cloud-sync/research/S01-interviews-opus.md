# S01. Simulated student interviews: optional account and sync (Opus)

Date: 2026-12-23. Material tested: `R07-product.md`, section 5. Behaviour rules where section 5 has no text: `R06-edge-cases.md`, section 2. Code read at `origin/main` 02f4ed27; code paths are relative to the repository.

**These interviews are invented.** One model wrote all eight students, after reading the specification. They can expose a confusing sentence or a missing case. They cannot show demand, frequency or trust. When several students agree below, that is one author agreeing with itself, so read it as "worth checking", never as "students want".

I name the students instead of counting them, so that no one turns this into a percentage.

## Contents

1. How the sessions were run
2. The eight students
3. The interviews
4. Synthesis
   - 4.1 What converged
   - 4.2 Where they split
   - 4.3 Copy that failed, with replacements
   - 4.4 Expectations per moment, a to i
   - 4.5 Where R06 and R07 disagree, and what the sessions suggest
   - 4.6 Five hypotheses a real beta must check
   - 4.7 Smaller things to watch
   - 4.8 Limits

## 1. How the sessions were run

- Setting: spring 2027. The v4 app is in the stores and the web has hidden events, personal events and tasks. Neither is true today, so every habit with those features is imagined.
- Order: past habits first, with no mention of sync. Then the second-device problem, with no help. Then the signed-out account screen. Then the nine moments, expectation before copy each time.
- Settings as the students see it. OBSERVED in `mobile/src/features/settings/ui/settings-screen.tsx`: a Calendriers block with two rows, then five rows under Événements, then three under Préférences. The new row would follow Notifications, so it is the **eleventh row**. INFER: it sits below the fold on a small phone. I did not measure it.

What was shown for each moment:

| Moment | Shown | Source |
| - | - | - |
| a. Second device with other data | "Votre compte contient déjà des données", then the result screen | R07 5.5, 5.6 |
| b. Same subject renamed twice | No screen. Rule read aloud: the last change to reach the server is kept, silently. For a first merge: "les plus récents sont gardés. [Voir]" | R06 2.2, R07 5.6 |
| c. Tick against text edit | No screen. Rule: both are kept, silently | R06 2.2 |
| d. Delete against edit | No screen. Rule: the delete wins, silently | R06 C3 |
| e. Hide against show | No screen. Rule: the last change to reach the server wins, silently | R06 C9 |
| f. Calendar removed on one device | "Supprimer « L3 Info » ? Il disparaîtra de tous vos appareils connectés à ce compte." | R07 5.9 |
| g. Sign-out, borrowed computer and own phone | "Se déconnecter ?" with keep or remove, order swapped on the web | R07 5.9, 5.12 |
| h. Google in September, Apple in March | "Ce compte est vide. Vous attendiez vos données ?…" | R07 5.10 |
| i. Session expired three weeks ago | Row value "Reconnexion requise", then "Votre session a expiré" | R07 5.1, 5.8 |

In the tables, "Form" is what the student asked for: **silent** (it just happens), **after** (a message once it is done) or **before** (a question first).

## 2. The eight students

| Student | Age, studies | Devices | Tech ease | Patience | Covers |
| - | - | - | - | - | - |
| **Inès** (she) | 18, first-year psychology, Toulouse | Galaxy A15 only | Medium | Low | Phone only and happy. Does not care |
| **Maxence** (he) | 21, third-year law, Lyon | iPhone 14, Asus laptop on Windows | Good | High, picky | Heavy customisation |
| **Salomé** (she) | 22, fourth-year medicine, Nantes | Pixel 7a, iPad Air | Medium | Low, short on sleep | Android phone and iPad |
| **Yanis** (he) | 20, second-year management BUT, Lille | iPhone 11 crushed in October, now a second-hand Redmi Note 13 | Medium | Medium, still angry | iPhone to Android after a break. **Misunderstands** |
| **Sandrine** (she) | 38, second-year education sciences, Mulhouse. Back to study, two children | Galaxy A13 with a cracked screen and no free space, library PC | Low | High, worried | Shared library PC. **Misunderstands** |
| **Théo** (he) | 16, première générale, Angers | iPhone 12 handed down by his mother, iPad shared with his sister Lina, 12 | Fast, does not read | Very low | Lycéen. **Misunderstands**. Does not care |
| **Nour** (she) | 24, second-year master's in sociology, Rennes | Fairphone with /e/OS, Firefox on Linux | Very good | High | Refuses accounts. **Dislikes the feature** |
| **Damien** (he) | 26, first-year master's in management control, Nanterre. Three weeks at work, one at school | Galaxy S22, employer's HP laptop with Edge | Good | Medium | Alternant who edits on a work PC |

## 3. The interviews

### 3.1 Inès, phone only and happy

**Before.** She opens the app in the lift to check the room. She hides the optional tutoring classes and has never renamed anything. She changed phone in August: her brother's cable, one evening, "y avait tout, même WhatsApp, j'ai rien fait". The last thing she lost was a shopping list in Notes. "Pas grave, j'ai pris des pâtes."

**Finding it.** She has no second device, so I ask her to imagine a tablet. "Bah je télécharge l'appli et je remets ma fac. C'est deux minutes." She never thinks of moving anything across. Asked to walk through Settings, she stops at the row by herself:

> « Attends, c'est désactivé chez moi ? C'est pour ça que mon TD était pas à jour jeudi ? »

She read `Compte et synchronisation · Désactivé` as "my timetable is not being updated", and tapped it to switch it on. A quiet row had just alarmed the one student who needs nothing.

**The account screen.** After the first sentence: "Ah OK, donc c'est bon, ça marche sans. Ciao." She closes it. In her own words: "C'est si t'as deux téléphones." What leaves the phone: "Mes cours ? Enfin, ils y sont déjà, sur internet, non ?" No button pressed.

| Moment | Expected | After our copy or rule | Form |
| - | - | - | - |
| a | "Ça met tout ensemble." | Presses `Tout réunir` because it says "recommandé". "Y a trop de chiffres." | Silent |
| b | "Le dernier." | Fine | Silent |
| c | "Ben c'est coché, et c'est le nouveau texte." | Fine | Silent |
| d | "Supprimé, c'est supprimé." | Fine | Silent |
| e | "Le dernier que j'ai fait." | Fine | Silent |
| f | Gone from her phone. Has no other device in mind | "Ah, de partout ? OK, c'est écrit." | Before |
| g | Borrowed: everything gone. Own phone: "Pourquoi je me déconnecterais ?" | Keeps the data | Before, on the phone only |
| h | "J'aurais même pas capté. Je remets ma fac et voilà." | Presses `Continuer` | After |
| i | Nothing | "Laissez-moi tranquille avec ça." | Silent |

**What breaks trust.** A class that changed without an alert. Nothing about accounts.

**What makes her leave.** "Si un jour ça me demande de me connecter pour voir ma salle, je supprime."

### 3.2 Maxence, iPhone and Windows, heavy customisation

**Before.** He has renamed 31 subjects. Lectures are blue, seminars green, and each has an emoji. It took "un dimanche entier, et j'ai aimé ça". He changed iPhone two years ago through iCloud with no loss. The last thing he lost was four pages of a constitutional law sheet, in a browser tab. "Depuis, je fais Ctrl+S dans des sites où ça sert à rien."

**Finding it.** He goes to timecalendar.app on the laptop and looks for a sign-in button at the top right. There is none. He imports his timetable there, sees the raw titles, and says "ah non". He reads the line at the bottom of the side panel and follows its link: "Voilà. C'est exactement ma question, au bon endroit." On the phone he opens Calendriers first, looking for "partager" or "exporter", then finds the row by reading Settings to the end. "Je l'ai trouvé, mais parce que je lis tout."

**The account screen.** In his own words: "Mes réglages montent sur leur serveur et redescendent sur le PC." What leaves: he reads the list twice. "Matières, c'est la liste des matières, ou mes noms à moi ? C'est la seule chose qui m'intéresse et c'est un mot." He presses `Continuer avec Apple` on the iPhone, for Face ID, and hides his email. On Windows he says he would press Google, "parce que je suis déjà connecté". He has just created moment h and does not know it.

| Moment | Expected | After our copy or rule | Form |
| - | - | - | - |
| a | A comparison of both sides | "14 événements, 9 tâches, d'accord. Et mes 31 matières ? Vous ne les comptez pas, donc je pense que vous les perdez." Presses `Annuler` and takes screenshots first | Before |
| b | The last name he typed | Told that arrival at the server decides: "Donc mon PC qui dort depuis trois semaines se réveille et écrase mon téléphone ? Non." | After, with both names |
| c | Both | "Évidemment." | Silent |
| d | The later action wins. He edited after deleting, so he wants it | "Vous jetez une modification sans me le dire. Même si c'est rare, dites-le." | After, with a way back |
| e | The last action | Fine | Silent |
| f | Gone everywhere | "Clair. Et mes couleurs, si je le remets ?" The screen does not say | Before |
| g | Borrowed: wiped. Own phone: kept | Reads both lines, chooses correctly both times | Before, on the phone only |
| h | "L'appli me dit : vous avez déjà un compte Apple." | "« Peut-être une autre méthode », merci, mais laquelle ?" | After, with the method named |
| i | A message the first day | "Trois semaines, et c'est écrit dans un menu que j'ouvre deux fois par an ?" Likes the sentence with the date | After, somewhere he looks |

**What breaks trust.** His colours replaced by the raw ones, once. "Une seule fois, et je repasse sur Google Agenda."

**What makes him leave.** Losing the subjects, or "une couleur qui revient toute seule".

### 3.3 Salomé, Android phone and iPad

**Before.** She adds her hospital shifts as personal events, on the phone, between two patients. She checks her courses on the iPad next to Goodnotes. She changed phone two years ago, Pixel to Pixel. The last thing she lost was a swapped shift she had typed in an app and never saw again. "Je suis arrivée à l'hôpital, j'étais pas de garde. Enfin si. Enfin bref."

**Finding it.** She installs the app on the iPad and looks at the first screens for "se connecter". She sees the school search and starts typing, because that is what the screen asks. Two minutes later the iPad has her courses and none of her shifts.

> « Ah. Il a pas mes gardes. Bon, je vais les retaper. »

She does not think of Settings. When shown the returning-user row under the search, she says "ça je l'aurais vu, c'est là que je cherchais", then adds that today it would be a lie, since she has no account yet.

**The account screen.** In her own words: "C'est pour avoir les gardes sur l'iPad." What leaves: "Tout sauf les notifs." She presses Google on the Pixel. Three weeks later, on the iPad, she presses Apple because "c'est le premier et c'est un iPad".

| Moment | Expected | After our copy or rule | Form |
| - | - | - | - |
| a | The iPad copies the phone | Presses `Tout réunir`. The same timetable was imported by hand on the iPad. If the app does not recognise it, every class shows twice: "Vous avez dit « tout est réuni », moi je vois tout en double." | Before, with names |
| b | The last one typed | Fine | Silent |
| c | Both. Then hesitates: "« Rendre l'observation » devenu « + signature du chef »… en vrai c'est plus fini." | Accepts it | Silent |
| d | Kept. "Je l'ai modifié après, donc j'en ai besoin. C'est une garde." | "Là vous me refaites le coup de l'hôpital." | After, with a way back |
| e | Each device its own. On the iPad she hides lectures she does not attend, "pour faire propre" | Surprised that the phone changes too | Silent, but not shared |
| f | Gone from the iPad only | "Oula. Heureusement que c'est écrit." Presses `Annuler` and looks for "seulement sur l'iPad" | Before |
| g | On a ward PC: wiped, and by itself if she forgets | "Au bloc, personne se déconnecte de rien." Keeps the data on her own iPad | None on the web |
| h | The iPad says something is wrong | It says nothing. The screen "Ce compte est vide" is for an empty device, and her iPad already has a timetable. She reads "Vos données sont dans votre compte" and believes the two are linked | After |
| i | Finds out because the iPad lacks last week's shift | "Donc c'est moi qui dois découvrir la panne." | After, and one notification would be fine |

**What breaks trust.** A shift that disappears. "Un cours, j'arrive en retard. Une garde, c'est une collègue qui reste."

**What makes her leave.** Classes in double, or one missing shift.

### 3.4 Yanis, iPhone to Android after a break

**Before.** His iPhone 11 fell on the tram rails at Porte des Postes. The Redmi cost 110 euros, "et j'ai dû demander à mon père". He got WhatsApp back, not his photos since the summer. In TimeCalendar he had hidden the classes of the other half-group and added his shifts at a pizza place. All gone. "J'ai re-caché les TD un par un, dans le métro."

**Finding it.** He has already lived it. He looked on the new phone, on the first screens, for "restaurer" or "ancien téléphone". Then he looked for an email from the app. Today he would still start there. He reaches Settings only when asked, and reads the row: "Synchronisation, OK, c'est ça, mais c'est trop tard."

**The account screen.** He reads "retrouver vos calendriers et vos modifications sur (…) un nouveau téléphone" and lights up:

> « Donc si je me connecte, je récupère mes trucs de l'iPhone ? »

He believes the account holds the past. He signs in with Google and waits for his old hidden classes. When the app says his data is in his account, he looks for them and finds only the Redmi's. "Vous m'avez dit retrouver." This is the most painful misreading of the eight, because it hits a student who has just lost something.

What leaves the phone: "mes cours et mes shifts". Before pressing, he asks if it costs money and if it uses mobile data.

| Moment | Expected | After our copy or rule | Form |
| - | - | - | - |
| a | The account wins, the new phone has nothing of value | Chooses `Garder seulement les données du compte`. Thanks the second screen, because it names what goes | Before |
| b | "On s'en fout, le dernier." | Fine | Silent |
| c | Both | Fine | Silent |
| d | Deleted. "J'avais qu'à pas supprimer." | Fine | Silent |
| e | The last action. If in doubt, show it: "Un cours en trop, je râle. Un cours en moins, je suis absent." | Accepts | Silent |
| f | Gone everywhere | Fine | Before |
| g | Selling a phone: remove everything. Asks about the crushed iPhone: "Le gars qui le répare, il voit quoi ?" | `Retirer` is clear once he reads "Votre compte et vos autres appareils ne changent pas" | Before |
| h | Has three Gmail addresses, so the wrong Google is enough | "Lequel ? J'en sais rien, moi." | After, with the address shown |
| i | "C'est pile le jour où je casse le téléphone." | "Ça fait trois semaines que je crois être tranquille et je le suis pas." | After |

**What breaks trust.** Being told it is safe when it is not.

**What makes him leave.** A paid plan, or losing his shifts a second time.

### 3.5 Sandrine, shared library PC

**Before.** Her laptop died in July. She looks at her timetable on the phone, and works on a library PC between classes and the school run. She adds the children's medical appointments because "c'est le seul agenda que j'ouvre". The last phone change was done by the shop. The last thing she lost was a long message to a teacher, on the university site, when the session closed.

**Finding it.** At the library she types "timecalendar" in Google and opens the calendar. She sees "Ajoutez votre emploi du temps" and looks for "mon espace" or "me connecter". She does not touch the "⋯" menu: "les trois petits points, je sais jamais ce que ça fait". She stops there and would ask the person at the desk. Shown the line at the bottom of the welcome page, she reads it all, slowly, and gets stuck on "vider les données du site". She finds the text link in the end, by reading, not by looking.

**The account screen.** She reads every word. "Ça marche sans compte. Alors c'est quoi le piège ?" In her own words: "Je mets mon adresse et je retrouve mes cours sur les ordinateurs." On "synchronisé": "Comme la montre avec le téléphone ?" She chooses email, types her university address, and adds "celle-là je m'en souviens". It will be closed when she graduates. She looks for the delete option that the text places "ici" and finds nothing.

| Moment | Expected | After our copy or rule | Form |
| - | - | - | - |
| a | "Le téléphone, c'est le vrai." It should win | Cannot tell which side is "le compte" and which is "cet ordinateur". Presses `Annuler` | Before, with names |
| b | The phone's name | "Le dernier, d'accord, mais le dernier de quoi ?" | After |
| c | Both | "Tant qu'on me perd rien." | Silent |
| d | To be asked. It may be the dentist for her son | "Non. Un rendez-vous que j'ai corrigé, il doit rester." | Before |
| e | Confuses hiding with deleting | "Il est où, le cours ? Il est effacé ?" | After |
| f | On the library PC: gone from that PC only. She calls it "nettoyer derrière moi" | The sentence stops her: "Ah non, surtout pas mon téléphone !" | Before |
| g | On the library PC she closes the window and leaves | See below. **Wrong prediction, privacy** | None on the web |
| h | Presses "mot de passe oublié" on an address that has no account, and waits for an email that never comes | "Ce compte est vide" frightens her: "Vide ? Mais mes rendez-vous ?" | After, starting with the good news |
| i | "Expiré, comme un abonnement ? Il faut payer ?" | Calms down at "vos modifications restent sur ce téléphone" | After |

Moment g deserves the detail. At the library, the question offers `Retirer les données de ce navigateur` and `Garder les données`. She has lost too many things this year, so she presses:

> « Garder. Garder, c'est bien, non ? Je veux pas perdre. »

Her children's appointments stay on a public computer. To someone afraid of losing data, "Garder" sounds like the safe button. On the web it is the dangerous one, and putting it second did not help.

**What breaks trust.** Someone at the library reading the appointments. Or a word she does not know, in red.

**What makes her leave.** A password she cannot reset. She would delete the account "pour être tranquille" and keep the app.

### 3.6 Théo, 16, lycéen

**Before.** His timetable comes from Pronote. A friend showed him how to add the link "pour avoir le widget". He got his mother's iPhone in the summer, she reset it "et j'ai tout remis". The last thing he lost was a Minecraft world. "Trois ans."

**Finding it.** He wants the timetable on the family iPad. He takes a screenshot and sends it by AirDrop. "Voilà, fini." Pushed further, he looks in Calendriers for a share button. He scrolls Settings with one flick, passes the row and explains:

> « Compte, c'est Pronote, ça. J'ai déjà. »

**The account screen.** He looks at the three buttons, not the text. In his own words: "C'est pour se connecter au lycée ?" With `Continuer avec Google`, he would pick the Google account the lycée gave him. He first says he would close the screen, then presses it anyway "pour voir". He never says what leaves the phone. "Je sais pas, mes notes ?" He read "Matières" and "examens" as marks.

| Moment | Expected | After our copy or rule | Form |
| - | - | - | - |
| a | Nothing, it just works | On the shared iPad: presses `Tout réunir` because of "recommandé". Lina's collège timetable is now in his account and on his phone. **Wrong prediction** | Silent, until it hurts |
| b | "Le dernier." | Fine | Silent |
| c | Both | "Mais qui fait ça ?" | Silent |
| d | Deleted | Fine | Silent |
| e | The last action | Fine | Silent |
| f | Only his phone. After moment a, he deletes Lina's timetable from his phone, sees a long sentence and presses `Supprimer` | It also leaves the iPad. Lina has no timetable. **Wrong prediction, data loss** | Before, and shorter |
| g | "Retirer, ça supprime mon compte ?" On the shared iPad, whatever he removes includes what Lina typed | Presses `Garder` | Before |
| h | Finds it empty, thinks the app reset | "Ça a tout supprimé. Je désinstalle." Never reads the second sentence | After, in five words |
| i | Never finds out | "Session de quoi ?" | Silent |

Moments a and f together are a chain that neither R06 nor R07 describes. On a shared tablet, "nothing will be deleted" is true at the first step, and the clean-up at the second step deletes another person's data.

**What breaks trust.** "Si ma sœur voit mes trucs." He never thought about the reverse.

**What makes him leave.** Storage space, slowness, or a login he did not ask for.

### 3.7 Nour, refuses accounts

**Before.** She uses the app because the store page says "Aucun compte". She imported her timetable with the iCal link and turned notifications off. She changed phone in 2024 and rebuilt it by hand, on purpose. The last thing she lost was a set of interview notes; the recorder failed, not the software.

**Finding it.** For a second device she opens her calendar in Calendriers, to copy the iCal link and paste it in Firefox. The link is not shown there. She goes back to her university site for it. Then she reads Settings line by line, as she does with every app, and finds the row:

> « Désactivé. Parfait. Vous savez dire ce mot, c'est rare. »

The word that alarmed Inès reassures her.

**The account screen.** In her own words, almost word for word: "Mes événements personnels passent chez vous, en clair, liés à une adresse." She approves of the first sentence. She does not press anything. Her three objections:

- "« Nos serveurs », où, et qui peut lire ? Votre politique dit Francfort. Dites-le ici."
- "« Vous pouvez supprimer votre compte à tout moment, ici. » Ici, où ? Je n'ai pas de compte, il n'y a rien."
- "Je mettrais peut-être mes calendriers, jamais mes événements perso. Ce n'est pas proposé."

The rest was hypothetical for her.

| Moment | Expected | After our copy or rule | Form |
| - | - | - | - |
| a | A question, with "do nothing" as an answer | "`Annuler` est là, bien. Dites que ça annule aussi la connexion." | Before |
| b | The last one typed | Fine | Silent |
| c | Both | Fine | Silent |
| d | Deleted, everywhere, server included | "Si ça revient, c'est que vous ne supprimez pas vraiment." | Silent |
| e | The last action | Fine | Silent |
| f | Gone everywhere, and from the server | Asks whether the link leaves the server. Today's policy says it does | Before |
| g | Borrowed: wiped. "« Garder » ne devrait même pas exister sur un ordinateur." Own phone: her choice | Approves the phone version | Before, on the phone only |
| h | "Dites-le-moi, mais n'écrivez pas à n'importe qui qu'un compte existe avec mon adresse." | Approves "peut-être" for that reason | After |
| i | Told once, plainly | "Ne pas pousser à s'inscrire et cacher une panne, ce n'est pas la même chose." | After, no notification |

**What breaks trust.** Any reminder to sign in. Data that survives a deletion. A policy that still says "aucun compte".

**What makes her leave.** "Un seul bandeau « Créez un compte », et je pars. Avec un avis." She has nothing against others using it.

### 3.8 Damien, alternant with a work PC

**Before.** At the office he keeps the web calendar open next to Excel. His phone stays in his bag. He changed phone last year, Samsung to Samsung, "tranquille". The last thing he lost was typed on the work PC: Edge clears its data when it closes, by company rule. He had added a week of deadlines on the web on a Monday. "Mardi matin, plus rien. J'ai cru que j'étais fou."

**Finding it.** On the web he sees the round-arrows icon in the toolbar. The tooltip says `Synchronisé à 09:12`.

> « Ah bah c'est bon, c'est synchronisé. »

He takes out his phone, and nothing is there. He clicks the icon three more times. The icon refreshes the school feed; it has nothing to do with his phone. He then finds the storage line, recognises Tuesday's problem in it, and follows the link. On the phone he finds the row without trouble, last.

**The account screen.** In his own words: "Un compte pour que le PC et le téléphone aient la même chose, et je peux l'effacer." He looks for a Microsoft button, "vu que c'est ce que j'ai au boulot". He refuses to open his personal Google on the company PC, and chooses email. He asks which address to use: the work one ends in August.

| Moment | Expected | After our copy or rule | Form |
| - | - | - | - |
| a | To choose by kind of data | "`Tout réunir`, d'accord, mais pas mes événements perso sur le PC du boulot." Presses it, uneasy | Before |
| b | The last one typed | Knows the principle, asks "l'heure de qui ?" | Silent |
| c | Both | Fine | Silent |
| d | Deleted, but he wants to know | "Une ligne dans un historique, ça suffit." | After, with a way back |
| e | Each device its own: hide personal things at work, keep them on the phone | "Donc si je masque au bureau, je masque dans ma poche." | Silent, but not shared |
| f | A choice between "ici" and "partout" | The sentence is clear and blocks him: he wanted "ici" | Before |
| g | Borrowed: wiped. On the work PC, the browser does it anyway. In August he returns the PC and may forget | Asks how to close that session from his phone | None on the web |
| h | Expects a hint | Fine, asks to attach both methods to one account | After |
| i | On the web he sees it at once. On the phone he does not | "Mettez-le là où il y a déjà « Mis à jour à 8:12 »." | After |

**What breaks trust.** "Un événement « entretien » qui s'affiche pendant que je partage mon écran."

**What makes him leave.** He would delete the account the day he leaves the company if he could not close the session on the PC.

## 4. Synthesis

### 4.1 What converged

1. **They looked on the new device, not in the phone's Settings.** Maxence, Sandrine and Damien went to the website. Salomé and Yanis looked at the first screens of a fresh install. Inès would simply import again, and Théo sent a screenshot. Nour went for the iCal link. Nobody started at the Settings row. If this holds with real students, the web storage line (R8 in R07) and the returning-user row (R9) carry most of the discovery, and the Settings row is where people confirm it.
2. **Importing the timetable again is the real competitor.** It takes two minutes and gives the classes back. It loses only the personal edits. It also makes "both sides already have data, with the same timetable" the ordinary first merge, not the rare one.
3. **"TimeCalendar fonctionne entièrement sans compte" does its job.** Those who read it understood it (Théo did not read it), and Inès and Nour left satisfied. Keep it first.
4. **Small conflicts should stay silent.** Moments b, c and e raised little interest, as long as the last human action wins. Nobody asked for a conflict screen.
5. **"Last" means the last thing I typed, not the last thing the server received.** Maxence and Damien raised it on their own.
6. **Removing a calendar everywhere needs a question before.** The current sentence is clear, and it stopped Salomé and Sandrine from a mistake.
7. **On a computer that is not theirs, they want everything gone, without a choice.** Some of them would also forget to sign out.
8. **Once signed in, a silent stop feels like a broken promise.** Even Nour, who hates nudges, separated "do not push me to sign up" from "do not hide a failure". Inès and Théo did not care, but they would not have signed in deliberately either.
9. **Dates and places reassure.** "Depuis le 12 mars, vos modifications restent sur ce téléphone" was the best sentence tested.

### 4.2 Where they split

| Question | One side | Other side |
| - | - | - |
| Deleted on one device, edited later on another | Stays deleted: Inès, Yanis, Théo, and strongly Nour | Should be saved or at least announced: Maxence, Salomé, Sandrine, Damien |
| Hiding a class | Follows the student: Inès, Maxence, Yanis, Théo, Nour | Belongs to the device: Salomé, Damien |
| Removing a calendar | Everywhere: Maxence, Yanis, Nour | Only here: Inès, Salomé, Sandrine, Théo, Damien (all before reading our sentence) |
| Sync has stopped | One notification is acceptable: Salomé | Visible but never a notification: Nour, Maxence, Damien |
| `Désactivé` | Reassures: Nour | Alarms: Inès |
| Personal events in the account | The whole point: Salomé, Yanis | Never on the work PC (Damien), never at all (Nour) |

The first split has a pattern. Those who accept the delete add little by hand. Those who object use personal events for things with a cost: a shift, a medical appointment. The damage depends on the content, and the app cannot see that.

### 4.3 Copy that failed, with replacements

Ordered by damage. **Must fix** means a wrong prediction that loses data, leaks data or leaves a false sense of safety.

| # | Where | What went wrong | Level |
| - | - | - | - |
| C1 | Web sign-out, "Garder" | Sandrine kept private data on a public PC, thinking it was the safe choice | Must fix |
| C2 | "Ce compte est vide" | Never shown to Salomé, because her iPad was not empty. She believed the devices were linked | Must fix |
| C3 | "retrouver… un nouveau téléphone" | Yanis expected data from a phone that never had an account | Must fix |
| C4 | `Tout réunir` with "recommandé" and counts only | Théo added his sister's timetable, then deleted it for her | Must fix |
| C5 | "Votre session a expiré", only in Settings | Yanis and Salomé felt safe for three weeks. Sandrine read a subscription to pay | Must fix |
| C6 | "les plus récents sont gardés" | Not true under R06's first-merge rule, where the account's value wins | Must fix |
| C7 | `Désactivé` | Inès thought her timetable was not updating | Should fix |
| C8 | "Compte" | Théo read Pronote, twice | Should fix |
| C9 | "Matières" in the list of what syncs | Maxence could not find his names and colours. Théo thought of marks | Should fix |
| C10 | "supprimer votre compte à tout moment, ici" | Nour and Sandrine looked for a button that a signed-out student does not have | Should fix |
| C11 | Merge counts | Maxence's 31 subjects are missing from the list, so he assumed they were lost | Should fix |
| C12 | `Synchronisé à 09:12` on the web | Damien believed the phone and the PC were linked | Should fix, already R5 in R07 |

#### C1. Sign-out on the web

No keep or remove question. This matches R06 (A9) and drops the web variant in R07 5.12. The owner's rule about asking was given for the phone.

> FR: **Se déconnecter de ce navigateur ?** Vos données seront retirées de cet ordinateur. Elles restent dans votre compte. [Se déconnecter] [Annuler]
>
> EN: **Sign out of this browser?** Your data will be removed from this computer. It stays in your account. [Sign out] [Cancel]

The warning about unsent changes still comes first when there are any.

Because people forget to sign out, the web sign-in also needs an unticked box:

> FR: Rester connecté sur cet ordinateur. À cocher seulement s'il est à vous.
> EN: Stay signed in on this computer. Only tick this if it is yours.

On the phone the question stays. Each choice gets its consequence:

> FR: [Garder les données sur ce téléphone] · [Retirer les données de ce téléphone] Elles restent dans votre compte.
> EN: [Keep the data on this phone] · [Remove the data from this phone] It stays in your account.

#### C2. A new account created by mistake

Show it whenever a sign-in **creates** an account, whatever the device contains. Start with the good news, and say where to find the answer.

> FR: **Nouveau compte créé avec Apple**
> Vous aviez déjà un compte TimeCalendar ? Vos données y sont toujours. Pour savoir comment vous vous étiez connecté, ouvrez Réglages → Compte et synchronisation sur votre autre appareil.
> [Utiliser un autre compte] [Continuer avec ce nouveau compte]
>
> EN: **New account created with Apple**
> Already had a TimeCalendar account? Your data is still there. To see how you signed in, open Settings → Account and sync on your other device.
> [Use another account] [Continue with this new account]

- `Utiliser un autre compte` must undo the first step, so that the iPad's data does not end up in both accounts.
- The text must not say that an account exists for a given address. Nour's point: that would tell a stranger.
- It only works if the signed-in screen always shows the method and the address, as R07 and R06 both plan.

#### C3 and C8. What the account is for

> FR: TimeCalendar fonctionne entièrement sans compte.
> Un compte TimeCalendar garde vos calendriers et vos modifications **à partir de maintenant**, pour les avoir aussi sur vos autres appareils. Il ne contient pas ce qui était sur un téléphone déjà perdu.
> Ce n'est pas le compte de votre établissement.
>
> EN: TimeCalendar works fully without an account.
> **From now on**, a TimeCalendar account keeps your calendars and changes, so you also have them on your other devices. It does not contain what was on a phone you already lost.
> It is not your school account.

#### C4 and C11. Both sides have data

Names let a student recognise a stranger's timetable. Counts do not. Drop "recommandé" and put the consequence under each button.

> FR: **Ce téléphone et votre compte contiennent des données différentes**
> Votre compte : **L3 Droit**, **Révisions** · 31 matières personnalisées, 14 événements personnels, 9 tâches, 6 cours masqués
> Ce téléphone : **L3 Droit** · 3 événements personnels, 4 tâches
> [Tout réunir] Rien n'est supprimé. Les données de ce téléphone iront aussi dans votre compte.
> [Utiliser seulement celles du compte] Les données de ce téléphone seront effacées.
> [Annuler] Rien ne change et vous restez déconnecté.
>
> EN: **This phone and your account have different data**
> Your account: **L3 Droit**, **Révisions** · 31 customised subjects, 14 personal events, 9 tasks, 6 hidden classes
> This phone: **L3 Droit** · 3 personal events, 4 tasks
> [Combine everything] Nothing is deleted. This phone's data will also go to your account.
> [Use only the account's data] This phone's data will be erased.
> [Cancel] Nothing changes and you stay signed out.

On a tablet or in a browser, add one line:

> FR: Vous partagez cet appareil ? Vérifiez que ces calendriers sont les vôtres.
> EN: Do you share this device? Check that these calendars are yours.

#### C5. Sync has stopped

"Expiré" sounds like an end date or a payment. "En pause" says it can resume.

> FR, row value: En pause
> FR: **Synchronisation en pause depuis le 12 mars**
> TimeCalendar fonctionne normalement. Depuis cette date, vos modifications restent sur ce téléphone. Elles partiront quand vous vous reconnecterez.
> [Se reconnecter] [Se déconnecter]
>
> EN, row value: Paused
> EN: **Sync paused since 12 March**
> TimeCalendar works as usual. Since then, your changes stay on this phone. They will be sent when you sign in again.
> [Sign in again] [Sign out]

Place: see hypothesis 5. Damien's suggestion costs no new surface. Home already has a status line ("Mis à jour à 8:12", key `home.status.updatedTime`). For a signed-in student only, it could read:

> FR: Mis à jour à 8:12 · Synchronisation en pause
> EN: Updated at 8:12 · Sync paused

This changes R07's default for Q4, so it is **the owner's decision**. It is a failure message for someone who opted in, not a push to sign in.

#### C6. Different settings on both sides

Pick the sentence that matches the rule that ships. With R06's rule (the account's value wins a first merge):

> FR: 2 matières avaient des réglages différents. Ceux de votre compte ont été gardés. [Comparer]
> EN: 2 subjects had different settings. The ones in your account were kept. [Compare]

Also add, for a timetable imported twice that the app did not recognise:

> FR: Un cours apparaît deux fois ? Le même emploi du temps a peut-être été ajouté deux fois. [Voir mes calendriers]
> EN: Does a class appear twice? The same timetable may have been added twice. [View my calendars]

#### C7. The row value

> FR: Compte et synchronisation · **Facultatif**
> EN: Account and sync · **Optional**

It says the owner's principle in one word and does not look like something to repair. Cost: it is not a state like the other values in R07 5.1, and Nour liked `Désactivé`. I rejected `Non connecté`, which reads as "no network".

#### C9. What syncs

> FR: Calendriers, noms et couleurs des matières, événements masqués, événements personnels, tâches et examens marqués. Pas vos résultats scolaires.
> EN: Calendars, subject names and colours, hidden events, personal events, tasks and marked exams. Not your grades.

Do not shorten the French to "Pas vos notes": subjects also carry a personal note in the app ("Note de la matière", `mobile/src/i18n/locales/fr.json:1053`), and that note does sync.

#### C10. Where the data goes

> FR: Ces données sont enregistrées sur nos serveurs, en Allemagne. Ni publicité, ni revente. Une fois connecté, vous pourrez supprimer votre compte depuis cet écran.
> EN: This data is stored on our servers, in Germany. No ads, no resale. Once signed in, you can delete your account from this screen.

OBSERVED: the published policy already states Frankfurt, no advertising and no resale (`web/src/locales/fr/privacyPolicy.json`). Check that the identity service and backups are in the same place before using it.

#### C12. Refresh is not sync

Already in R07 section 6. Damien's session is one more reason to ship it before the account: the icon's tooltip gave a false confirmation, not only an unclear word.

#### Copy that worked, to keep

- "TimeCalendar fonctionne entièrement sans compte."
- "Votre compte et vos autres appareils ne changent pas."
- "Il disparaîtra de tous vos appareils connectés à ce compte." The button could say `Supprimer partout` / `Delete everywhere`, for those who read only buttons.
- The second confirmation in 5.5, which names what will be erased.
- "Depuis le 12 mars, vos modifications restent sur ce téléphone."

### 4.4 Expectations per moment, a to i

| Moment | What they expected | Form that fits | What would lose their trust | Suggestion |
| - | - | - | - | - |
| **a.** Second device with other data | Most expected the two to be added together. Sandrine expected the phone to win | **Question before**, with calendar names, then a result | Classes in double. Customised subjects gone. Someone else's timetable mixed in | Keep the question. Use the C4 text |
| **b.** Subject renamed twice | The last name typed | **Silent** every day. In a first merge, one line with [Comparer] | An old name coming back from a laptop that was asleep | See the note below |
| **c.** Tick against text | Both kept | **Silent** | A done task that comes back, or typed text that vanishes | Keep the R06 rule |
| **d.** Delete against edit | Split: deleted, or saved because edited later | **Silent for the delete, message after when an edit was discarded** | A shift or appointment that vanishes. For Nour, a deleted item that returns | Keep "delete wins". Test one line with [Rétablir] |
| **e.** Hide against show | The last action. Salomé and Damien expected each device to be separate | **Silent** | A class hidden without knowing, then missed | When unsure, show the class |
| **f.** Calendar removed | Many expected "only here" until they read the text | **Question before** | A timetable gone from the phone after tidying a computer | Keep the text. Say what happens to its tasks |
| **g.** Sign-out | Borrowed: all gone. Own phone: mostly keep | **No choice on the web, question on the phone** | Private events left on a public PC. Data lost on the phone | Use C1 |
| **h.** Google, then Apple | That the app would tell them which method they used before | **Message after**, on every new account | "Empty" read as "erased". Or no message at all | Use C2. Let a student add a second method |
| **i.** Expired three weeks ago | To have been told | **Message after**, visible where they already look | Finding out from the other device, or on the day the phone breaks | Use C5. Owner decides on the Home status line |

Notes:

- **b, arrival order.** R06 orders changes by arrival at the server and ignores device clocks, for good reasons. The visible effect is that a laptop offline for three weeks can bring back an older name. For a subject name this is cheap to repair, so I would accept it. But then no text may say "le plus récent".
- **d, the discarded edit.** R06 already keeps deleted content for 30 days for support, so the data exists. A line such as `« Garde CHU » a été supprimé sur un autre appareil. [Rétablir]` / `"Garde CHU" was deleted on another device. [Restore]` would appear only when an edit was thrown away. Nour would object to the 30 days, so the policy must state them.
- **e, first merge.** R06 takes the union of hidden events. A class visible on the laptop can then disappear from it. The result screen should say it: `6 cours masqués` / `6 hidden classes`.
- **f, tasks.** OBSERVED: removing a calendar today deletes the calendar and its events, and leaves the tasks in the database (`mobile/src/features/calendar-sources/data/user-calendars/repository.ts:55-60`). Nobody has written what the student should be told.
- **f, the policy.** Today's policy says that deleting a calendar in the app deletes it from the servers. R06 (D1) changes that when an account references it. Nour would notice, so the policy sentence must change too.

### 4.5 Where R06 and R07 disagree, and what the sessions suggest

| Topic | R07 | R06 | Suggested by the sessions |
| - | - | - | - |
| First sign-in, both sides full, phone never connected | Ask | Do not ask, add everything | **Ask.** Not because data is lost, but because data from someone else can come in and then be deleted for them |
| Winner in a first merge | "les plus récents" | The account's value | Either is fine. The text must match the rule |
| Web sign-out | Keep or remove, remove first | Always remove | **Always remove** |
| Wrong account | Message on an empty device | "New account created" everywhere | **Everywhere** |
| Softer alternative to removing a calendar | None proposed | "Hiding is the softer choice", but visibility is shared | **Gap.** Remove means everywhere and hide means everywhere, so Damien and Salomé have no "only on this device" |

The last line is a product gap, not a wording problem. Cheapest options: make calendar visibility a per-device setting, or accept the gap and say so in the support page. I would first count how many beta users ask.

### 4.6 Five hypotheses a real beta must check

None of these needs new tracking on the phone. All fit the rules in R07 section 10.

**H1. The row is found by those who need it, and leaves the others alone.**
- Check: five short sessions with real students. Give the second-device task, watch where they look first, then ask what the row means to them.
- Compare `Désactivé` with `Facultatif`.
- Fails if one person thinks the timetable is not updating, or if those who want a second device never reach either the row or the web link.

**H2. Most second devices already hold the same timetable, imported again by hand.**
- Check: server totals of first merges by type (one side empty, both full), and of accounts that end up with two calendars from the same school.
- Fails if accounts often end up with doubles. Recognising the same timetable then becomes core work, and R06's "accept and document" for case A6 is no longer enough.

**H3. Students can say what each button will do, before pressing it.**
- Check: volunteers predict aloud the result of `Tout réunir`, `Garder seulement` and `Annuler`, including one session on a shared tablet. Same for sign-out.
- Fails with a single wrong prediction about losing data or exposing it.

**H4. Signing in with a second method by mistake happens, and our message repairs it.**
- Check: accounts still empty after seven days, new accounts created on a device that already had data, and use of `Utiliser un autre compte`.
- Fails if support receives "my data is gone" from people whose data sits in another account.

**H5. A paused sync is noticed in time with only the Settings row.**
- Check: days between the end of a session and the next sign-in, as a total. Ask beta users who were paused how they found out.
- Fails if they learned from the other device, or never. Then the Home status line is needed.

### 4.7 Smaller things to watch

- **Edits discarded by a delete.** A server counter is enough. If it stays near zero, skip the [Rétablir] line.
- **School and work addresses.** Sandrine, Théo and Damien would each have used an address that will be closed one day. A hint on the email screen would help: `Utilisez une adresse personnelle : celle d'une école ou d'une entreprise peut être fermée.` / `Use a personal address: a school or work address may be closed later.` It cannot help with a school Google account.
- **Leaving a computer behind.** Yanis (crushed phone) and Damien (work PC) both asked how to end a session from another device. This supports R07's choice of the device list as first follow-up.
- **Personal events at work.** Damien's worry has no answer in the current plan. Web sign-in is all or nothing. Signing out is the only protection.
- **A child's data on a shared tablet.** In Théo's chain, the timetable of a 12-year-old lands in his account. The policy says the service does not knowingly collect identifiable data from children under 15. Worth one line in the legal review.
- **Reminders of the owner's rule.** For Inès, Nour and Théo, a request to sign in is a reason to uninstall. Nothing here weakens "no nudges" for signed-out students.

### 4.8 Limits

- One model played the interviewer and every student, and had read R06 and R07. The students are more articulate, and more relevant, than real ones.
- The brief asked for some misunderstandings. Their presence proves nothing about how often they would happen.
- I described screens in words. Nothing was rendered, so position, size and colour were not tested. The "eleventh row" is counted from code, not seen.
- The sign-in page itself (Keycloak, its address, its language) is not in R07 section 5, so it was not tested. An unknown address in the browser at that moment could worry Sandrine and Nour.
- Not covered: a screen reader user, English speakers, a student who shares one phone, and anyone under 15.
- Every replacement text here is a proposal by the same model that found the fault. It needs the same test as the original.
