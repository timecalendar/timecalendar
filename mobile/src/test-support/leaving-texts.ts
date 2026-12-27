// The texts of docs/projects/cloud-sync/screens.md, word for word, by story. A story
// may show more than its texts: what screens.md does not write is in the catalogs.

const FR = {
  signOut: [
    "Se déconnecter ?",
    "Votre compte et vos autres appareils ne changent pas.",
    "Garder les données sur ce téléphone",
    "Retirer les données de ce téléphone",
  ],
  lose: "3 modifications ne sont pas dans votre compte. Si vous continuez, elles seront perdues.",
}
const EN = {
  signOut: [
    "Sign out?",
    "Your account and your other devices do not change.",
    "Keep the data on this phone",
    "Remove the data from this phone",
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
      ...FR.signOut,
      "Les données d’avant le 12 mars seront effacées.",
      "Remettre les données d’avant le 12 mars",
    ],
    "copy-row": [
      "Remettre les données d’avant le 12 mars",
      "Mises de côté sur ce téléphone pendant 30 jours, puis effacées.",
    ],
    "keep-warning": [
      "3 modifications ne sont pas encore dans votre compte. Elles restent sur ce téléphone et partiront si vous vous reconnectez.",
    ],
    "remove-warning": [FR.lose, "Réessayer", "Retirer quand même"],
    "remove-refused": [
      "1 modification n’est pas dans votre compte. Si vous continuez, elle sera perdue.",
      "Voir",
      "Retirer quand même",
    ],
    "refused-items": [
      "Dentiste",
      "Trop long pour être synchronisé. Raccourcissez-le pour le retrouver ailleurs.",
    ],
    "put-back-warning": [FR.lose, "Réessayer", "Remettre quand même"],
    "delete-account": [
      "Supprimer votre compte ?",
      "Effacé de nos serveurs",
      "Votre compte et tout ce qu’il contient. Les copies de sauvegarde disparaissent en 30 jours au plus.",
      "Retiré de vos navigateurs",
      "Dès que votre calendrier y sera ouvert, avec une connexion à Internet.",
      "Reste sur vos téléphones et tablettes",
      "Ce téléphone et les autres gardent leurs données.",
      "Supprimer mon compte",
    ],
    "apple-step": [
      "Confirmez avec Apple pour que TimeCalendar soit aussi retiré de votre identifiant Apple.",
      "Continuer avec Apple",
      "Supprimer sans cette étape",
    ],
    "delete-problems": [
      "La suppression n’a pas abouti. Votre compte existe toujours. Réessayez.",
    ],
    deleted: ["Compte supprimé", "Vos données restent sur ce téléphone."],
    "deleted-apple-steps": [
      "Compte supprimé",
      "Vos données restent sur ce téléphone.",
      "Pour retirer TimeCalendar de votre identifiant Apple, sur un iPhone ou un iPad, ouvrez Réglages, votre nom, puis Se connecter avec Apple.",
    ],
    rows: [
      "Ce compte a été supprimé. Vos données restent sur cet appareil.",
      "Se déconnecter de ce téléphone",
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
      ...EN.signOut,
      "The data from before 12 March will be erased.",
      "Put back the data from before 12 March",
    ],
    "copy-row": [
      "Put back the data from before 12 March",
      "Set aside on this phone for 30 days, then erased.",
    ],
    "keep-warning": [
      "3 changes are not in your account yet. They stay on this phone and will be sent if you sign in again.",
    ],
    "remove-warning": [EN.lose, "Try again", "Remove anyway"],
    "remove-refused": [
      "1 change is not in your account. If you continue, it will be lost.",
      "View",
      "Remove anyway",
    ],
    "refused-items": [
      "Dentiste",
      "Too long to sync. Shorten it to find it elsewhere.",
    ],
    "put-back-warning": [EN.lose, "Try again", "Put back anyway"],
    "delete-account": [
      "Delete your account?",
      "Erased from our servers",
      "Your account and everything in it. Backup copies disappear within 30 days at most.",
      "Removed from your browsers",
      "The next time your calendar is opened there, with an internet connection.",
      "Stays on your phones and tablets",
      "This phone and the others keep their data.",
      "Delete my account",
    ],
    "apple-step": [
      "Confirm with Apple so that TimeCalendar is also removed from your Apple Account.",
      "Continue with Apple",
      "Delete without this step",
    ],
    "delete-problems": [
      "Deletion did not go through. Your account still exists. Try again.",
    ],
    deleted: ["Account deleted", "Your data stays on this phone."],
    "deleted-apple-steps": [
      "Account deleted",
      "Your data stays on this phone.",
      "To remove TimeCalendar from your Apple Account, on an iPhone or iPad, open Settings, your name, then Sign in with Apple.",
    ],
    rows: [
      "This account was deleted. Your data stays on this device.",
      "Sign out on this phone",
      "Sign out on my other devices",
    ],
  },
} as const
