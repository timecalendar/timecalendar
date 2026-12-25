// The texts of docs/projects/cloud-sync/screens.md, word for word, by story. A story
// may show more than its texts: what screens.md does not write is in the catalogs.

const FR = {
  signOut: [
    "Se déconnecter ?",
    "Votre compte et vos autres appareils ne changent pas.",
    "Garder les données sur ce téléphone",
    "Vos prochaines modifications resteront ici, sauf si vous vous reconnectez.",
    "Retirer les données de ce téléphone",
    "Votre compte ne change pas.",
    "Annuler",
  ],
  lose: "3 modifications ne sont pas dans votre compte. Si vous continuez, elles seront perdues.",
}
const EN = {
  signOut: [
    "Sign out?",
    "Your account and your other devices do not change.",
    "Keep the data on this phone",
    "Your next changes will stay here, unless you sign in again.",
    "Remove the data from this phone",
    "Your account does not change.",
    "Cancel",
  ],
  lose: "3 changes are not in your account. If you continue, they will be lost.",
}

export const SCREEN_TEXTS = {
  fr: {
    "sign-out": FR.signOut,
    "sign-out-tablet": [
      "Garder les données sur cette tablette",
      "Retirer les données de cette tablette",
    ],
    "put-back": [
      ...FR.signOut.with(
        5,
        "Votre compte ne change pas. Les données d’avant le 12 mars seront effacées.",
      ),
      "Remettre les données d’avant le 12 mars",
    ],
    "copy-row": [
      "Remettre les données d’avant le 12 mars",
      "Mises de côté sur ce téléphone pendant 30 jours, puis effacées.",
    ],
    "keep-warning": [
      "3 modifications ne sont pas encore dans votre compte. Elles restent sur ce téléphone et partiront si vous vous reconnectez.",
    ],
    "remove-warning": [FR.lose, "Réessayer", "Retirer quand même", "Annuler"],
    "remove-refused": [
      "1 modification n’est pas dans votre compte. Si vous continuez, elle sera perdue.",
      "Voir",
      "Retirer quand même",
      "Annuler",
    ],
    "refused-items": [
      "Dentiste",
      "Trop long pour être synchronisé. Raccourcissez-le pour le retrouver ailleurs.",
    ],
    "put-back-warning": [FR.lose, "Réessayer", "Annuler"],
    "delete-account": [
      "Supprimer votre compte ?",
      "Votre compte et tout ce qu’il contient seront effacés de nos serveurs. Les copies de sauvegarde disparaissent en 30 jours au plus. Vos données restent sur ce téléphone, et vos autres téléphones et tablettes gardent les leurs. Les navigateurs retirent leur copie quand votre calendrier y est ouvert, avec une connexion à Internet.",
      "Supprimer mon compte",
      "Annuler",
    ],
    "apple-step": [
      "Confirmez avec Apple pour que TimeCalendar soit aussi retiré de votre identifiant Apple.",
      "Continuer avec Apple",
      "Supprimer sans cette étape",
    ],
    "delete-problems": [
      "La suppression n’a pas abouti. Votre compte existe toujours. Réessayez.",
    ],
    deleted: ["Compte supprimé. Vos données restent sur ce téléphone."],
    "deleted-apple-steps": [
      "Compte supprimé. Vos données restent sur ce téléphone.",
      "Pour retirer TimeCalendar de votre identifiant Apple, sur un iPhone ou un iPad, ouvrez Réglages, votre nom, puis Se connecter avec Apple.",
    ],
    rows: [
      "Ce compte a été supprimé. Vos données restent sur cet appareil.",
      "Déconnecter mes autres appareils",
    ],
  },
  en: {
    "sign-out": EN.signOut,
    "sign-out-tablet": [
      "Keep the data on this tablet",
      "Remove the data from this tablet",
    ],
    "put-back": [
      ...EN.signOut.with(
        5,
        "Your account does not change. The data from before 12 March will be erased.",
      ),
      "Put back the data from before 12 March",
    ],
    "copy-row": [
      "Put back the data from before 12 March",
      "Set aside on this phone for 30 days, then erased.",
    ],
    "keep-warning": [
      "3 changes are not in your account yet. They stay on this phone and will be sent if you sign in again.",
    ],
    "remove-warning": [EN.lose, "Try again", "Remove anyway", "Cancel"],
    "remove-refused": [
      "1 change is not in your account. If you continue, it will be lost.",
      "View",
      "Remove anyway",
      "Cancel",
    ],
    "refused-items": [
      "Dentiste",
      "Too long to sync. Shorten it to find it elsewhere.",
    ],
    "put-back-warning": [EN.lose, "Try again", "Cancel"],
    "delete-account": [
      "Delete your account?",
      "Your account and everything in it will be erased from our servers. Backup copies disappear within 30 days at most. Your data stays on this phone, and your other phones and tablets keep theirs. Browsers remove their copy when your calendar is opened there, with an internet connection.",
      "Delete my account",
      "Cancel",
    ],
    "apple-step": [
      "Confirm with Apple so that TimeCalendar is also removed from your Apple Account.",
      "Continue with Apple",
      "Delete without this step",
    ],
    "delete-problems": [
      "Deletion did not go through. Your account still exists. Try again.",
    ],
    deleted: ["Account deleted. Your data stays on this phone."],
    "deleted-apple-steps": [
      "Account deleted. Your data stays on this phone.",
      "To remove TimeCalendar from your Apple Account, on an iPhone or iPad, open Settings, your name, then Sign in with Apple.",
    ],
    rows: [
      "This account was deleted. Your data stays on this device.",
      "Sign out my other devices",
    ],
  },
} as const
