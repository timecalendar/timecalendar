import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { univcotedazurReader } from "./univcotedazur-reader"

const read = (title: string, description = "", location = "") =>
  univcotedazurReader(
    fetcherCalendarEventFactory.build({ title, description, location }),
  )

describe("univcotedazurReader", () => {
  it("reads a class with its programme, group, course and teacher", () => {
    expect(
      read(
        "TD - ECUE Droit des assurances G02",
        [
          "report du 11/11",
          "DMXFF1-400 - M1 Droit des affaires",
          "TD-ECUE Droit des assurances-MD-G02",
          "DMXDDRA1 - ECUE Droit des assurances",
          "GD - EUR LEX",
          "LE DUPONT Marie-Anne",
          "Enseignant(e) non communiqué(e)",
        ].join("\n"),
        "Salle A137 (H119) EIPT/VP/SON,Amphi 2",
      ),
    ).toEqual({
      title: "Droit des assurances",
      location: "Salle A137 (H119), Amphi 2",
      teachers: ["LE DUPONT Marie-Anne"],
      type: EventType.TD,
      labels: [],
      groups: ["TD G02", "M1 Droit des affaires"],
      canceled: undefined,
      notes: ["report du 11/11"],
    })
  })

  it("does not show a remark or a group as a teacher", () => {
    expect(
      read(
        "CM - ECUE Sociologie",
        "VISIO Dupont\nHYBRIDE Groupe\nSI3 FISE GP2 (Ang+SHES)\nAMPHI Est",
      ).teachers,
    ).toEqual([])
  })

  it.each([
    ["TD - SI3 FISE Bases de données G01/3", "Bases de données"],
    ["BAT4 FISA TD_ECUE Construction bois", "Construction bois"],
    ["M1_M2E PE_G2_LIE_TD_ECUE_Maths Pinspe", "Maths Pinspe"],
    ["R304_TP_Services d'annuaires Gr1B-TRAD", "Services d'annuaires"],
    ["TDG3 - Physique appliquée 1", "Physique appliquée 1"],
    ["Microéconomie 3 - TD-Gr.02", "Microéconomie 3"],
    ["DST - ECUE Finances publiques", "DST - Finances publiques"],
    ["Temps entreprise GE5 FISA 26-27", "Temps entreprise GE5 FISA 26-27"],
    ["Conférence SI3 et SI4 FISE", "Conférence SI3 et SI4 FISE"],
    ["GB3 Anglais S6 GR1", "Anglais S6"],
    ["TD - ECUE Droit des contrats 1 CM Gr A03", "Droit des contrats 1"],
    ["CM - ECUE Droit des contrats CM Gr A/B", "Droit des contrats"],
    ["TD - ECUE Design des usages MD", "Design des usages"],
    ["TD - GB3 Qualité de vie GP2-Anglais", "Qualité de vie"],
    ["TD Groupe TD A - ECUE Béton armé (1)", "Béton armé (1)"],
    ["GE5 FISA Mineure GE CM Hydraulique", "Hydraulique"],
    ["TP - E5/E5A/SE Capteurs SE_G2", "Capteurs"],
    [
      "TD Judo théorie L1 G03 L2 G01 L3 G01",
      "Judo théorie L1 G03 L2 G01 L3 G01",
    ],
    ["CM - ECUE Vie de l?eau", "Vie de l’eau"],
    ["TP Comptabilité TPB", "Comptabilité"],
    ["TD - SI4 FISE/FISA G1+G2 Compilation", "Compilation"],
    ["TP - E5/E5A/SE Capteurs - G1 (en autonomie)", "Capteurs"],
    ["TP de Chimie", "TP de Chimie"],
  ])("cleans the title %s", (title, expected) => {
    expect(read(title).title).toBe(expected)
  })

  it.each([
    ["TD - SI4 Compilation", ["BLANC Zoé", "ARNAUD Paul", "DUPONT Marie"], 1],
    [
      "TD - SI4 Compilation (2 enseignants)",
      ["BLANC Zoé", "ARNAUD Paul", "DUPONT Marie"],
      2,
    ],
    ["TD - SI4 Compilation", ["DUPONT Marie"], 1],
    ["Forum des métiers", ["BLANC Zoé", "ARNAUD Paul", "DUPONT Marie"], 0],
  ])(
    "keeps the students of a Polytech class out: %s",
    (title, people, teachers) => {
      const course = title.startsWith("TD")
        ? ["EIIN412 - Compilation", "GD - PolyTech"]
        : ["EIIN4-150 - Polytech - Ingénieur - Informatique"]
      expect(read(title, [...course, ...people].join("\n")).teachers).toEqual(
        teachers === 0 ? [] : people.slice(-teachers),
      )
    },
  )

  it("does not show a list of students as teachers", () => {
    const students = [
      "ARNAUD Paul",
      "BLANC Zoé",
      "COLIN Luc",
      "DURAND Lina",
      "FABRE Tom",
      "GARNIER Eva",
    ]
    const list = (title: string, people: string[]) =>
      read(title, ["DMXDDRA1 - ECUE Droit", ...people].join("\n")).teachers
    expect(list("TD - ECUE Droit", [...students, "BERNARD Marie"])).toEqual([
      "BERNARD Marie",
    ])
    expect(list("Tiers-temps Droit", students.slice(0, 2))).toEqual([])
    expect(list("Vacances de Noël", students.slice(0, 1))).toEqual([])
  })

  it("leaves out a room still to choose when there is a room", () => {
    expect(
      read("TD - SI4 Compilation", "", "Salle A233,01.Salle à attribuer Nord")
        .location,
    ).toBe("Salle A233")
  })

  it("takes the name of the course when the title only has its number", () => {
    const { title, notes, groups } = read(
      "TD - UE 20 M.DUPONT G2",
      "NKX2ER1 - UE 20 Outils du champ respiratoire\nDUPONT Marie",
    )
    expect({ title, notes, groups }).toEqual({
      title: "Outils du champ respiratoire",
      notes: ["UE 20"],
      groups: ["G2"],
    })
  })

  it("writes a short title in full, not a title of whole words", () => {
    const course = "TBX205 - RES - R205 - Signaux et systèmes transmissions"
    expect(read("R205_TP_Signaux syst. trans Gr1B", course).title).toBe(
      "R205 - Signaux et systèmes transmissions",
    )
    expect(read("TD - SI3 Anglais", "KLX4 - UE Anglais SI3 S6").title).toBe(
      "Anglais",
    )
  })

  it.each([
    ["EXAMEN - MA3 Analyse numérique", "", EventType.EXAM],
    ["CCI - UE INFO: Programmation C", "", EventType.EXAM],
    ["CM - ECUE Gestion", "EXAMEN", EventType.EXAM],
    ["M1 COM GLOBAL EXAM", "", undefined],
    ["CM - ECUE Examen psychologique", "", EventType.CM],
    ["CM - ECUE Contrôle de gestion", "", EventType.CM],
    ["Evaluation d'enseignements GB3", "", undefined],
    ["TD - ECUE Anglais 1", "TD annulé car examen écrit", EventType.TD],
    ["TP3 Heures projets", "", EventType.PROJECT],
    ["European economics", "TD-ECUE European economics-G02", EventType.TD],
    ["Entreprise", "CM-BUT2 GEII-MD-G01", undefined],
  ])("reads the type of %s (%s)", (title, description, type) => {
    expect(read(title, description).type).toBe(type)
  })

  it.each([
    ["Soutenances GB4", "", undefined, ["Soutenance"]],
    ["SAÉ 15_Éval-soutenances_Gr2", "", EventType.PROJECT, ["Soutenance"]],
    ["TD - ECUE Mémoire", "Soutenances", EventType.TD, ["Soutenance"]],
    ["Rattrapage UE 123", "", undefined, ["Rattrapage"]],
    ["Rattrapage DS R106", "", EventType.EXAM, ["Rattrapage"]],
    ["TD - GB3 Biologie - Examen oral", "", EventType.EXAM, ["Oral"]],
    ["CM - ECUE Langage oral", "EXAMEN", EventType.EXAM, []],
  ])(
    "reads the type and the labels of %s (%s)",
    (title, note, type, labels) => {
      expect(read(title, note)).toMatchObject({ type, labels })
    },
  )

  it("repairs broken accents, not links", () => {
    const { groups, notes } = read(
      "TD - ECUE Latin",
      [
        "Mettre en ?uvre un réseau",
        "https://example.org/l?uvre=Ã©",
        "KLX1-400 - DU 1 Histoire et archÃ©ologie",
      ].join("\n"),
    )
    expect(groups).toEqual(["DU 1 Histoire et archéologie"])
    expect(notes).toEqual([
      "Mettre en œuvre un réseau",
      "https://example.org/l?uvre=Ã©",
    ])
  })

  it("does not repeat the course in the groups and the notes", () => {
    const { groups, notes } = read(
      "TD - SI5/M2 Réseaux distribués",
      [
        "M2 INGE FI Réseaux distribués-MD-G07 (M2 INGE FI)",
        "KLX5 - ECUE Réseaux distribuées SI FISE S9",
      ].join("\n"),
    )
    expect(groups).toContain("M2 INGE FI G07 (M2 INGE FI)")
    expect(notes).toEqual([])
  })

  it("does not show words in capitals or a civility as a teacher", () => {
    expect(
      read("Réunion", "FULL Distanciel\nQCM Accessibilité\nMme DUPONT Marie")
        .teachers,
    ).toEqual(["DUPONT Marie"])
  })

  it("tells a canceled class from one that replaces it", () => {
    expect(read("TD - ECUE Anglais 1", "TD annulé").canceled).toBe(true)
    expect(
      read("TD - ECUE Anglais 1", "remplacement du TD annulé le 26/02")
        .canceled,
    ).toBeUndefined()
  })

  it("reads a remote class", () => {
    expect(
      read("CM - ECUE Latin", "", "Salle 24,01. Formation à distance"),
    ).toMatchObject({
      location: "Salle 24, À distance",
      labels: ["À distance"],
    })
  })
})
