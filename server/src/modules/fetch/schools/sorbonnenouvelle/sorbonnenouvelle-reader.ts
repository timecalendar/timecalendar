import { EventType } from "modules/fetch/models/event.model"
import { SchoolReader } from "modules/fetch/readers/school-reader"
import { splitName } from "modules/fetch/readers/surname-first-name"
import { linesOf, squeeze } from "modules/fetch/readers/text"

/*
 * ADE, always written the same way:
 *
 *   title: X1ABC16 TD 02 Linguistique générale
 *   1767000000000
 *   X1ABC16 TD 02
 *   DUPONT Marie
 */

const TITLE = /^([A-Z0-9]{7}) (CM|TD|TP|AT|SM) (\d+) (.+)$/
const STAMP = /^\d{13}$/

const KINDS = new Map([
  ["CM", { type: EventType.CM, name: "CM" }],
  ["TD", { type: EventType.TD, name: "TD" }],
  ["TP", { type: EventType.TP, name: "TP" }],
  ["AT", { type: EventType.CLASS, name: "Atelier" }],
  ["SM", { type: EventType.CLASS, name: "Séminaire" }],
])

// "B201 (18 postes encastrés / 46 places) VP Fixe", "C105 (60)"
const readRoom = (room: string): string =>
  squeeze(
    room
      .replace(/ VP Fixe$/, "")
      .replace(/ \([^()]*\d places\)+$/, "")
      .replace(/ \(\d+\)$/, ""),
  )

export const sorbonnenouvelleReader: SchoolReader = (event) => {
  const found = TITLE.exec(squeeze(event.title))
  const kind = found && KINDS.get(found[2])
  if (!kind) return {}

  const [, code, letters, number, name] = found
  const lines = linesOf(event.description).filter(
    (line) =>
      !STAMP.test(line) && !line.startsWith(`${code} ${letters} ${number}`),
  )
  return {
    title: name
      .replace(/ (?:CM|TD|TP)$/, "")
      // The feed loses the apostrophes: "Pratique de l enquête".
      .replace(/ ([ld]) (?=[aeiouhéèêœ])/gi, " $1'"),
    location: event.location.split(",").map(readRoom).join(", "),
    teachers: lines.filter((line) => splitName(line)),
    type: kind.type,
    groups: [`${kind.name} ${number}`],
    notes: [...lines.filter((line) => !splitName(line)), code],
  }
}
