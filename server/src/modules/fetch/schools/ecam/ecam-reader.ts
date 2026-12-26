import { EventType } from "modules/fetch/models/event.model"
import { SchoolReader } from "modules/fetch/readers/school-reader"
import { splitName } from "modules/fetch/readers/surname-first-name"
import { linesOf, squeeze, unique } from "modules/fetch/readers/text"

/** "Anglais - TD Etudiants AEM3 IJ - S6 - remark": S6 is the sixth class. */
const TITLE =
  /^(.*?) - (CM|TD|TPa|TP|DS|Projet|Soutenance)(?: (?!- )(.*?))?(?: ?- S(\d+)(?: - (.*))?)?$/
const TYPES: Record<string, EventType> = {
  CM: EventType.CM,
  TD: EventType.TD,
  TP: EventType.TP,
  // A practical class without a teacher.
  TPa: EventType.TP,
  DS: EventType.EXAM,
  Projet: EventType.PROJECT,
}
/** "LF-101E - Algorithmique": the room, when it is not in the location. */
const ROOM_FIRST = /^([A-Z]{1,2}-?\d{3}[A-Z]) - (?=\S)/
const NOISE = /^-{3,}$|^📍/u
/** "ISP-GIM4 A - site de l'IRI": where the group goes. */
const GROUP_AND_REMARK = /^(\S+ [A-Z]+) - (.+)$/
const ALL_GROUPS = "Tous les groupes"
const letters = (group: string): string => group.replace(/[\s-]/g, "")

const YEAR_AND_LETTERS = /^(\S+\d)(?: ([A-Z]+))?$/
/** "ISP-GIM4 AB" in the list, "ISP-GIM4 ABC" or "ISP-GIM4" in the title. */
const isAlike = (listed: string, written: string): boolean => {
  const [, year, own = ""] = YEAR_AND_LETTERS.exec(listed) ?? []
  const [, sameYear, others = ""] = YEAR_AND_LETTERS.exec(written) ?? []
  return (
    year !== undefined &&
    year === sameYear &&
    (!own || !others || [...own].some((letter) => others.includes(letter)))
  )
}

export const ecamReader: SchoolReader = ({ title, location, description }) => {
  const [prefix = "", titleRoom = ""] = location
    ? []
    : (ROOM_FIRST.exec(title) ?? [])
  const name = title.slice(prefix.length)
  const [, course = name, kind = "", titleGroup = "", session, remark] =
    TITLE.exec(name) ?? []
  const people: string[] = []
  const groups: string[] = []
  const notes: string[] = []
  let list = notes
  for (const line of linesOf(description)) {
    if (line === "Formateur(s):") list = people
    else if (line === "Participants:") list = groups
    else if (NOISE.test(line)) list = notes
    else if (line.startsWith("- "))
      list.push(
        squeeze(
          line
            .slice(2)
            .replace(/ \S+@\S+$/, "")
            .replace(/^Etudiants /, ""),
        ),
      )
    else notes.push(line)
  }
  // Some groups end with the name of the course again.
  const written = titleGroup
    .replace(/^Etudiants /, "")
    .replace(` - ${course}`, "")
  const [, group = written, place] = GROUP_AND_REMARK.exec(written) ?? []
  const isKnownGroup =
    (group === ALL_GROUPS && groups.length > 0) ||
    groups.some(
      (name) => letters(name) === letters(group) || isAlike(name, group),
    )

  return {
    title: course,
    location: titleRoom || unique(location.split(",").map(squeeze)).join(", "),
    teachers: people.filter((person) => splitName(person) !== null),
    type: TYPES[kind] ?? EventType.CLASS,
    labels: kind === "Soutenance" ? ["Soutenance"] : [],
    groups: groups.length > 0 ? groups : [group].filter(Boolean),
    notes: [
      ...(group && groups.length > 0 && !isKnownGroup ? [group] : []),
      ...(session ? [`Séance ${session}`] : []),
      ...(place ? [place] : []),
      ...(remark ? [remark] : []),
      ...notes,
    ],
  }
}
