import {
  readBrestAccess,
  readBrestRooms,
  readBrestTeacher,
  readBrestTitle,
} from "modules/fetch/readers/brest"
import { SchoolReader } from "modules/fetch/readers/school-reader"
import { CAPITALS, linesOf, SMALLS, squeeze } from "modules/fetch/readers/text"

/*
 * ADE fills a form of nine labels: "Salle : ", "Enseignants : ",
 * "Etudiants : "... Several values of one label are joined with one space.
 */

const LABEL =
  /^(Salle|Enseignants|Cours|Etudiants|Groupes|Modules|Formations\/UV|Equipements|Statuts)\s*:\s*(.*)$/
const FILLER =
  /(?<!\S)(?:\d\d - (?:PINSPE|PEMF|Biatoss)|-{2,}|IDEM|m[êe]me enseignant|[àa] d[ée]finir|A Voir)(?!\S)/g
const SURNAME = new RegExp(`^[${CAPITALS}][${CAPITALS}'’-]+$`)
const HAS_SMALLS = new RegExp(`[${SMALLS}]`)

/** A word in capitals after a given name starts a new person. */
const splitPeople = (line: string): string[] => {
  const people: string[][] = [[]]
  let isGivenRead = false
  for (const word of squeeze(
    line.replace(FILLER, " ").replace(/"/g, " "),
  ).split(" ")) {
    if (SURNAME.test(word) && isGivenRead) {
      people.push([])
      isGivenRead = false
    }
    if (HAS_SMALLS.test(word) && !/^d[eu]$/.test(word)) isGivenRead = true
    people[people.length - 1].push(word)
  }
  return people
    .map((words) => words.join(" ").replace(/^(?:- )+|(?: -)+$/g, ""))
    .filter((person) => person && person !== "-")
}

// "Salle C24 (cap.40) Salle B01 (cap.40)", never "Amphi A 103".
const NEXT_ROOM =
  /(?<!salle|amphi|-)\s+(?=(?:- )?(?:salle [A-Z]?\d|amphi|gymnase|ext[ée]rieur|distanciel|[A-D] ?\d{2,3}[a-z]?(?: |$)))/i

export const inspebretagneReader: SchoolReader = (event) => {
  const form: Record<string, string> = {}
  const notes: string[] = []
  for (const line of linesOf(event.description)) {
    const [, label, value] = LABEL.exec(line) ?? []
    if (label) form[label] = value
    else notes.push(line)
  }

  const teachers: string[] = []
  for (const person of splitPeople(form.Enseignants ?? "")) {
    const teacher = readBrestTeacher(person)
    if (teacher) teachers.push(teacher)
    else notes.push(person)
  }
  // Several groups in one text: nothing says where one ends.
  const groups = form.Etudiants ? [form.Etudiants] : []
  // Always empty today. The day they are not, students must see them.
  for (const label of [
    "Groupes",
    "Modules",
    "Formations/UV",
    "Equipements",
    "Statuts",
  ])
    if (form[label]) notes.push(`${label} : ${form[label]}`)

  const rooms = event.location
    .trim()
    .replace(/^"([^"]+)"$/, "$1")
    .split(NEXT_ROOM)
    .map((room) => room.replace(/^- /, ""))
  const reading = readBrestTitle(event, groups, rooms)
  const sessions: string[] = []
  const others: string[] = []
  for (const group of reading.groups) {
    // "TD3 B" is the third class of the group "TD B".
    const [, session, letter] = /^((?:TD|TP)\d) ([A-Z])$/.exec(group) ?? []
    if (
      session &&
      form.Etudiants?.endsWith(` ${session.slice(0, 2)} ${letter}`)
    )
      sessions.push(session)
    else others.push(group)
  }
  return {
    title: reading.title,
    location: readBrestRooms(rooms).join(", "),
    teachers,
    type: reading.type,
    labels: reading.labels,
    canceled: reading.canceled,
    groups: [...groups, ...others],
    notes: [...sessions, ...reading.notes, ...readBrestAccess(rooms), ...notes],
  }
}
