import { SchoolReader } from "modules/fetch/readers/school-reader"
import { linesOf, squeeze, unique } from "modules/fetch/readers/text"

/** The online room of one teacher, who may lend it to another. */
const ONLINE = /^Virtual-Room\b/

/** Not a room yet. */
const PENDING = /Affectation en cours/
const CAMPUS = /^(?:C_LY|LY|C)_/

/**
 * "LY_C1-114_C (84) Batiment C": the campus, the seats, then the building.
 * "PA_2_11 (66) Diderot_niveau 2_2eme etage" says its floor twice, and its
 * room is "PA 2 11".
 */
const readRoom = (room: string): string =>
  squeeze(
    room
      .replace(CAMPUS, "")
      .replace(/ \(\d+\)(?= |$)| *- *\d+ max(?= |$)/g, "")
      .replace(/ (?:Autres espaces|Espaces sportifs)$/, "")
      .replace(/^PA_(\d)_(\d+)\b/, "PA $1 $2")
      .replace(/_[BC](?= Batiment [A-Z]$)/, "")
      .replace(/(?<= Diderot)_niveau \d+(?:_|$)/, " ")
      .replace(/^"([^"]*)"([^_]*)_/, "$1$2, ")
      .replace(/_(?=\d+ (?:rue|quai|avenue|boulevard|place|cours)\b)/, ", ")
      .replace(/ \| ?/, ", "),
  )

/** "Virtual-Room DUPONT Marie Campus virtuel TEAMS_Virtual Room". */
const readOnlineRoom = (room: string): string =>
  squeeze(room.replace(/ Campus virtuel.*$/, ""))

/** The feed has a title and rooms, and nothing else. */
export const emlyonReader: SchoolReader = ({ location, description }) => {
  const rooms = location
    .split(/,(?=\S)/)
    .filter((room) => room && !PENDING.test(room))
  const places = rooms.filter((room) => !ONLINE.test(room))
  const isOnline = rooms.length > 0 && places.length === 0
  const online = /Campus virtuel TEAMS/.test(location)
    ? "En ligne (Teams)"
    : "En ligne"

  return {
    location: isOnline ? online : unique(places.map(readRoom)).join(", "),
    labels: isOnline ? ["À distance"] : [],
    notes: [
      ...unique(rooms.filter((room) => ONLINE.test(room)).map(readOnlineRoom)),
      ...linesOf(description),
    ],
  }
}
