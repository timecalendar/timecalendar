import { isDayCalledOff } from "modules/fetch/readers/called-off"

const start = new Date("2026-10-05T06:00:00Z")

describe("isDayCalledOff", () => {
  it.each([
    ["Annulé", true],
    ["Annulé le 05/10", true],
    ["Annulé le 12/10", false],
    ["Séance du 05.10 annulée", true],
    ["Séance du 12.10 annulée", false],
    ["Séance du 05/10/2026 annulée", true],
    ["Séance du 12/10/2026 annulée", false],
    ["Cours du lundi 12/10 à 14h annulé", false],
    ["Séance du lun. 05/10 annulée", true],
    ["Séance du lun. 12/10 annulée", false],
    ["Le 05/10 : annulé", true],
    ["Cours du 05/10 reporté au 12/10", true],
    ["Cours du 01/10/2026 reporté au 05/10/2026", false],
    ["Examen le 12/12, cours annulé", true],
    ["Reporté au 12/10 de 14h à 16h", true],
    ["Reporté au 05/10", false],
    ["Annulé et reporté au 12/10", true],
    ["Annulé le 05/10 et reporté au 12/10", true],
    ["Annulé le 01/10 et reporté au 05/10", false],
    ["REPORTE AU\nLUNDI 12/10/2026", true],
    ["Rattrapage du 1er/10/26\nReporté à une date ultérieure", true],
    ["Cours annulé\nExamen le 12/12", true],
  ])("%j: %s", (remarks, expected) => {
    expect(isDayCalledOff(remarks.split("\n"), start)).toBe(expected)
  })
})
