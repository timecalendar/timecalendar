import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { ypareoReader } from "./ypareo"

const read = (title: string, description = "", location = "", hours = 2) =>
  ypareoReader(
    fetcherCalendarEventFactory.build({
      title,
      description,
      location,
      start: new Date("2027-01-04T08:00:00Z"),
      end: new Date(Date.UTC(2027, 0, 4, 8 + hours)),
    }),
  )

describe("ypareoReader", () => {
  it("reads the course, the teachers and the glued groups", () => {
    expect(
      read(
        "RES511 Pilotage d'une unité - M. MARTIN - Mme DUPONT",
        "BUT 3 GMP 26-27BUT 3 QLIO 26-27",
        "Salle 10 (24), Salle 12",
      ),
    ).toEqual({
      title: "Pilotage d'une unité",
      location: "Salle 10, Salle 12",
      teachers: ["M. MARTIN", "Mme DUPONT"],
      type: EventType.CLASS,
      labels: [],
      groups: ["BUT 3 GMP", "BUT 3 QLIO"],
      notes: [],
    })
  })

  it("never shows a placeholder as a teacher", () => {
    expect(
      read("Projet - M. _AUTONOMIE - M. VACATAIRE5", "BUT 3 GMP 26-27"),
    ).toMatchObject({
      title: "Projet",
      teachers: [],
      type: EventType.PROJECT,
      labels: ["En autonomie"],
    })
  })

  it("keeps the names of apprentices out of the title and the groups", () => {
    expect(
      read(
        "Atelier - TPM OMOC 2028 LH ACME DUPONT",
        "TPM OMOC 2028 LH ACME DUPONT",
      ),
    ).toMatchObject({ title: "Atelier", groups: ["TPM OMOC 2028"], notes: [] })
  })

  it("finds the groups behind a comment", () => {
    expect(
      read(
        "Atelier - BAC TRPM LH 2027",
        ["Commentaires : Découverte", "BAC TRPM LH 2027"].join("\n"),
      ),
    ).toMatchObject({
      title: "Atelier",
      groups: ["BAC TRPM LH 2027"],
      notes: ["Commentaires : Découverte"],
    })
  })

  it("reads the prefix that one centre writes", () => {
    expect(read("3D - M. MARTIN", "E - Ciné 3 - 26-27E-AV2 26")).toMatchObject({
      title: "3D",
      groups: ["Ciné 3", "AV2 26"],
    })
  })

  it("marks a certifying exam", () => {
    expect(
      read("Examen certifiant Bloc 2 - Mme DUPONT", "PO_BACH_CG"),
    ).toMatchObject({ title: "Examen certifiant Bloc 2", type: EventType.EXAM })
  })

  it("does not take a subject for an exam", () => {
    expect(read("MAN314 : Evaluation sensorielle - Mme DUPONT")).toMatchObject({
      title: "Evaluation sensorielle",
      type: EventType.CLASS,
    })
  })

  it("does not take the control of costs for an exam", () => {
    expect(read("Contrôle de gestion - M. MARTIN")).toMatchObject({
      title: "Contrôle de gestion",
      type: EventType.CLASS,
    })
  })

  it("shows the training of the adults, not its code nor their names", () => {
    expect(
      read(
        "FC - 26-1234 POE Usinage ACME - TPFP OMOC DUPONT Marie ACME LH",
        "26-1234 POE Usinage ACMETPFP OMOC DUPONT Marie ACME LH",
      ),
    ).toMatchObject({
      title: "FC",
      groups: ["POE Usinage", "TPFP OMOC"],
      notes: [],
    })
  })

  it("splits every group of a glued line", () => {
    expect(
      read("Atelier", "BAC TRPM LH 202726-1234 CQP Tourneur").groups,
    ).toEqual(["BAC TRPM LH 2027", "CQP Tourneur"])
    expect(read("Accueil", "FC_CPC_26-27MAN_COS_EXP_").groups).toEqual([
      "FC_CPC",
      "MAN_COS_EXP",
    ])
    expect(read("Accueil", "MAN3-26-2 G1MAN3-26-27 NEW").groups).toEqual([
      "MAN3 G1",
      "MAN3 NEW",
    ])
    expect(
      read("Accueil", "Titre MSC 1A 26-27Titre MSC1B 26-27").groups,
    ).toEqual(["Titre MSC 1A", "Titre MSC1B"])
    expect(
      read("Accueil", "E - SON 3 - 26-27C_SON3_E - DGC 1 - 26-27C - DGC 2")
        .groups,
    ).toEqual(["SON 3", "DGC 1", "DGC 2"])
  })

  it("keeps the number of a SAE in the notes", () => {
    expect(
      read("SAE601 Lean - Mme DUPONT", "BUT 3 QLIO OSC-2 26-27"),
    ).toMatchObject({
      title: "Lean",
      type: EventType.PROJECT,
      notes: ["SAE 601"],
    })
  })

  it("reads the kind of the class anywhere in the title", () => {
    expect(read("RES603 Construction (TP méca)").type).toBe(EventType.TP)
    expect(read("TP/TD")).toMatchObject({
      type: EventType.CLASS,
      labels: ["TD-TP"],
    })
    expect(read("SAE501 Solution (Projet machine Spé TP)").type).toBe(
      EventType.PROJECT,
    )
    expect(read("Projet Personnel et Professionnel S1").type).toBe(
      EventType.CLASS,
    )
  })

  it("does not take a defence or days of resits for an exam", () => {
    expect(read("Soutenance", "BUT TC1A 26-27", "211")).toMatchObject({
      type: EventType.CLASS,
      labels: ["Soutenance"],
    })
    expect(read("Rattrapages", "BUT TC1A 26-27", "211")).toMatchObject({
      type: EventType.CLASS,
      labels: ["Rattrapage"],
    })
  })

  it("takes a whole day of exams for a period", () => {
    expect(read("Partiels", "", "SALLE 6", 3).type).toBe(EventType.EXAM)
    expect(read("Partiels", "", "", 3).type).toBe(EventType.EXAM)
    expect(read("Partiels", "", "SALLE 6", 8).type).toBe(EventType.CLASS)
  })

  it("marks the time without a teacher and the class at a distance", () => {
    expect(read("Travail Individuel", "", "102").labels).toEqual([
      "En autonomie",
    ])
    expect(read("Réseaux", "", "EV - Distanciel - A distance").labels).toEqual([
      "À distance",
    ])
  })

  it("does not say why somebody of the staff is away", () => {
    expect(read("RH - Congés/Absence/Maladie").title).toBe("Congés/Absence")
  })

  it("drops the words that announce no homework", () => {
    const description = "BTS CG1B 26-27\nTravail à faire :"
    expect(read("Anglais", description).notes).toEqual([])
    expect(
      read("Anglais", `${description}\nLire le chapitre 2\nA faire`).notes,
    ).toEqual(["Travail à faire :", "Lire le chapitre 2"])
  })

  it("drops the approval of a day off", () => {
    expect(read("Congés", "Commentaires : validé le 3 mai 2026")).toMatchObject(
      { notes: [] },
    )
  })

  it("names the documents of a homework", () => {
    const description =
      "BTS CG1B 26-27\nTravail à faire :\nTP 7\nA faire ( documents à télécharger : TP7.pdf, TP 8.pdf )"
    expect(read("Anglais", description).notes).toEqual([
      "Travail à faire :",
      "TP 7",
      "Documents à télécharger : TP7.pdf, TP 8.pdf",
    ])
  })
})
