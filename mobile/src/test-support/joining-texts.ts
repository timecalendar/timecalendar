// The texts of docs/projects/cloud-sync/screens.md, word for word, by story.

type Words = {
  title: (device: string) => string
  otherAccount: string
  otherValues: string
  phone: [name: string, inSentence: string]
  tablet: [name: string, inSentence: string]
  onDevice: string[]
  account: string
  inAccount: string[]
  empty: string
  adding: (device: string) => string
  add: string
  doNotAdd: string
  other: string
  goOn: string
  setAside: string
  compare: string
  erases: (device: string) => string
  shared: string
  hidden: string
  subject: string
  item: string
  items: string
  cancel: [string, string]
  nothing: string[]
  waiting: string
  end: string[]
}

const FR: Words = {
  title: (device) => `Ajouter les données de ${device} ?`,
  otherAccount: "Ces données viennent d'un autre compte",
  otherValues: "Votre compte a d'autres valeurs",
  phone: ["Ce téléphone", "ce téléphone"],
  tablet: ["Cette tablette", "cette tablette"],
  onDevice: ["L3 Info", "4 événements personnels, 7 tâches"],
  account: "Votre compte",
  inAccount: ["L3 Info, Anglais B2", "14 événements personnels, 22 tâches"],
  empty: "Vide pour l'instant",
  adding: (device) => `Tout reste aussi sur ${device}.`,
  add: "Ajouter à mon compte",
  doNotAdd: "Ne pas ajouter",
  other: "Utiliser un autre compte",
  goOn: "Continuer",
  setAside: "Mettre de côté",
  compare: "Comparer",
  erases: (device) => `Les valeurs différentes de ${device} sont effacées.`,
  shared:
    "Vous partagez cet appareil ? Vérifiez que ces calendriers sont les vôtres.",
  hidden: "Adresse masquée",
  subject:
    "1 matière a un nom, une couleur ou une note différents ici. Votre compte garde les siens.",
  item: "1 élément est différent ici. Votre compte garde ses valeurs.",
  items: "2 éléments sont différents ici. Votre compte garde ses valeurs.",
  cancel: ["Annuler", "Rien ne change ici et vous serez déconnecté."],
  nothing: [
    "Ce compte est vide",
    "lea.m@example.fr",
    "Vous avez peut-être utilisé une autre méthode de connexion ou une autre adresse. Votre autre appareil l'indique dans Compte et synchronisation.",
    "Utiliser ce compte",
    "Essayer une autre connexion",
  ],
  waiting: "Vos données arrivent",
  end: [
    "Tout est prêt",
    "L3 Info, Anglais B2\n14 événements personnels, 22 tâches",
    "Comparer",
    "2 matières avaient un nom, une couleur ou une note différents. Ceux de votre compte ont été gardés.",
    "Terminé",
    "Régler les notifications",
    "Les notifications et les rappels se règlent sur chaque appareil.",
  ],
}

const EN: Words = {
  title: (device) => `Add ${device}'s data?`,
  otherAccount: "This data comes from another account",
  otherValues: "Your account has other values",
  phone: ["This phone", "this phone"],
  tablet: ["This tablet", "this tablet"],
  onDevice: ["L3 Info", "4 personal events, 7 tasks"],
  account: "Your account",
  inAccount: ["L3 Info, Anglais B2", "14 personal events, 22 tasks"],
  empty: "Empty for now",
  adding: (device) => `Everything stays on ${device} too.`,
  add: "Add to my account",
  doNotAdd: "Do not add",
  other: "Use a different account",
  goOn: "Continue",
  setAside: "Set aside",
  compare: "Compare",
  erases: (device) => `The different values on ${device} are erased.`,
  shared: "Do you share this device? Check that these calendars are yours.",
  hidden: "Hidden address",
  subject:
    "1 subject has a different name, colour or note here. Your account keeps its own.",
  item: "1 item is different here. Your account keeps its values.",
  items: "2 items are different here. Your account keeps its values.",
  cancel: ["Cancel", "Nothing changes here and you will be signed out."],
  nothing: [
    "This account is empty",
    "lea.m@example.fr",
    "You may have used another sign-in method or address. Your other device shows it under Account and sync.",
    "Use this account",
    "Try another sign-in",
  ],
  waiting: "Your data is on its way",
  end: [
    "You're all set",
    "L3 Info, Anglais B2\n14 personal events, 22 tasks",
    "Compare",
    "2 subjects had a different name, colour or note. The ones in your account were kept.",
    "Done",
    "Set up notifications",
    "Notifications and reminders are set on each device.",
  ],
}

const ADDRESS = "lea.m@example.fr"

function getStories(words: Words) {
  const { add, doNotAdd, goOn, setAside } = words
  const sides = (device: "phone" | "tablet" = "phone") => [
    words[device][0],
    ...words.onDevice,
    words.account,
    ...words.inAccount,
  ]
  const emptySides = [...sides().slice(0, 4), words.empty]
  const title = words.title(words.phone[1])
  const differs = (text: string, device: string, labels: string[]) => [
    words.compare,
    text,
    ...(device === words.tablet[1] ? [words.shared] : []),
    labels[0]!,
    words.erases(device),
    labels[1]!,
  ]
  const [phone, tablet] = [words.phone[1], words.tablet[1]]
  const usual = [...sides(), words.adding(phone), add, doNotAdd]
  return {
    question: [title, ADDRESS, ...usual],
    "hidden-address": [title, words.hidden, ...usual],
    "question-tablet": [
      words.title(tablet),
      ADDRESS,
      ...sides("tablet"),
      ...[words.adding(tablet), words.shared, add, doNotAdd],
    ],
    "empty-account": [
      title,
      ADDRESS,
      words.other,
      ...emptySides,
      ...[words.adding(phone), add, doNotAdd],
    ],
    "nothing-anywhere": words.nothing,
    "other-account": [words.otherAccount, ADDRESS, ...usual],
    // What is erased is said before the student confirms.
    "replaces-copy": [title, ADDRESS, ...usual],
    "not-kept": [
      title,
      ADDRESS,
      ...sides(),
      ...differs(words.subject, phone, [add, doNotAdd]),
    ],
    "other-values": [
      words.otherValues,
      ADDRESS,
      ...sides(),
      ...differs(words.subject, phone, [goOn, setAside]),
    ],
    "other-values-tablet": [
      words.otherValues,
      ADDRESS,
      ...sides("tablet"),
      ...differs(words.items, tablet, [goOn, setAside]),
    ],
    "not-kept-other-account": [
      words.otherAccount,
      ADDRESS,
      ...sides(),
      ...differs(words.item, phone, [goOn, setAside]),
    ],
    "question-signed-in": [
      title,
      ADDRESS,
      words.other,
      ...emptySides,
      ...[words.adding(phone), add, doNotAdd, ...words.cancel],
    ],
    waiting: [words.waiting],
    end: words.end,
  }
}

export const SCREEN_TEXTS = { fr: getStories(FR), en: getStories(EN) }
