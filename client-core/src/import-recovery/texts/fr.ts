import type { ImportRecoveryTexts } from "."

export const fr: ImportRecoveryTexts = {
  reasons: {
    page: {
      title: "Ce lien ouvre une page, pas votre calendrier",
      body: "",
    },
    login_page: {
      title: "Ce lien ouvre une page de connexion",
      body: "Connectez-vous d’abord sur le site de votre établissement, puis copiez le lien du calendrier depuis votre emploi du temps.",
    },
    login_code: {
      title: "Ce QR code ouvre votre compte",
      body: "Il sert à vous connecter, pas à partager votre emploi du temps. Ne le montrez à personne. Nous ne l’avons pas enregistré.",
    },
    empty: {
      title: "Le lien est vide",
      body: "Copiez le lien du calendrier sur le site de votre établissement, puis collez-le ici.",
    },
    not_a_link: {
      title: "Ce texte n’est pas un lien",
      body: "Le lien du calendrier commence par « https:// » ou « webcal:// ».",
    },
    two_links: {
      title: "Vous avez collé deux liens",
      body: "Gardez seulement celui de votre emploi du temps. Vous pourrez ajouter l’autre ensuite.",
    },
    ade_link_too_early: {
      title: "Le lien a été copié trop tôt",
      body: "ADE n’avait pas fini de l’écrire. Attendez que le lien entier s’affiche, puis copiez-le.",
    },
    cut_link: {
      title: "Il manque la fin du lien",
      body: "Copiez-le en entier avec le bouton de copie ou un appui long, sans le recopier à la main.",
    },
    nothing_selected: {
      title: "Aucun groupe n’est choisi dans ce lien",
      body: "Choisissez d’abord votre groupe dans ADE. Quand vos cours s’affichent, copiez un nouveau lien.",
    },
    file: {
      title: "Ce lien ouvre un document",
      body: "Un PDF ou une image ne suit pas les changements de salle ou d’horaire. Il nous faut le lien du calendrier.",
    },
    guide_example: {
      title: "Ce lien est l’exemple de notre guide",
      body: "Suivez les mêmes étapes sur le site de votre établissement pour obtenir le vôtre.",
    },
    not_a_calendar: {
      title: "Ce lien n’ouvre pas un calendrier",
      body: "Le site a répondu, mais sans emploi du temps. Le lien du calendrier se trouve à un autre endroit.",
    },
    unknown_site: {
      title: "Nous ne trouvons pas ce site",
      body: "Une lettre du lien est peut-être fausse, ou le site ne s’ouvre que depuis votre établissement. Copiez le lien à nouveau, avec le bouton de copie.",
    },
    link_refused: {
      title: "Votre établissement refuse ce lien",
      body: "Il a peut-être expiré. Créez-en un nouveau : l’ancien ne marchera plus.",
    },
    no_classes: {
      title: "Ce lien ne contient aucun cours",
      body: "Vérifiez que vos cours s’affichent sur le site de votre établissement, avec votre groupe et des dates qui couvrent l’année. Puis copiez un nouveau lien.",
    },
    empty_groups: {
      title: "Nous n’avons trouvé aucun cours pour ce choix",
      body: "Choisissez d’autres groupes, ou revenez quand votre établissement aura publié leur emploi du temps.",
    },
    school_not_answering: {
      title: "Le site de votre établissement ne répond pas",
      body: "Cela ne vient pas de vous. Votre lien reste ici : réessayez dans quelques minutes.",
    },
    school_closed: {
      title: "Le site de votre établissement est fermé pour le moment",
      body: "Cela arrive la nuit et pendant les vacances. Gardez votre lien et réessayez à la réouverture.",
    },
    school_only: {
      title: "Les liens de votre établissement sont vides",
      body: "Ils ne contiennent aucun cours. Seul votre établissement peut les réparer.",
    },
    unknown: {
      title: "Nous n’avons pas pu lire ce lien",
      body: "Vérifiez que c’est bien le lien du calendrier, puis copiez-le à nouveau.",
    },
  },
  again:
    "Ce lien a le même problème que le précédent. Suivez les étapes une par une.",
  sameLink: "C’est le lien qui vient d’échouer. Collez le nouveau.",
  comparison: {
    pasted: "Vous avez collé",
    needed: "Il nous faut",
    neededAny: "un lien « iCal » ou « .ics »",
  },
  guides: {
    ade_share: {
      screen: "Cases à cocher à gauche, partage en haut",
      steps: [
        "Affichez votre emploi du temps, puis ouvrez le partage en haut.",
        "Choisissez « Agenda », pas « Générer une URL ».",
        "Appuyez sur « Copier le lien ».",
      ],
      hint: "Pas d’icône de partage ? Votre établissement a peut-être coupé l’export.",
    },
    ade_export: {
      screen: "Dossiers à gauche, icônes en bas",
      steps: [
        "Affichez votre emploi du temps, puis ouvrez l’export en bas à gauche.",
        "Choisissez les dates de votre année, puis « Générer URL ».",
        "Attendez que le lien s’affiche, puis copiez-le.",
      ],
      hint: "Pas d’icône d’export ? Votre établissement l’a peut-être coupé.",
    },
    hyperplanning: {
      screen: "Hyperplanning",
      steps: [
        "Affichez votre emploi du temps, puis ouvrez le calendrier en haut à droite.",
        "Gardez « Toutes les semaines publiées » et copiez l’adresse.",
      ],
      hint: "Pas d’icône de calendrier ? Votre établissement a coupé l’export.",
    },
    celcat_mail: {
      screen: "Celcat, recherche à gauche",
      steps: [
        "Ouvrez la page « iCalendar » de votre établissement et indiquez votre adresse e-mail étudiante.",
        "Ouvrez le message reçu et copiez le lien qui se termine par « .ics ».",
      ],
      hint: "Vous ne trouvez pas cette page ? Cherchez « iCalendar » sur le site de votre établissement, ou demandez à votre scolarité.",
    },
    celcat_list: {
      screen: "Celcat, liste en haut à gauche",
      steps: [
        "Choisissez votre groupe dans la liste, puis « Toutes les semaines ».",
        "Copiez l’adresse du lien « ICS » : clic droit sur un ordinateur, appui long sur un téléphone.",
      ],
      hint: "Pas de lien « ICS » ? Votre établissement ne l’a peut-être pas activé.",
    },
    ypareo: {
      screen: "NetYPareo",
      steps: [
        "Descendez sous votre emploi du temps et copiez le lien affiché.",
      ],
      hint: "Pas de lien sous l’emploi du temps ? Votre établissement ne l’a pas activé.",
    },
    other: {
      screen: "Un autre site",
      steps: [
        "Près de votre emploi du temps, cherchez « iCal », « Exporter », « S’abonner » ou « Agenda ».",
        "Copiez le lien proposé. Il se termine souvent par « .ics ».",
      ],
      hint: "Rien de tout cela ? Demandez le lien iCal à votre scolarité.",
    },
  },
  pictures: {
    "ade-share":
      "ADE : l’icône de partage en haut, puis « Agenda » dans le menu",
    "ade-copy": "ADE : le lien et le bouton « Copier le lien »",
    "ade-export":
      "ADE : l’icône d’export, un calendrier avec une flèche, en bas à gauche",
    "ade-generate":
      "ADE : les dates, le bouton « Générer URL », puis le lien affiché dessous",
    hyperplanning:
      "Hyperplanning : l’icône de calendrier en haut à droite, puis l’adresse à copier",
    "celcat-mail":
      "Celcat : le champ « Email », puis le message reçu avec le lien",
    "celcat-list":
      "Celcat : le choix « Toutes les semaines », puis le lien « ICS » au-dessus",
    ypareo: "NetYPareo : le lien sous l’emploi du temps",
    other: "Un emploi du temps avec les boutons iCal, Exporter et S’abonner",
    "screen-ade-share":
      "Des cases à cocher à gauche et une icône de partage en haut",
    "screen-ade-export":
      "Des dossiers à gauche et une rangée d’icônes en bas à gauche",
    "screen-hyperplanning":
      "Une icône de calendrier au-dessus de l’emploi du temps",
    "screen-celcat": "Un bandeau bleu et une liste de choix à gauche",
    "screen-celcat-list":
      "Une liste de groupes en haut à gauche, au-dessus des cours",
    "screen-ypareo": "Un bandeau orange au-dessus de l’emploi du temps",
  },
  chooser: {
    title: "Quel écran ressemble au vôtre ?",
    change: "Mon écran est différent",
  },
  where: "Où trouver le bon lien",
  openPage: "Ouvrir mon emploi du temps",
  paste: {
    label: "Nouveau lien",
    button: "Coller le lien",
    submit: "Importer",
    empty: "Collez d’abord votre lien.",
    notALink:
      "Le texte copié n’est pas un lien. Copiez d’abord le lien du calendrier.",
    pending:
      "Nous ouvrons votre calendrier. Certains établissements mettent quelques secondes à répondre.",
  },
  otherGroups: "Changer de groupes",
  tryAgain: {
    button: "Réessayer",
    stillNot:
      "Toujours pas de réponse. Gardez votre lien et revenez plus tard, ou ajoutez vos prochains cours à la main.",
    groups:
      "Cela ne vient pas de vous. Réessayez plus tard, ou ajoutez vos prochains cours à la main.",
    otherLink: "Coller un autre lien",
  },
  noLink: {
    addByHand: "Ajouter mes cours à la main",
    addByHandBody: "Vos rappels et vos tâches marchent aussi avec.",
    copyMessage: "Copier un message pour mon établissement",
    copyMessageBody: "Il est prêt à envoyer à votre scolarité.",
    copied: "Message copié",
    message:
      "Bonjour,\n\nJe voudrais afficher mon emploi du temps dans mon application de calendrier. Le lien iCalendar proposé par notre site ne renvoie aucun cours.\n\nPourriez-vous activer l’export iCalendar pour les étudiants, ou m’indiquer le bon lien ?\n\nMerci d’avance.",
    otherLink: "Essayer un autre lien",
  },
}
