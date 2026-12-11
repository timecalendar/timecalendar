import {
  foldExamText,
  hasExamKeyword,
  isExamCalendarEvent,
  isExamEvent,
} from "./exam-detection"

// The one regression matrix for every surface that badges, filters, counts down
// or reminds about exams (Search, Tasks hub, class reminders, widgets).

// "Contrôle" spelled with a combining circumflex (o + U+0302), as some feeds
// and pasted titles store it: it must behave exactly like the composed form.
const DECOMPOSED_CONTROLE = `Contro${String.fromCodePoint(0x0302)}le`
const DECOMPOSED_EVALUATION = `E${String.fromCodePoint(0x0301)}valuation`
const DECOMPOSED_PREPARATION = `Pre${String.fromCodePoint(0x0301)}paration`

describe("hasExamKeyword", () => {
  it.each([
    // Strong words, plural, numbered, any case.
    "Examen final d'analyse",
    "EXAMENS de rattrapage",
    "Final exam",
    "EXAMS week",
    "Exam: Networks",
    "Exam1",
    "Partiel de droit",
    "PARTIELS – Semestre 1",
    "Galop d'essai",
    "Galops d'essai – Droit constitutionnel",
    "Galop 3",
    "Soutenance de stage",
    "Soutenances de mémoire",
    "Jury PFE",
    "Jury de stage",
    "Jurys de fin d'année",
    "Passage devant jury",
    "Khôlle de physique",
    "Kholles Maths",
    "Midterm",
    "Examen oral",
    // DS leading the title, or numbered anywhere; CC numbered.
    "DS",
    "DS Mathématiques",
    "DS 2 de physique",
    "ds2 Maths",
    "Physique – DS3",
    "CC2 - Anglais",
    // Contrôle with a qualifier, a number, or alone.
    "Contrôle continu",
    "Contrôle terminal de Réseaux",
    "Contrôle final",
    "Contrôle écrit d'économie",
    "Contrôle oral d'espagnol",
    "Contrôle sur table",
    "Contrôle des connaissances",
    "Contrôle",
    "CONTROLES",
    "Contrôle 2",
    "Contrôle2",
    "Contrôle n°3",
    // Évaluation with a qualifier, a number, or alone.
    "Évaluation finale",
    "Évaluation terminale d'économie",
    "Évaluation continue",
    "Évaluation écrite d'anglais",
    "Anglais - évaluation orale",
    "Évaluation sur table",
    "Évaluation des connaissances",
    "Évaluation 2",
    "Évaluation",
    // Épreuve with a qualifier, a number, or alone.
    "Épreuve écrite de droit",
    "Épreuves écrites",
    "Épreuve orale",
    "Épreuve finale",
    "Épreuve terminale d'économie",
    "Épreuve pratique de chimie",
    "Épreuve commune",
    "Épreuve blanche",
    "Épreuve sur table",
    "Épreuve 2",
    "Épreuve n°1",
    // Full-form devoir surveillé / commun / sur table, and concours blanc.
    "Devoir surveillé de mathématiques",
    "Devoirs surveillés",
    "Devoir sur table",
    "Devoir commun de physique",
    "Concours blanc d'anatomie",
    // An exam named after a preparation class of another subject.
    "Préparation physique – Examen de maths",
    // An exam word next to an excluded course name still counts.
    "Partiel - Contrôle de gestion",
    // Decomposed accents.
    `${DECOMPOSED_CONTROLE} continu`,
    `${DECOMPOSED_EVALUATION} finale`,
  ])("flags %j", (title) => {
    expect(hasExamKeyword(title)).toBe(true)
  })

  it.each([
    // Ordinary classes.
    "Cours magistral",
    "TD Bases de Données",
    "TP Chimie",
    "CM Algorithmique",
    // Course names built on "contrôle".
    "Contrôle de gestion",
    "TD Contrôle de gestion",
    "Contrôle qualité",
    "Contrôle interne",
    "Contrôle fiscal",
    "Contrôle commande",
    "Contrôle moteur",
    "CONTRÔLE de physique",
    `${DECOMPOSED_CONTROLE} de gestion`,
    // Course names built on "évaluation".
    "Évaluation financière",
    "Évaluation des enseignements",
    "Évaluation de projets",
    "Évaluation des politiques publiques",
    `${DECOMPOSED_EVALUATION} financière`,
    // "Épreuve" without an assessment qualifier.
    "Épreuve de sport",
    // Homework, non-exam contests, and project deliverables.
    "Devoir maison d'algèbre",
    "Concours d'éloquence",
    "Point livrable projet",
    "Revue des livrables",
    // Oral courses.
    "Anglais oral",
    "Expression orale",
    "Communication orale et écrite",
    // Part-time, not a midterm.
    "Temps partiel",
    "Travail à temps partiel",
    // DS that is not a devoir surveillé.
    "Master DS – Machine Learning",
    "DSI - Systèmes d'information",
    "RDS - Réseaux de capteurs",
    "EDS - Étude de systèmes",
    "TD Design system",
    // Words that merely contain an exam word.
    "Example project",
    "Examples of DSL",
    "Examinateur",
    "Examination of data",
    "Perjury law",
    "Sports injury",
    "Accès réseau",
    "Morale et politique",
    "Floral design",
    "Words and grammar",
    // The class about the exam, not the exam.
    "Préparation aux examens",
    "Préparation à l'examen",
    "Préparation au jury",
    `${DECOMPOSED_PREPARATION} aux examens`,
    "Correction du partiel",
    "Correction des partiels",
    "Correction du DS 2",
    "Correction du devoir surveillé",
    "Révisions examen",
    "Révision du contrôle final",
    "Révision de la soutenance",
    "",
  ])("does not flag %j", (title) => {
    expect(hasExamKeyword(title)).toBe(false)
  })

  it("treats missing text as no keyword", () => {
    expect(hasExamKeyword(undefined)).toBe(false)
    expect(hasExamKeyword(null)).toBe(false)
  })
})

