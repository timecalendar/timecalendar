import { EventType } from "modules/fetch/models/event.model"
import { ReadingLabel, SchoolReader } from "modules/fetch/readers/school-reader"
import { splitName } from "modules/fetch/readers/surname-first-name"
import { fold, linesOf, squeeze, unique } from "modules/fetch/readers/text"

/*
 * ADE at Albi. The title is often a code, and the first line the course:
 *
 *   title: TD-ABC41-1 Groupe-01
 *   Traduction (prose et poésie)
 *   TD-ABC41-1 Groupe-01
 *   DUPONT Marie
 */

const CODE =
  /^(CM|TD|TP)-((?=[A-Z-]*\d)[A-Z0-9]+(?:-[A-Z0-9]+)?)(?: Groupe(?:-(\w+))?)?$/i
// "TD-ABC95 Projet de fin d'études"
const CODE_AND_NAME = /^(CM|TD|TP)-([A-Z]+\d[A-Z0-9-]*) (?!Groupe)(\S.+)$/
// "ABC14 - Histoire", "ABC16-Introduction"
const MODULE = /^([A-Z]{3}\d{2}[A-Z]*) ?- ?(?=\S{3})/
const YEAR = /^\d{2}[A-Z0-9]+-[A-Z0-9]+$/

const EXAM_TITLE = /^Examen (S\d|terminal) (?=\S{3})/
const DEFENCE = /(?:^| - (?:session \d )?)soutenances?\b/
const EXAM_LINE = /^(?:examen\b|controle continu\b|qcm\b|ecrit (?:de )?\d)/

const TYPES = new Map([
  ["CM", EventType.CM],
  ["TD", EventType.TD],
  ["TP", EventType.TP],
])

const readCode = (line: string): string => {
  const [, kind, code, group] = CODE.exec(line) ?? []
  return `${kind.toUpperCase()}-${code}${group ? ` groupe ${group}` : ""}`
}

export const univjfcReader: SchoolReader = (event) => {
  const full = squeeze(event.title)
  const lines = unique(linesOf(event.description))
  const codes = lines.filter((line) => CODE.test(line))
  const teachers = lines.filter((line) => splitName(line))
  const others = lines.filter(
    (line) => !CODE.test(line) && !YEAR.test(line) && !splitName(line),
  )
  const isExamLine = (line: string) => EXAM_LINE.test(fold(line))

  const code = CODE.exec(full)
  const named = CODE_AND_NAME.exec(full)
  const course = code ? others.find((line) => !isExamLine(line)) : undefined
  const examen = EXAM_TITLE.exec(full)
  const module = MODULE.exec(full)?.[1]
  // "Examen terminal anglais civilisation"
  const cut = examen
    ? full.charAt(examen[0].length).toUpperCase() +
      full.slice(examen[0].length + 1)
    : full
  const title = course ?? named?.[3] ?? cut.replace(MODULE, "")

  const isDefence = DEFENCE.test(fold(full))
  const isOral = others.some((line) => fold(line) === "oral")
  const isExam = !isDefence && (examen !== null || others.some(isExamLine))
  const kind = (code ?? named)?.[1].toUpperCase()
  const labels: ReadingLabel[] = [
    ...(isDefence ? ["Soutenance" as const] : []),
    ...(isExam && isOral ? ["Oral" as const] : []),
  ]
  const groups = [
    ...unique(codes.map(readCode)),
    ...lines.filter((line) => YEAR.test(line)),
  ]
  // "CM-ABC14" already says "ABC14".
  const isNewModule = !groups.some((group) => group.includes(module ?? ""))
  return {
    title,
    teachers,
    type: isExam ? EventType.EXAM : (TYPES.get(kind ?? "") ?? EventType.CLASS),
    labels,
    groups,
    notes: [
      ...(examen && examen[1] !== "terminal" ? [examen[1]] : []),
      ...(module && isNewModule ? [module] : []),
      ...others.filter(
        (line) => line !== course && !/^(?:examen|oral)$/.test(fold(line)),
      ),
    ],
  }
}
