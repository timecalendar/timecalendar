import reference from "./t58-reference.json"
import rules from "@timecalendar/client-core/examples/rules.json"
import table from "@timecalendar/client-core/examples/classes.json"
import * as exams from "@timecalendar/client-core/exams"
import { cleanText, normalizeHexColor, normalizeSubjectKey } from "@timecalendar/client-core/subjects"
import { SUBJECT_NOTE_MAX_LENGTH, SUBJECT_TITLE_MAX_LENGTH } from "@timecalendar/client-core/limits"
import { copyClass, findClass, getClassMarkKey, getIdOnlyMarkKey, indexTimetable, matchClassMarks } from "@timecalendar/client-core/classes"
import { sha256Hex } from "../client-core/src/classes/sha256"

const j = (v: any): string => JSON.stringify(v, (_k, x) => x instanceof Set ? [...x] : x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a],[b]) => a < b ? -1 : 1)) : x)
export function run(log: (s: string) => void) {
  let ok = 0; const bad: string[] = []
  const eq = (name: string, a: any, b: any) => { if (j(a) === j(b)) ok++; else bad.push(`${name}: ${j(a)} not ${j(b)}`) }
  const r: any = rules, c: any = table, E: any = exams
  for (const x of r.subjectKeys) eq("key " + x.title, normalizeSubjectKey(x.title), x.key)
  for (const x of r.texts) eq("text", cleanText(x.value, x.field === "note" ? SUBJECT_NOTE_MAX_LENGTH : SUBJECT_TITLE_MAX_LENGTH) ?? null, x.cleaned)
  for (const x of r.colors) eq("color", normalizeHexColor(x.value) ?? null, x.color)
  for (const x of r.foldedTexts) eq("fold", E.foldExamText(x.text), x.folded)
  for (const x of r.examTitles.exam) eq("exam " + x, E.hasExamKeyword(x), true)
  for (const x of r.examTitles.notExam) eq("not " + x, E.hasExamKeyword(x), false)
  for (const x of r.examTypes) eq("type", E.isExamType(x.type), x.isExam)
  for (const x of r.examStatuses) { const got = E.resolveExamStatus(x.event, x.overrides); for (const k of Object.keys(x.expected)) eq("status " + x.name, got[k], x.expected[k]) }
  for (const x of r.examLookups) eq("lookup", E.getSubjectExamOverride(x.overrides, normalizeSubjectKey(x.title)), x.examRule)
  for (const x of r.examChanges) { const [v, u] = x.args; eq("change " + x.change, E[x.change](x.before, x.change.endsWith("Subject") ? normalizeSubjectKey(v) : v, u), x.after) }
  const rulesOk = ok
  const open = (names: string[], cal?: string[]) => {
    const events = names.map((n) => c.classes[n])
    const ids = (cal ?? events.map((e: any) => e.calendarId ?? "")).filter((i: string) => i !== "")
    return { events, timetable: indexTimetable(events, ids.map((id: string) => ({ id }))) }
  }
  const find = (saved: any, names: string[], cal?: string[]) => { const { events, timetable } = open(names, cal); const m: any = findClass(saved, timetable); return m && { rule: m.rule, found: m.events.map((e: any) => events.indexOf(e)) } }
  const copy = (names: string[]) => { const { events, timetable } = open(names); return copyClass(events[0], timetable) }
  for (const x of c.fingerprints) eq("mark " + x.name, getClassMarkKey(x), x.key)
  for (const x of c.idOnlyKeys) eq("id", getIdOnlyMarkKey(x.uid), x.key)
  for (const x of c.copies) eq("copy " + x.name, copy(x.timetable), x.copy)
  for (const x of c.changes) eq("follow " + x.name, find(copy(x.before), x.after, x.calendars), x.expected)
  for (const x of c.savedCopies) eq("saved " + x.name, find(x.copy, x.timetable), x.expected)
  for (const x of c.marks) {
    const { events, timetable } = open(x.timetable, x.calendars)
    const { marksOf, notFound, marked } = matchClassMarks(x.records, timetable) as any
    eq("marked " + x.name, marked.length, x.expected.marked.length)
    for (const { found, records, ...fields } of x.expected.marked) for (const rank of found) {
      const m = marksOf(events[rank]); eq("records " + x.name, m?.records.map((q: any) => q.key), records)
      eq("events", m?.events.map((q: any) => events.indexOf(q)), found)
      for (const k of Object.keys(fields)) eq("field " + x.name, m?.[k], (fields as any)[k])
    }
    eq("lost " + x.name, notFound.map((q: any) => q.key).sort(), [...x.expected.notFound].sort())
  }
  log(`rules.json ${rulesOk} checks, classes.json ${ok - rulesOk} checks, failures ${bad.length}`)
  for (const b of bad.slice(0, 5)) log("FAIL " + b)
  const parts: string[] = []
  for (let code = 0; code <= 0xffff; code++) { const t = ` A${String.fromCharCode(code)}  É `; parts.push(normalizeSubjectKey(t), E.foldExamText(t)) }
  // JSON.stringify writes a lone half as an escape, so nothing is lost.
  log("keys of 65,536 titles " + sha256Hex(JSON.stringify(parts)).slice(0, 32))

  // Which characters differ from Node, and what kind of difference it is.
  const hex = (t: string) => Array.from({ length: t.length }, (_, i) => t.charCodeAt(i).toString(16)).join(".")
  const same = reference as string[]
  for (const [offset, name] of [[0, "key"], [1, "fold"]] as const) {
    const off: string[] = []
    for (let code = 0; code <= 0xffff; code++) if (parts[code * 2 + offset] !== same[code * 2 + offset]) off.push(`${code.toString(16)}: ${hex(parts[code * 2 + offset]!)} not ${hex(same[code * 2 + offset]!)}`)
    log(`${name} differs from Node for ${off.length} of 65,536`)
    for (let i = 0; i < Math.min(off.length, 600); i += 6) log(`${name} ${off.slice(i, i + 6).join(" | ")}`)
  }

  const HOUR = 3600000, N = 5000, EDITS = 500, cals = [{ id: "cal-0" }, { id: "cal-1" }, { id: "cal-2" }]
  const make = (p: any, uid = (i: number) => `ADE6050${i}`, n = 3): any[] => Array.from({ length: N }, (_, i) => { const { title, hours, location } = p(i); return { uid: uid(i), title, start: new Date(Date.UTC(2026, 8, 1) + hours * HOUR).toISOString(), location, calendarId: `cal-${i % n}` } })
  const course = (i: number) => ({ title: `INF${i % 200} Modélisation GR${i % 4} TD`, hours: Math.floor(i / 10) * 12, location: `Amphi ${i % 40}` })
  const twin = () => ({ title: "Projet", hours: 0, location: null })
  const one = (n: number) => [make(course, () => "1", n), make((i: number) => ({ ...twin(), title: `New ${i}`, hours: i * 2 + 1 }), () => "1", n)]
  const S: any = {
    "nothing changed": [make(course), make(course)],
    "every class moved": [make(course), make((i: number) => ({ ...course(i), hours: i * 2 + 1 }))],
    "every id is new": [make(course), make(course, (i) => `new-${i}`)],
    "twins, new ids": [make(twin), make(twin, (i) => `new-${i}`)],
    "twins, all moved": [make(twin), make((i: number) => ({ ...twin(), hours: i }))],
    "one id, 3 calendars": one(3), "one id, 1 calendar": one(1),
  }
  const med = (v: number[]) => v.sort((a, b) => a - b)[Math.floor(v.length / 2)]!
  for (const name of Object.keys(S)) {
    const [before, after] = S[name], edited = indexTimetable(before, cals)
    const records: any[] = Array.from({ length: EDITS }, (_, i) => { const e = before[i * (N / EDITS)]; return { key: getClassMarkKey(e), class: copyClass(e, edited), hidden: true } })
    const read: number[] = [], findT: number[] = []; let found = 0
    for (let t = 0; t < 26; t++) {
      const a = performance.now(); const tt = indexTimetable(after, cals); const b = performance.now()
      const { notFound } = matchClassMarks(records, tt); const d = performance.now()
      found = EDITS - notFound.length; if (t >= 5) { read.push(b - a); findT.push(d - b) }
    }
    log(`${name}: found ${found}, read ${med(read).toFixed(1)} ms, find ${med(findT).toFixed(1)} ms (max ${Math.max(...findT).toFixed(1)})`)
  }
  log("DONE")
}
