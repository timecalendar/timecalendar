import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import univlehavreStrategy from "modules/fetch/schools/univlehavre/univlehavre-strategy"

const COURSE =
  "Matière : droit maritime\nEnseignant : M Martin Paul\nPromotions : AI-M1 - CARRIERES JUDICIAIRES, AI-M1 - DT PORTUAIRE"

const transform = (description: string) =>
  univlehavreStrategy.transformEvents([
    fetcherCalendarEventFactory.build({
      uid: "Cours-808574-4-GROUPE-Index-Education",
      title: "droit maritime - M Martin Paul - AI-M1 - CARRIERES JUDICIAIRES",
      description,
      location: "AI-Amphi 2",
    }),
  ])[0]

describe("univlehavreStrategy", () => {
  it("reads the sheet of a class", () => {
    expect(transform(`${COURSE}\nSalle : AI-Amphi 2`)).toMatchObject({
      title: "Droit maritime",
      description:
        "Groupes : AI-M1 - CARRIERES JUDICIAIRES, AI-M1 - DT PORTUAIRE",
      location: "AI-Amphi 2",
      teachers: ["M Martin Paul"],
      fields: {},
    })
  })

  it("marks the class of an absent teacher as cancelled", () => {
    expect(transform(`${COURSE}\nAbsence :\nSalle : AI-Amphi 2`)).toMatchObject(
      {
        teachers: ["M Martin Paul"],
        fields: { canceled: true },
      },
    )
  })
})
