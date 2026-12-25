import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { synapsesReader } from "./synapses"

const read = (title: string, description = "", location = "") =>
  synapsesReader(
    fetcherCalendarEventFactory.build({
      title,
      description,
      location,
      start: new Date("2026-10-05T08:00:00Z"),
      end: new Date("2026-10-05T10:00:00Z"),
    }),
  )

/** An event with the lines that every event has. */
const readClass = (lines: {
  code?: string
  kind: string
  session?: string
  course: string
  group?: string
  staff?: string
  location?: string
}) =>
  read(
    `${lines.code ?? "UE12"} (${lines.kind})`,
    [
      `${lines.code ?? "UE12"} `,
      `${lines.kind} `,
      ...(lines.session === undefined ? [] : [lines.session]),
      `${lines.course} `,
      `Groupe : ${lines.group ?? "Tous les étudiants"}`,
      ...(lines.staff === undefined ? [] : [`Intervenants : ${lines.staff} `]),
    ].join("\n"),
    lines.location,
  )

describe("synapsesReader", () => {
  it("reads the course, the kind, the teachers and the rooms", () => {
    expect(
      read(
        "UE12 (TD)",
        [
          "UE12 ",
          "TD ",
          "TD 3 Diffusion",
          "Physique ",
          "Groupe : groupe 05",
          "Intervenants : DUPONT Marie, MARTIN Paul ",
          "Salles : B2.51 (30pl)",
        ].join("\n"),
        "B2.51 (30pl)",
      ),
    ).toEqual({
      title: "Physique",
      location: "B2.51",
      teachers: ["DUPONT Marie", "MARTIN Paul"],
      type: EventType.TD,
      labels: [],
      groups: ["groupe 05"],
      notes: ["TD 3 Diffusion"],
    })
  })

  it("removes the code and the period of the course", () => {
    expect(
      readClass({
        code: "DATA71",
        kind: "Cours magistral",
        course: "Bases de données - DATA71 - S1P1 - A2",
        location: "1A207 (hybride)",
      }),
    ).toEqual({
      title: "Bases de données",
      location: "1A207",
      teachers: [],
      type: EventType.CM,
      labels: [],
      groups: [],
      notes: [],
    })
  })

  it("does not guess a type from a kind that says none", () => {
    for (const kind of ["Cours", "Langues", "Conférence", "Autre"])
      expect(readClass({ kind, course: "Physique" })).toMatchObject({
        type: EventType.CLASS,
      })
  })

  it("keeps a kind that has no tag in the notes", () => {
    expect(
      readClass({
        kind: "Sortie terrain",
        session: "Ferme de la vallée",
        course: "Productions agricoles",
      }),
    ).toMatchObject({ notes: ["Ferme de la vallée", "Sortie terrain"] })
  })

  it("marks an evaluation as an exam", () => {
    expect(
      readClass({
        kind: "Evaluation",
        session: "Examen Physique, sans document",
        course: "Physique",
      }),
    ).toMatchObject({
      type: EventType.EXAM,
      notes: ["Examen Physique, sans document"],
    })
  })

  it("does not take a presentation for an exam", () => {
    expect(
      readClass({
        kind: "Evaluation",
        session: "Soutenances de projet",
        course: "Informatique",
      }),
    ).toMatchObject({
      type: EventType.CLASS,
      labels: ["Soutenance"],
      notes: ["Soutenances de projet", "Evaluation"],
    })
  })

  it("reads a slot of resits that names no course", () => {
    expect(
      readClass({
        kind: "Evaluation",
        session: "Rattrapages",
        course: "Travail personnel",
      }),
    ).toMatchObject({
      title: "Rattrapages",
      type: EventType.EXAM,
      labels: ["Rattrapage"],
      notes: [],
    })
  })

  it("keeps a class on evaluation as a class", () => {
    expect(
      readClass({
        kind: "TD",
        session: "Préparation examen",
        course: "Evaluation environnementale",
      }),
    ).toMatchObject({
      title: "Evaluation environnementale",
      type: EventType.TD,
    })
  })

  it("shows no job, place or employer as a teacher", () => {
    expect(
      readClass({
        kind: "CM",
        course: "Hydrologie",
        staff:
          "Institut national de géographie, Enseignant à définir, Paul MARTIN FAO, ODG Brie de Provins et de Nangis",
      }),
    ).toMatchObject({
      teachers: ["Paul MARTIN"],
      notes: [
        "Institut national de géographie",
        "ODG Brie de Provins",
        "de Nangis",
      ],
    })
  })

  it("splits two people and keeps a title before a lone surname", () => {
    expect(
      readClass({
        kind: "CM",
        course: "Hydrologie",
        staff:
          "Marie Dupont    Paul Martin, Anne DURAND Luc PETIT, M. MOREAU, ROSA DA  SILVA Ana",
      }),
    ).toMatchObject({
      teachers: [
        "Marie Dupont",
        "Paul Martin",
        "Anne DURAND",
        "Luc PETIT",
        "M. MOREAU",
        "ROSA DA SILVA Ana",
      ],
    })
  })

  it("cancels a class that says it", () => {
    expect(
      readClass({
        kind: "CM",
        session: "Cours annulé",
        course: "Hydrologie",
      }),
    ).toMatchObject({ canceled: true, title: "Hydrologie" })
  })

  it("takes the group out of the name of a language", () => {
    expect(
      readClass({
        kind: "Langues",
        session: "ESPAGNOL",
        course: "1A-ESP deb 08-1",
      }),
    ).toMatchObject({ title: "ESPAGNOL", groups: ["1A-ESP deb 08-1"] })
    expect(
      readClass({ kind: "Langues", course: "AnglaisS2-2A-ANG 02-B" }),
    ).toMatchObject({ title: "Anglais S2", groups: ["2A-ANG 02-B"] })
    expect(
      readClass({
        kind: "Cours de Langues",
        session: "ZH0-A1-G1-S1",
        course: "ZH0-A1-G1-S1",
      }),
    ).toMatchObject({ title: "Chinois", groups: ["ZH0-A1-G1"], notes: [] })
  })

  it("does not show one group twice", () => {
    expect(
      readClass({
        kind: "TD",
        session: "TD 4 PPP",
        course: "GR11.1",
        group: "GR 11-1",
      }),
    ).toMatchObject({ title: "TD 4 PPP", groups: ["GR 11-1"] })
  })

  it("names a course written as a code with its session", () => {
    expect(
      readClass({
        code: "2AD3-BSTIE",
        kind: "TD",
        session: "TD Biodiversité",
        course: "D3 BSTIE Palaiseau",
      }),
    ).toMatchObject({ title: "BSTIE - Biodiversité" })
    expect(
      readClass({
        code: "2ASIMM-STATS",
        kind: "TD",
        session: "TD3",
        course: "2ASIMM-STATS-Palaiseau",
      }),
    ).toMatchObject({ title: "STATS", notes: ["TD3"] })
  })

  it("names an event of the calendar of the year with its session", () => {
    const course = "Emploi Du Temps pour année suivante"
    expect(
      readClass({ kind: "Autre", session: "Jour férié", course }),
    ).toMatchObject({ title: "Jour férié", notes: [] })
    expect(readClass({ kind: "CM", session: "UC 2", course })).toMatchObject({
      title: "UC 2 - Emploi Du Temps pour année suivante",
    })
  })

  it("keeps of a session what the course does not say", () => {
    const code = "ECE_3TC32_TP"
    const course = "Compilation"
    const notesOf = (session: string) =>
      readClass({ code, kind: "Contrôle de connaissance", session, course })
        .notes
    expect(notesOf("3TC32 (Compilation - Examen")).toEqual([])
    expect(notesOf("3TC32 (Compilation) - Examen, tiers temps")).toEqual([
      "Examen, tiers temps",
    ])
    expect(notesOf("3TC32 (Cours d'histoire - S2P3)")).toEqual([
      "Cours d'histoire",
    ])
  })

  it("shows a room once, and no exam as a room", () => {
    expect(
      readClass({
        kind: "TP",
        course: "Physique",
        location:
          "1D19 Cours hybride, TP Palaiseau 1D19 Cours hybride, Contrôle",
      }),
    ).toMatchObject({ location: "1D19" })
  })

  it("reads the news of the school", () => {
    expect(
      read(
        "Conférence Acme",
        [
          "événement Relations Entreprises ",
          "Conférence Acme ",
          "https://acme.example/inscription ",
          "Catégories concernées : Etudiant ",
          "Salles : 0C01",
        ].join("\n"),
        "0C01",
      ),
    ).toEqual({
      title: "Conférence Acme",
      location: "0C01",
      notes: [
        "https://acme.example/inscription",
        "événement Relations Entreprises",
      ],
    })
  })

  it("removes the words of the planners", () => {
    expect(
      readClass({
        kind: "Contrôle de connaissance",
        session: "Inter Sem / Réseaux",
        course: "Réseaux",
        group: "GR1 1 cc",
        staff: "DUPONT Dupont Marie",
      }),
    ).toMatchObject({
      title: "Réseaux",
      groups: ["GR1"],
      teachers: ["DUPONT Marie"],
      type: EventType.EXAM,
      notes: [],
    })
    expect(
      readClass({ kind: "Sport", course: "Badminton_0SP10_S2_Lundi" }).title,
    ).toBe("Badminton")
  })

  it("does not name the student of a defence", () => {
    expect(
      read(
        "Soutenance de stage de Marie DUPONT",
        "Membre(s) du Jury : MARTIN Paul",
      ),
    ).toEqual({ title: "Soutenance de stage", labels: ["Soutenance"] })
  })

  it("leaves an event of another shape as it is", () => {
    expect(read("Forum des métiers", "Dans le hall")).toEqual({})
  })
})
