import { EventType } from "modules/fetch/models/event.model"
import { Reading, SchoolReader } from "modules/fetch/readers/school-reader"
import { splitName } from "modules/fetch/readers/surname-first-name"
import { fold, linesOf, squeeze } from "modules/fetch/readers/text"

const LABEL =
  /^(Code module|Enseignant\(s\)|Groupes\(s\)|Modalité|Activité|Support\(s\) autorisé\(s\)|Salles) ?: ?(.*)$/

const KINDS: Record<string, Pick<Reading, "type" | "labels">> = {
  CM: { type: EventType.CM },
  CTD: { type: EventType.CLASS, labels: ["CM-TD"] },
  CTP: { type: EventType.CLASS, labels: ["CM-TP"] },
  "CTP-MS": { type: EventType.CLASS, labels: ["CM-TP"] },
  TD: { type: EventType.TD },
  TD20: { type: EventType.TD },
  "COURS.LANGUE": { type: EventType.TD },
  TP: { type: EventType.TP },
  PRJ: { type: EventType.PROJECT },
  // "Devoir écrit", "contrôle écrit".
  DE: { type: EventType.EXAM },
  CE: { type: EventType.EXAM },
  TOEIC: { type: EventType.EXAM },
}

/** An older page: "Bases de données (CTD Grp.PAR1)", then the teacher. */
const TITLE = /^(.*\S) ?\(([A-Z][A-Z0-9.-]*) Grp\.([^)]*)\)$/
const BARE_KIND = /^(.*\S) ?\((CTD|CTP|TPA|TD|TP)\)$/
/** The classes "Travail personnel" have this code. */
const WORK_ALONE = "TPA"
const EXAM = /^(?:examens?|partiels?)\b/

const readLocation = (location: string): string => {
  const room = squeeze(location).replace(/^Efrei /, "")
  if (/^(?:Comodal|Distanciel|Bat\. EXT A-DEFINIR)$/.test(room)) return ""
  return room === "Bat. EXT VISIO" ? "Visio" : room
}

export const efreiReader: SchoolReader = ({ title, location, description }) => {
  const parts = TITLE.exec(title) ?? BARE_KIND.exec(title)
  const teachers: string[] = []
  const groups = parts?.[3] ? [parts[3]] : []
  const remarks: string[] = []
  const rooms: string[] = []
  let kind = parts?.[2] ?? ""
  let modality = ""
  let label = ""
  for (const line of linesOf(description)) {
    const [, name, value = ""] = LABEL.exec(line) ?? []
    label = name ?? label
    if (name === "Enseignant(s)") teachers.push(...value.split(","))
    else if (name === "Groupes(s)") groups.push(...value.split(","))
    else if (name === "Modalité") modality = value
    else if (name === "Activité") kind = value.trim()
    else if (name) continue
    else if (label === "Salles")
      rooms.push(line.replace(/,$/, "").replace(/^Efrei /, ""))
    else if (label.startsWith("Support"))
      remarks.push(`Supports autorisés : ${line}`)
    else if (line.split("/").every((name) => splitName(name)))
      teachers.push(...line.split("/"))
    else remarks.push(line)
  }
  const course = parts?.[1] ?? title
  const known = KINDS[kind] ?? { type: EventType.CLASS }
  const isExam = known.type === EventType.EXAM || EXAM.test(fold(course))
  const isRemote =
    modality === "Distanciel" || /VISIO|Distanciel/.test(location)

  return {
    title: course,
    location: readLocation(location),
    teachers: teachers.map(squeeze),
    type: isExam ? EventType.EXAM : known.type,
    labels: [
      ...(isExam ? [] : (known.labels ?? [])),
      ...(isRemote ? ["À distance" as const] : []),
      ...(fold(course).startsWith("soutenance") ? ["Soutenance" as const] : []),
    ],
    groups: groups.map(squeeze),
    notes: [
      ...(kind === WORK_ALONE ? ["Travail personnel"] : []),
      ...(modality === "Comodal" ? ["Comodal"] : []),
      ...(rooms.length > 0 ? [`Salles : ${rooms.join(", ")}`] : []),
      ...remarks,
    ],
  }
}
