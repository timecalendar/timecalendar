// The texts of docs/projects/cloud-sync/screens.md, word for word, by story and by
// scene of the story. What screens.md does not write is in the catalogs only.

export const SCREEN_TEXTS = {
  fr: {
    stopped: {
      sessionEnded: [
        "Synchronisation en pause depuis le 12 mars",
        "Vos modifications restent sur ce téléphone. Reconnectez-vous pour les envoyer.",
        "Se reconnecter",
      ],
      updateRequired: [
        "Mettez TimeCalendar à jour",
        "La synchronisation reprendra ensuite. Vos modifications restent sur ce téléphone.",
      ],
      notStarted: [
        "Synchronisation en pause depuis le 12 mars",
        "Votre compte n’a plus les données de ce téléphone. Elles sont toujours ici. Reprenez la synchronisation pour les y remettre.",
        "Reprendre la synchronisation",
      ],
      offline: [
        "Hors ligne",
        "Vos modifications partiront dès que vous serez en ligne.",
      ],
      paused: [
        "La synchronisation n’a pas abouti",
        "Vos modifications restent sur ce téléphone. Nouvel essai automatique.",
      ],
      itemsRefused: [
        "1 élément est trop long pour être synchronisé",
        "Le reste se synchronise normalement.",
        "Voir",
      ],
    },
    session: {
      google: [
        "lea.m@example.fr",
        "Google, déconnecté",
        "Synchronisation en pause depuis le 12 mars",
        "Se reconnecter",
        "Se déconnecter de ce téléphone",
      ],
    },
    "refused-items": [
      "Dentiste",
      "Trop long pour être synchronisé. Raccourcissez-le pour le retrouver ailleurs.",
    ],
    item: [
      "Trop long pour être synchronisé. Raccourcissez-le pour le retrouver ailleurs.",
    ],
    offers: [
      "« Dentiste » a été supprimé, mais vous l’aviez modifié sur un autre appareil.",
      "« Rendre le TP avant midi » a été supprimé sur un autre appareil.",
      "Restaurer",
    ],
    home: {
      sessionEnded: ["8:12", "Synchronisation en pause"],
      updateRequired: ["8:12", "Synchronisation en pause"],
      accountDeleted: [
        "Ce compte a été supprimé. Vos données restent sur cet appareil.",
      ],
      deletedHere: [
        "« Dentiste » a été supprimé, mais vous l’aviez modifié sur un autre appareil.",
        "Restaurer",
      ],
      deletedElsewhere: [
        "« Rendre le TP avant midi » a été supprimé sur un autre appareil.",
        "Restaurer",
      ],
    },
  },
  en: {
    stopped: {
      sessionEnded: [
        "Sync paused since 12 March",
        "Your changes stay on this phone. Sign in again to send them.",
        "Sign in again",
      ],
      updateRequired: [
        "Update TimeCalendar",
        "Sync resumes after the update. Your changes stay on this phone.",
      ],
      notStarted: [
        "Sync paused since 12 March",
        "Your account no longer has the data from this phone. It is still here. Resume syncing to put it back.",
        "Resume syncing",
      ],
      offline: [
        "Offline",
        "Your changes will be sent when you are back online.",
      ],
      paused: [
        "Sync did not go through",
        "Your changes stay on this phone. It will try again on its own.",
      ],
      itemsRefused: [
        "1 item is too long to sync",
        "The rest syncs as usual.",
        "View",
      ],
    },
    session: {
      google: [
        "lea.m@example.fr",
        "Google, signed out",
        "Sync paused since 12 March",
        "Sign in again",
        "Sign out on this phone",
      ],
    },
    "refused-items": [
      "Dentiste",
      "Too long to sync. Shorten it to find it elsewhere.",
    ],
    item: ["Too long to sync. Shorten it to find it elsewhere."],
    offers: [
      "“Dentiste” was deleted, but you had changed it on another device.",
      "“Rendre le TP avant midi” was deleted on another device.",
      "Restore",
    ],
    home: {
      sessionEnded: ["8:12", "Sync paused"],
      updateRequired: ["8:12", "Sync paused"],
      accountDeleted: [
        "This account was deleted. Your data stays on this device.",
      ],
      deletedHere: [
        "“Dentiste” was deleted, but you had changed it on another device.",
        "Restore",
      ],
      deletedElsewhere: [
        "“Rendre le TP avant midi” was deleted on another device.",
        "Restore",
      ],
    },
  },
} as const
