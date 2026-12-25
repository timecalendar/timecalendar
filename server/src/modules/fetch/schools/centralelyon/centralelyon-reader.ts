import { EventType } from "modules/fetch/models/event.model"
import { Reading, SchoolReader } from "modules/fetch/readers/school-reader"
import { fold, squeeze, unique } from "modules/fetch/readers/text"

/** The title ends with the kind: "Mécanique des fluides, CM_TD". */
const TITLE = /^(.*), ([A-Z]+(?:_[A-Z0-9]*)*\d?)$/

const KINDS: Record<string, Pick<Reading, "type" | "labels">> = {
  CM: { type: EventType.CM },
  CM_TD: { type: EventType.CLASS, labels: ["CM-TD"] },
  TD: { type: EventType.TD },
  TP: { type: EventType.TP },
  AUTON: { type: EventType.CLASS, labels: ["En autonomie"] },
  TD_AUTON_050: { type: EventType.TD, labels: ["En autonomie"] },
  TD_AUTON_100: { type: EventType.TD, labels: ["En autonomie"] },
  CTRL_CONT: { type: EventType.EXAM },
  EXA: { type: EventType.EXAM },
  EXA2: { type: EventType.EXAM },
  SOUT: { type: EventType.CLASS, labels: ["Soutenance"] },
}
/** The kinds that have no type of their own. */
const KIND_NAMES: Record<string, string> = {
  AG: "Assemblée générale",
  BE: "Bureau d'étude",
  BE_: "Bureau d'étude",
  CONF: "Conférence",
  EXA2: "Examen 2",
  PRES: "Présentation",
  RENT: "Rentrée",
  REST: "Restitution",
  REU: "Réunion",
  VIS: "Visite",
}

// "CLIC" is a platform where students rate their classes.
const TEST = /^EVALUATION (?!.*\bCLIC\b)/
/** A work shown to a jury: no test to sit. */
const DEFENCE = /^(?:REST|SOUT)$/

/** "W1 - AMPHI 2, MME Marie DUPONT": the room again, then one teacher. */
const TEACHER = /, *(?:M\.|MME|MM\.) ([^,]+)$/
const NOBODY = /Intervenant_?Ext/i

const readRoom = (location: string): string =>
  unique(
    location.split(" / ").map((room) =>
      squeeze(
        room
          .replace(/^[\s-]+/, "")
          // The name of the building again: "EXT_ECAM - ECAM _ SALLE 1_ECAM",
          // "W1b - SALLE 11_W1Bis", "D5 - Box 5202_D5_2e Étage".
          .replace(/^EXT_(\w+) - \1 _ (.*)_\1$/, "$1 - $2")
          .replace(/^(W1b - .*)_W1Bis$/, "$1")
          .replace(/^(\w+)( - .*)_\1_/, "$1$2, ")
          .replace(/_/g, " "),
      ),
    ),
  ).join(" / ")

export const centralelyonReader: SchoolReader = ({
  title,
  location,
  description,
}) => {
  const [, course = title, kind = ""] = TITLE.exec(title) ?? []
  const known = KINDS[kind] ?? { type: EventType.CLASS }
  const isEvaluation = TEST.test(course)
  const isTest = isEvaluation && !DEFENCE.test(kind)
  const teacher = TEACHER.exec(description.trim())
  const rest = squeeze(
    teacher
      ? description.trim().slice(0, teacher.index)
      : description.replace(NOBODY, ""),
  ).replace(/[ ,]+$/, "")
  // "EVALUATION Traitement du signal, TP": the exam tag hides the kind.
  const kindName =
    KIND_NAMES[kind] ?? (isTest && /^(?:CM|TD|TP)$/.test(kind) ? kind : "")
  const kindNote =
    isEvaluation && kindName ? `Évaluation (${kindName})` : kindName
  const isRemote = /\bVISIO\b/.test(location)

  return {
    title: course.replace(TEST, ""),
    location: readRoom(location),
    teachers: teacher ? [squeeze(teacher[1])] : [],
    type: isTest ? EventType.EXAM : known.type,
    labels: [
      ...(known.labels ?? []),
      ...(isRemote ? ["À distance" as const] : []),
    ],
    notes: [
      ...(kindNote && !fold(course).includes(fold(kindNote)) ? [kindNote] : []),
      ...(rest && rest !== squeeze(location) && rest !== "-" ? [rest] : []),
    ],
  }
}
