// The texts of docs/projects/cloud-sync/screens.md, word for word, by story.

const FR = {
  signedIn: "Vous êtes connecté avec Apple : lea.m@example.fr",
  device: "Sur ce téléphone : L3 Info · 4 événements personnels, 7 tâches",
  account:
    "Dans votre compte : L3 Info, Anglais B2 · 14 événements personnels, 22 tâches",
  emptyHelp:
    "Vous en aviez déjà un ? Vous avez peut-être utilisé une autre méthode de connexion ou une autre adresse. Votre autre appareil l'indique dans Compte et synchronisation.",
  choices: [
    "Ajouter",
    "Rien n'est supprimé.",
    "Ne pas ajouter",
    "Ces données sont mises de côté sur ce téléphone pendant 30 jours, puis effacées.",
    "Annuler",
    "Rien ne change et vous restez déconnecté.",
  ],
}

const EN = {
  signedIn: "You are signed in with Apple: lea.m@example.fr",
  device: "On this phone: L3 Info · 4 personal events, 7 tasks",
  account:
    "In your account: L3 Info, Anglais B2 · 14 personal events, 22 tasks",
  emptyHelp:
    "Already had one? You may have used another sign-in method or address. Your other device shows it under Account and sync.",
  choices: [
    "Add",
    "Nothing is deleted.",
    "Do not add",
    "This data is set aside on this phone for 30 days, then erased.",
    "Cancel",
    "Nothing changes and you stay signed out.",
  ],
}

const FR_TITLE = "Ajouter les données de ce téléphone à votre compte ?"
const EN_TITLE = "Add this phone's data to your account?"

export const SCREEN_TEXTS = {
  fr: {
    question: [FR_TITLE, FR.signedIn, FR.device, FR.account, ...FR.choices],
    "hidden-address": [
      FR_TITLE,
      "Vous êtes connecté avec Apple (adresse masquée)",
      FR.device,
      FR.account,
      ...FR.choices,
    ],
    "question-tablet": [
      "Ajouter les données de cette tablette à votre compte ?",
      "Vous êtes connecté avec Google : lea.m@example.fr",
      "Sur cette tablette : L3 Info · 4 événements personnels, 7 tâches",
      FR.account,
      "Vous partagez cet appareil ? Vérifiez que ces calendriers sont les vôtres.",
      ...FR.choices.map((text) =>
        text.replace("ce téléphone", "cette tablette"),
      ),
    ],
    "empty-account": [
      FR_TITLE,
      "Vous êtes connecté avec une adresse e-mail : lea.m@example.fr",
      FR.device,
      `Votre compte est vide. ${FR.emptyHelp}`,
      ...FR.choices,
    ],
    "nothing-anywhere": [
      "Ce compte est vide",
      FR.signedIn,
      FR.emptyHelp,
      "Utiliser ce compte",
      "Essayer une autre connexion",
    ],
    "other-account": [
      "Ces données viennent d'un autre compte",
      FR.signedIn,
      FR.device,
      FR.account,
      ...FR.choices,
    ],
    "replaces-copy": [
      FR_TITLE,
      FR.signedIn,
      FR.device,
      FR.account,
      ...FR.choices.with(
        3,
        "Ces données sont mises de côté sur ce téléphone pendant 30 jours, puis effacées. Elles y remplacent vos données d'avant le 12 mars, qui seront effacées tout de suite.",
      ),
    ],
    "question-signed-in": [
      FR_TITLE,
      FR.signedIn,
      FR.device,
      `Votre compte est vide. ${FR.emptyHelp}`,
      ...FR.choices.slice(0, -1),
      "Rien ne change ici et vous serez déconnecté.",
    ],
    "not-yet": [
      "Rejoindre ce compte n'est pas encore possible.",
      "Votre compte contient déjà des données, et ce téléphone aussi. Une prochaine version de l'application pourra les réunir. Rien ne change ici et vous serez déconnecté.",
      "Fermer",
    ],
    waiting: ["Vos données arrivent"],
    end: [
      "Vos calendriers et vos modifications sont sur cet appareil.",
      "L3 Info, Anglais B2 · 14 événements personnels, 22 tâches",
      "2 matières avaient un nom, une couleur ou une note différents. Ceux de votre compte ont été gardés.",
      "Comparer",
      "Les notifications et les rappels se règlent sur chaque appareil.",
      "Terminé",
      "Régler les notifications",
    ],
  },
  en: {
    question: [EN_TITLE, EN.signedIn, EN.device, EN.account, ...EN.choices],
    "hidden-address": [
      EN_TITLE,
      "You are signed in with Apple (hidden address)",
      EN.device,
      EN.account,
      ...EN.choices,
    ],
    "question-tablet": [
      "Add this tablet's data to your account?",
      "You are signed in with Google: lea.m@example.fr",
      "On this tablet: L3 Info · 4 personal events, 7 tasks",
      EN.account,
      "Do you share this device? Check that these calendars are yours.",
      ...EN.choices.map((text) => text.replace("this phone", "this tablet")),
    ],
    "empty-account": [
      EN_TITLE,
      "You are signed in with an email address: lea.m@example.fr",
      EN.device,
      `Your account is empty. ${EN.emptyHelp}`,
      ...EN.choices,
    ],
    "nothing-anywhere": [
      "This account is empty",
      EN.signedIn,
      EN.emptyHelp,
      "Use this account",
      "Try another sign-in",
    ],
    "other-account": [
      "This data comes from another account",
      EN.signedIn,
      EN.device,
      EN.account,
      ...EN.choices,
    ],
    "replaces-copy": [
      EN_TITLE,
      EN.signedIn,
      EN.device,
      EN.account,
      ...EN.choices.with(
        3,
        "This data is set aside on this phone for 30 days, then erased. It replaces your data from before 12 March, which is erased right away.",
      ),
    ],
    "question-signed-in": [
      EN_TITLE,
      EN.signedIn,
      EN.device,
      `Your account is empty. ${EN.emptyHelp}`,
      ...EN.choices.slice(0, -1),
      "Nothing changes here and you will be signed out.",
    ],
    "not-yet": [
      "Joining this account is not possible yet.",
      "Your account already has data, and so does this phone. A later version of the app will be able to put them together. Nothing changes here and you will be signed out.",
      "Close",
    ],
    waiting: ["Your data is on its way"],
    end: [
      "Your calendars and changes are on this device.",
      "L3 Info, Anglais B2 · 14 personal events, 22 tasks",
      "2 subjects had a different name, colour or note. The ones in your account were kept.",
      "Compare",
      "Notifications and reminders are set on each device.",
      "Done",
      "Set up notifications",
    ],
  },
}