describe("foldExamText", () => {
  it("folds composed and decomposed accents and ligatures alike", () => {
    expect(foldExamText("Contrôle ÉVALUATION")).toBe("controle evaluation")
    expect(foldExamText(DECOMPOSED_CONTROLE)).toBe("controle")
    expect(foldExamText("Œuvre")).toBe("oeuvre")
  })
})

describe("isExamEvent", () => {
  it("trusts the server exam type first, whatever the title says", () => {
    expect(
      isExamEvent({ type: " Exam ", title: "Contrôle de gestion", tags: [] }),
    ).toBe(true)
  })

  it("falls back to the title and tags for other or missing types", () => {
    expect(isExamEvent({ type: "cm", title: "Partiel", tags: [] })).toBe(true)
    expect(isExamEvent({ type: "cm", title: "Maths", tags: [] })).toBe(false)
    expect(
      isExamEvent({ type: undefined, title: "Réseaux", tags: ["Partiel"] }),
    ).toBe(true)
    expect(
      isExamEvent({ title: "Réseaux", tags: ["Groupe 1", "Contrôle qualité"] }),
    ).toBe(false)
  })
})

describe("isExamCalendarEvent", () => {
  const event = (
    source: "synced" | "personal",
    title: string | undefined,
    tags: string[] = [],
  ) => ({ identity: { source, uid: "shared-uid" }, title, tags })

  it("reads the server type of a synced uid", () => {
    expect(
      isExamCalendarEvent(event("synced", "BDD"), new Set(["shared-uid"])),
    ).toBe(true)
  })

  it("never lends a synced uid's type to a personal event", () => {
    expect(
      isExamCalendarEvent(event("personal", "BDD"), new Set(["shared-uid"])),
    ).toBe(false)
  })

  it("still detects keywords without a type", () => {
    expect(isExamCalendarEvent(event("personal", "DS1"), new Set())).toBe(true)
    expect(isExamCalendarEvent(event("synced", undefined), new Set())).toBe(
      false,
    )
  })

  it("still detects an exam a subject override renamed", () => {
    expect(
      isExamCalendarEvent(
        {
          identity: { source: "synced", uid: "u1" },
          title: "Algorithmique",
          originalTitle: "Partiel INF3042",
          tags: [],
        },
        new Set(),
      ),
    ).toBe(true)
    expect(
      isExamEvent({ title: "Algorithmique", originalTitle: "Cours", tags: [] }),
    ).toBe(false)
  })
})
