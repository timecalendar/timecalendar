import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { univmontpellier3Reader } from "./univmontpellier3-reader"

const read = (
  title: string,
  description: string[] = [],
  location = "",
  start = new Date("2030-10-13T08:00:00Z"),
  end = new Date("2030-10-13T10:00:00Z"),
) =>
  univmontpellier3Reader(
    fetcherCalendarEventFactory.build({
      title,
      description: description.join("\n"),
      location,
      start,
      end,
    }),
  )

describe("univmontpellier3Reader", () => {
  it("reads the course, the group and the teacher", () => {
    expect(
      read(
        "S3-TE39PS-Psychologie du développement-TD009-L2 Psy",
        ["TE39PS-TD009", "TE39PS-TD009", "Dupont Marie"],
        "B308,MTP - Salle à préciser",
      ),
    ).toEqual({
      title: "Psychologie du développement",
      location: "B308",
      teachers: ["Dupont Marie"],
      type: EventType.TD,
      labels: [],
      groups: ["TE39PS-TD009"],
      canceled: false,
      notes: [],
    })
  })

  it.each([
    ["TE51HI - CM Histoire moderne", "Histoire moderne"],
    ["Droit rural-CM01TE59AE", "Droit rural"],
    ["LEA - S2 - CM Management : TE29AEY", "Management"],
    ["S1-TE19ESY - Langue TD 03", "Espagnol : Langue"],
    ["TD9.04-B1-TE99AN", "Anglais B1"],
    ["1-Tennis de Table-9999", "Tennis de Table"],
    [
      "S3-TV39AIM - Outils - CM - Techniques du commerce",
      "Outils - Techniques du commerce",
    ],
    ["TE59AP", "TE59AP"],
    ["Bases de données", "Bases de données"],
  ])("cleans the title %s", (title, expected) => {
    expect(read(title).title).toBe(expected)
  })

  it("reads the teacher at the end of a title", () => {
    const { title, teachers } = read("Arts - TD - DUPONT Marie")
    expect(title).toBe("Arts")
    expect(teachers).toEqual(["DUPONT Marie"])
  })

  it("reads the teacher after the kind of class", () => {
    const { title, teachers } = read("TE999PR Sciences-TD - Dupont M.", [
      "S9 LPE MTP",
    ])
    expect(title).toBe("Sciences")
    expect(teachers).toEqual(["Dupont M."])
  })

  it("keeps the group that only the title knows", () => {
    const course = read("TV99GER - Cartes / SIG - TD - Grpe 1", ["TV99GER"])
    expect(course.title).toBe("Cartes / SIG")
    expect(course.groups).toEqual(["TV99GER", "Groupe 1"])
    expect(read("S9-TE99SO - Ville-TD04", ["TE99SO-TD4"]).groups).toEqual([
      "TE99SO-TD4",
    ])
  })

  it("shows who the class is for with the groups", () => {
    const { groups, notes } = read("S9 - TE99AE - Droit - TD4 AES", [
      "TD04-TE99AE",
    ])
    expect(groups).toEqual(["TD04-TE99AE", "AES"])
    expect(notes).toEqual([])
  })

  it("cuts from the title a teacher that the description knows", () => {
    const { title, groups } = read("S9 - Espagnol Groupe 3 - Mme DUPONT", [
      "BE99ES-TD1",
      "Dupont Marie",
    ])
    expect(title).toBe("Espagnol")
    expect(groups).toEqual(["BE99ES-TD1", "Groupe 3"])
  })

  it("leaves in the notes what is not surely a teacher", () => {
    const { teachers, notes } = read("Sortie au musée", ["Musée Fabre"])
    expect(teachers).toEqual([])
    expect(notes).toEqual(["Musée Fabre"])
    expect(
      read("TE51HI - CM Histoire", ["TE51HI-CM", "Salle Dupont"]).teachers,
    ).toEqual([])
  })

  it("marks an exam from the title or the description", () => {
    const exam = read("S1-TW999AI - Commerce international- EXAMEN")
    expect(exam.type).toBe(EventType.EXAM)
    expect(exam.title).toBe("Commerce international")
    expect(read("Sémantique avancée-CM", ["EXAMEN", "BE99SL-CM"]).type).toBe(
      EventType.EXAM,
    )
  })

  it.each([
    ["Droit rural-EXAMEN 1V salle C999", "Droit rural", "Examen 1V"],
    ["EXAMEN 2V - Droit rural", "Droit rural", "Examen 2V"],
    [
      "TW999PS - Anglais - EXAMEN EVAL 1 -  Autres parcours",
      "Anglais",
      "Examen EVAL 1 - Autres parcours",
    ],
  ])("keeps the session of the exam %s", (title, name, note) => {
    const exam = read(title)
    expect(exam.title).toBe(name)
    expect(exam.notes).toEqual([note])
  })

  it("reads the room of an exam from its title when there is no other", () => {
    const title = "Droit rural-EXAMEN 1V salle C999"
    expect(read(title).location).toBe("C999")
    expect(read(title, [], "Amphi 9").location).toBe("Amphi 9")
  })

  it("does not take a defence for an exam", () => {
    const { type, labels } = read(
      "Soutenances orales S1-TE99MI - Programmation-TPA1",
      ["TPA1"],
    )
    expect(type).toBe(EventType.CLASS)
    expect(labels).toEqual(["Soutenance"])
  })

  it.each([
    ["S5 - TE59AE - Contrôle de Gestion-CM", EventType.CM],
    ["Consultation des copies d'examen", EventType.CLASS],
    ["TE49AE - Droit administratif - Séance correction", EventType.CLASS],
  ])("does not mark %s as an exam", (title, type) => {
    expect(read(title).type).toBe(type)
  })

  it("does not read a type from the groups of a meeting", () => {
    expect(read("Tutorat de latin médiéval", ["TE19HU-TD1"]).type).toBe(
      EventType.CLASS,
    )
    expect(read("Latin", ["TE19HU-TD1"]).type).toBe(EventType.TD)
  })

  it("cancels the class that is lost, not the new one", () => {
    const moved = (...remarks: string[]) =>
      read("Marketing-CM", [...remarks, "TV39AI-CM"]).canceled
    expect(moved("COURS REPORTE AU 24/11/2030")).toBe(true)
    expect(moved("RATTRAPAGE le 20/10/2030")).toBe(true)
    expect(moved("Séance du 13/10 annulée")).toBe(true)
    expect(moved("Séance du mar. 13/10 à 10h annulée")).toBe(true)
    expect(moved("Séance du 13/10 de 10h à 12h annulée")).toBe(true)
    expect(moved("Séance du 13/10 de 10h00-12h00 annulée")).toBe(true)
    expect(moved("Cours du 13/10 est annulé")).toBe(true)
    expect(moved("Cours du mardi 13 octobre 2030 annulé")).toBe(true)
    expect(moved("Cours du 13 oct. annulé")).toBe(true)
    expect(moved("Cours du 13/10 est annulé, celui du 20/10 maintenu")).toBe(
      true,
    )
    expect(moved("Cours du 13/10 est annulé de 10h à 12h")).toBe(true)
    expect(moved("Cours du 13/10 est annulé, de 10h à 12h")).toBe(true)
    expect(moved("Cours du 13/10 reporté à 14h")).toBe(true)
    // Another class, at another hour or on another day.
    expect(moved("Cours du 13/10 est annulé de 8h à 10h")).toBe(false)
    expect(moved("Cours du 13/10 est annulé (8h-10h)")).toBe(false)
    expect(moved("Séance du mar. 13/10 à 8h30 annulée")).toBe(false)
    expect(
      moved("Séance du 13/10 de 8h à 10h annulée, celle de 10h maintenue"),
    ).toBe(false)
    expect(
      moved(
        "Séance du 13/10 de 8h à 10h annulée",
        "Séance du 20/10 de 10h à 12h annulée",
      ),
    ).toBe(false)
    expect(moved("Cours du 06/10 est annulé, celui du 13/10 maintenu")).toBe(
      false,
    )
    expect(moved("Cours du 13 octobre 2026 annulé")).toBe(false)
    expect(moved("Cours du 1er octobre annulé")).toBe(false)
    expect(moved("Séance du 13/10 n'est pas annulée")).toBe(false)
    expect(moved("Cours du 13/10 maintenu et TD annulé")).toBe(false)
    expect(moved("Séance du 20/10/2030 annulée")).toBe(false)
    // The new class, on the day of the remark.
    expect(moved("REPORTE AU 13/10/2030")).toBe(false)
    expect(moved("Rattrapage du 02/10/2030")).toBe(false)
  })

  it("cancels a class on the first day of a month", () => {
    const { canceled } = read(
      "Marketing-CM",
      ["Cours du 1er octobre annulé", "TV39AI-CM"],
      "",
      new Date("2030-10-01T08:00:00Z"),
      new Date("2030-10-01T10:00:00Z"),
    )
    expect(canceled).toBe(true)
  })

  it("keeps a class that ends at midnight when the one at 10h is lost", () => {
    const { canceled } = read(
      "Marketing-CM",
      ["Séance du 13/10 de 10h à 12h annulée", "TV39AI-CM"],
      "",
      new Date("2030-10-13T21:00:00Z"),
      new Date("2030-10-13T22:00:00Z"),
    )
    expect(canceled).toBe(false)
  })

  it("keeps the part of a class that is cut in two", () => {
    expect(read("S3-TE39CHY - Gpe 1 partie 2/3", ["TE39CHY G1"]).notes).toEqual(
      ["Partie 2/3"],
    )
    expect(read("TE99IC Design 1-TD2/4", ["TE99IC-TD2"]).notes).toEqual([])
  })

  it("keeps the group of the title when others are listed too", () => {
    const groups = ["TE99SE TD01", "TE99SE TD02"]
    expect(read("S3-TE99SE - Didactique-TD1", groups).groups).toEqual([
      ...groups,
      "TD1",
    ])
    expect(read("S3-TE99SE - Didactique-TD1 / TD2", groups).groups).toEqual(
      groups,
    )
  })

  it("leaves out a cut copy of the name", () => {
    expect(
      read("TE99CGHI - Le monde ancien", [
        "CG Le monde ancien d",
        "Dupont Marie",
      ]).notes,
    ).toEqual([])
  })
})
