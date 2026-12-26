import "fake-indexeddb/auto"
import { Dexie } from "dexie"
import { afterEach, describe, expect, it, vi } from "vitest"
import { makeEventData, makeSynced } from "../testing/workspace"
import { LEGACY_STORAGE_KEY } from "./legacyWorkspace"
import { DATABASE_NAME } from "./localDatabase"
import type { ClassCopy } from "@timecalendar/client-core/classes"
import type { SubjectKey } from "@timecalendar/client-core/subjects"
import type { SaveSubjectInput } from "./workspaceEdits"
import {
  createMemoryBackend,
  type TableWrites,
  type WorkspaceBackend,
} from "./workspaceBackend"
import {
  keyOf,
  WORKSPACE_TABLES,
  type PersonalEventRow,
  type TaskRow,
  type WorkspaceTable,
} from "./workspaceRows"
import { dateOfTasks } from "./seriesEdits"
import { writeWorkspace } from "./workspaceWriter"

// Two tabs of this version and one of the version before, at random, with a
// block that is damaged or blocked and transactions that fail. After each step,
// the next visit must show the last confirmed edit of every field.

const env = import.meta.env as Record<string, string | undefined>
const STEPS = Number(env.VITE_RANDOM_STEPS ?? 120)
const SEEDS = (env.VITE_RANDOM_SEEDS ?? "1,2,3").split(",").map(Number)

type Tab = typeof import("./calendarStore")
/** What the student sees of a field, by "c1.name", "algo.note"… */
type Values = Record<string, unknown>

const CALENDARS = ["c1", "c2"]
const SUBJECTS = ["algo", "maths"]
const MARK = "ev-1"
/** A class of every refresh, which this version alone can hide. */
const HIDEABLE = makeEventData({ uid: "ev-hide", title: "Hideable" })
/** The fields of a personal event, by "event:<id>.title"… */
const EVENT_FIELDS = ["exists", "title", "color", "time", "location"]
/** The fields of a task, by "task:<id>.text"… */
const TASK_FIELDS = ["exists", "text", "done", "position", "owner"]
const CALENDAR_FIELDS = ["exists", "name", "color", "visible"]
const TEXTS = { title: "customTitle", note: "note", emoji: "emoji" } as const
type TextField = keyof typeof TEXTS

type OldSubject = Partial<Record<"rawTitle" | "customTitle" | "note", unknown>>
/** What the old version keeps in memory, and saves whole each time. */
const newBlock = () => ({
  calendars: CALENDARS.map((id) => ({
    id,
    token: `token-${id}`,
    name: `Name ${id}`,
    color: "#3B82F6" as unknown,
    visible: true,
    lastSyncedAt: undefined as string | undefined,
  })),
  subjects: Object.fromEntries(
    SUBJECTS.map((key) => [
      key,
      { rawTitle: key, customTitle: `Title ${key}` },
    ]),
  ) as Record<string, OldSubject & { emoji?: unknown }>,
  examOverrides: {
    forcedUids: [MARK],
    dismissedUids: [] as string[],
    forcedSubjects: ["algo"],
    dismissedSubjects: ["maths"],
  },
  eventCache: {} as Record<string, unknown>,
})

const randomOf = (seed: number) => {
  let state = seed
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return (state >>> 8) / 2 ** 24
  }
  return {
    chance: (probability: number) => next() < probability,
    pick: <T>(items: readonly T[]) => items[Math.floor(next() * items.length)]!,
  }
}

const originals = {
  put: Reflect.get(IDBObjectStore.prototype, "put"),
  getItem: Reflect.get(Storage.prototype, "getItem"),
}

/** Makes the next transactions of every tab fail in one way. */
function breakBrowser(way: string) {
  let puts = 0
  if (way === "blocked block")
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(function (
      this: Storage,
      key,
    ) {
      if (key === LEGACY_STORAGE_KEY)
        throw new DOMException("denied", "SecurityError")
      return originals.getItem.call(this, key)
    })
  if (["none", "blocked block"].includes(way)) return
  vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function (
    this: IDBObjectStore,
    ...args
  ) {
    puts += 1
    if (
      way === "full" ||
      (way === "no timetable" && this.name === "timetables")
    )
      throw new DOMException("full", "QuotaExceededError")
    const request = originals.put.apply(this, args)
    if (way === "aborted" && puts === 1) this.transaction.abort()
    if (way === "aborted later" && puts === 2)
      request.addEventListener("success", () => this.transaction.abort())
    if (way === "page closed" && puts === 1)
      window.dispatchEvent(new Event("pagehide"))
    return request
  })
}
const WAYS = [
  "full",
  "no timetable",
  "aborted",
  "aborted later",
  "page closed",
  "blocked block",
]

const ACTIONS =
  "new new new both old old race race refresh undo visit rollback damage".split(
    " ",
  )

const readRows = async () => {
  const db = await new Dexie(DATABASE_NAME).open()
  const rows = await db.transaction("r", WORKSPACE_TABLES, async () => {
    const all: [WorkspaceTable, object[]][] = []
    for (const table of WORKSPACE_TABLES)
      all.push([table, await db.table<object>(table).toArray()])
    return all
  })
  db.close()
  return new Map(rows)
}

/** As text: the values are compared by identity. */
const timeText = ({ start, end }: PersonalEventRow["time"]) =>
  `${start} to ${end}`

const eventValuesOf = (rows: readonly PersonalEventRow[]): Values =>
  Object.fromEntries(
    rows.flatMap((row) => {
      const values: Record<string, unknown> = {
        ...row,
        exists: true,
        time: timeText(row.time),
      }
      return EVENT_FIELDS.map((field) => [
        `event:${String(values.id)}.${field}`,
        values[field] ?? null,
      ])
    }),
  )

const taskValuesOf = (rows: readonly TaskRow[]): Values =>
  Object.fromEntries(
    rows.flatMap((row) => {
      const owner = JSON.stringify(row.owner)
      const values: Record<string, unknown> = { ...row, exists: true, owner }
      return TASK_FIELDS.map((field) => [
        `task:${row.id}.${field}`,
        values[field],
      ])
    }),
  )

/** What a removal leaves of an item. */
const goneValuesOf = (item: string, fields: readonly string[]): Values =>
  Object.fromEntries(fields.map((field) => [`${item}.${field}`, undefined]))

/** What a database shows, field by field. */
const valuesOf = (rows: Map<WorkspaceTable, object[]>): Values => {
  const values: Values = {}
  const items = (table: WorkspaceTable) =>
    (rows.get(table) ?? []) as Record<string, unknown>[]
  for (const id of CALENDARS) {
    const row = items("calendars").find(({ token }) => token === `token-${id}`)
    values[`${id}.exists`] = row !== undefined
    for (const field of ["name", "color", "visible"])
      values[`${id}.${field}`] = row?.[field]
  }
  for (const key of SUBJECTS) {
    const row = items("subjects").find((subject) => subject.key === key)
    for (const field of ["title", "note", "emoji", "exam", "hidden"])
      values[`${key}.${field}`] = row?.[field] ?? null
  }
  values["mark.exam"] =
    items("classMarks").find(({ uid }) => uid === MARK)?.exam ?? null
  values["class.hidden"] =
    items("classMarks").find(({ uid }) => uid === HIDEABLE.uid)?.hidden ?? null
  Object.assign(
    values,
    eventValuesOf((rows.get("personalEvents") ?? []) as PersonalEventRow[]),
    taskValuesOf((rows.get("tasks") ?? []) as TaskRow[]),
  )
  return values
}

type LastImport = {
  calendars: Record<string, object>
  subjects: Record<string, object>
  subjectExams: Record<string, string>
  marks: Record<string, string>
  edited?: string[]
}

/** What the last import read, field by field. */
const importedOf = (last: LastImport | undefined): Values => {
  const values: Values = { "mark.exam": last?.marks[MARK] }
  for (const id of CALENDARS)
    for (const [field, value] of Object.entries(
      last?.calendars[`token-${id}`] ?? {},
    ))
      values[`${id}.${field}`] = value
  for (const key of SUBJECTS) {
    values[`${key}.exam`] = last?.subjectExams[key]
    for (const [field, value] of Object.entries(last?.subjects[key] ?? {}))
      values[`${key}.${field}`] = value
  }
  return values
}

/** What the next visit would show, found on a copy. */
async function nextVisit() {
  const rows = await readRows()
  const copy: WorkspaceBackend = createMemoryBackend()
  const writes: TableWrites = new Map(
    [...rows].map(([table, all]) => [
      table,
      new Map(all.map((row) => [keyOf(table, row), row])),
    ]),
  )
  await copy.transaction((tables) => tables.save(writes))
  await writeWorkspace(copy, () => Promise.resolve())
  const after = new Map<WorkspaceTable, object[]>()
  for (const table of WORKSPACE_TABLES)
    after.set(table, await copy.transaction((tables) => tables.all(table)))
  return { saved: valuesOf(rows), shown: valuesOf(after), rows }
}

/** What a tab shows, field by field. */
const screenOf = (tab: Tab): Values => {
  const {
    calendars,
    subjects,
    examOverrides,
    hiddenSubjects,
    classMarks,
    personalEvents,
    tasks,
  } = tab.useWorkspaceStore.getState()
  const examOf = (key: string, forced: string[], dismissed: string[]) =>
    forced.includes(key)
      ? "forced"
      : dismissed.includes(key)
        ? "dismissed"
        : null
  const values: Values = {}
  for (const id of CALENDARS) {
    const calendar = calendars.find(({ token }) => token === `token-${id}`)
    values[`${id}.exists`] = calendar !== undefined
    values[`${id}.name`] = calendar?.name
    values[`${id}.color`] = calendar?.color
    values[`${id}.visible`] = calendar?.visible
  }
  for (const key of SUBJECTS) {
    for (const [field, name] of Object.entries(TEXTS))
      values[`${key}.${field}`] = subjects[key]?.[name] ?? null
    values[`${key}.exam`] = examOf(
      key,
      examOverrides.forcedSubjects,
      examOverrides.dismissedSubjects,
    )
    values[`${key}.hidden`] =
      hiddenSubjects.some((name) => name.key === key) || null
  }
  values["class.hidden"] =
    classMarks.find(({ uid }) => uid === HIDEABLE.uid)?.hidden ?? null
  values["mark.exam"] = examOf(
    MARK,
    examOverrides.forcedUids,
    examOverrides.dismissedUids,
  )
  return {
    ...values,
    ...eventValuesOf(personalEvents),
    ...taskValuesOf(tasks),
  }
}

type Random = ReturnType<typeof randomOf>

/** The old version edits one field: which one, and its new value. */
function editOld(
  { chance, pick }: Random,
  old: ReturnType<typeof newBlock>,
  serverNames: Record<string, string>,
  step: number,
): [string, unknown] {
  const kind = pick(["calendar", "subject", "exam", "mark"])
  if (kind === "calendar") {
    const calendar = pick(old.calendars)
    const field = pick(["name", "color", "visible"] as const)
    const value = {
      name: `Old ${step}`,
      color: pick(["#10B981", "#F59E0B", "#8B5CF6"]),
      visible: !calendar.visible,
    }[field]
    Object.assign(calendar, { [field]: value })
    if (field === "name") serverNames[calendar.id] = value as string
    return [`${calendar.id}.${field}`, value]
  }
  const mark = (key: string, suffix: "Uids" | "Subjects") => {
    const isForced = old.examOverrides[`forced${suffix}`].includes(key)
    const exam = isForced ? "dismissed" : "forced"
    for (const list of ["forced", "dismissed"] as const) {
      const others = old.examOverrides[`${list}${suffix}`].filter(
        (other) => other !== key,
      )
      old.examOverrides[`${list}${suffix}`] =
        list === exam ? [...others, key] : others
    }
    return exam
  }
  if (kind === "mark") return ["mark.exam", mark(MARK, "Uids")]
  const key = pick(SUBJECTS)
  if (kind === "exam") return [`${key}.exam`, mark(key, "Subjects")]
  const field = pick(["title", "note", "emoji"] as TextField[])
  // Without a title, the old version would remove the subject.
  const isCleared = field !== "title" && chance(0.25)
  const value = field === "emoji" ? pick(["💻", "📚", "🦄"]) : `Old ${step}`
  if (isCleared) delete old.subjects[key]![TEXTS[field]]
  else old.subjects[key]![TEXTS[field]] = value
  return [`${key}.${field}`, isCleared ? null : value]
}

const tabNames = new WeakMap<Tab, string>()
/** Two tabs never write the same text. */
const tabName = (tab: Tab) => {
  const name = tabNames.get(tab) ?? crypto.randomUUID()
  tabNames.set(tab, name)
  return name
}

type NewEdit = {
  changes: Values
  /** It adds an item, which an undo keeps when one field of it changed since. */
  isWhole?: boolean
  run: () => Promise<{ value: unknown; undo: () => Promise<void> } | null>
}

/** A tab adds, changes or removes a personal event. */
function editEvent({ pick }: Random, tab: Tab, step: number): NewEdit {
  const { workspaceActions } = tab
  const { personalEvents, tasks } = tab.useWorkspaceStore.getState()
  const start = Date.UTC(2026, 11, 1 + (step % 28), 9)
  const time = {
    startsAt: new Date(start),
    endsAt: new Date(start + 60 * 60_000),
  }
  const savedTime = {
    start: time.startsAt.toISOString(),
    end: time.endsAt.toISOString(),
  }
  const kind = pick(["add", "title", "time", "location", "clear", "remove"])
  if (personalEvents.length === 0 || (kind === "add" && step % 2 === 0)) {
    const fields = {
      title: `Event ${step}`,
      color: "#E91E63",
      location: "Gymnase",
    }
    const edit: NewEdit = {
      changes: {},
      isWhole: true,
      run: async () => {
        const saved = await workspaceActions.addPersonalEvent({
          ...fields,
          time,
          description: null,
        })
        // Its id is known once it is saved.
        if (saved)
          edit.changes = eventValuesOf([
            { id: saved.value, ...fields, time: savedTime },
          ])
        return saved
      },
    }
    return edit
  }
  const { id } = pick(personalEvents)
  if (kind === "remove" || kind === "add")
    return {
      // Its tasks go with it.
      changes: Object.assign(
        goneValuesOf(`event:${id}`, EVENT_FIELDS),
        ...tasks
          .filter(({ owner }) => owner === id)
          .map((task) => goneValuesOf(`task:${task.id}`, TASK_FIELDS)),
      ) as Values,
      run: () => workspaceActions.removePersonalEvent(id),
    }
  const change = {
    title: { title: `Title ${step}` },
    time: { time },
    location: { location: `Place ${step}` },
    clear: { location: null },
  }[kind]!
  const [[field, value]] = Object.entries(change) as [[string, unknown]]
  return {
    changes: {
      [`event:${id}.${field}`]: field === "time" ? timeText(savedTime) : value,
    },
    run: () => workspaceActions.changePersonalEvent(id, change),
  }
}

const readTasks = async () => (await readRows()).get("tasks") as TaskRow[]

/** A tab adds, changes, moves or removes a task of a class or of an event. */
function editTask({ pick }: Random, tab: Tab, text: string): NewEdit {
  const { workspaceActions } = tab
  const { personalEvents, tasks } = tab.useWorkspaceStore.getState()
  const kind = pick("add add text done move attach remove".split(" "))
  const personalId = pick([undefined, ...personalEvents.map(({ id }) => id)])
  const target = { ...HIDEABLE, ...(personalId && { personalId }) }
  /** Its place, and its id when it is new, are known once it is saved. */
  const reading = (
    changes: Values,
    run: NewEdit["run"],
    changesIn: (rows: TaskRow[]) => Values,
  ): NewEdit => {
    const edit: NewEdit = {
      changes,
      run: async () => {
        const saved = await run()
        if (saved) Object.assign(edit.changes, changesIn(await readTasks()))
        return saved
      },
    }
    return edit
  }
  const added = (rows: TaskRow[]) =>
    taskValuesOf(rows.filter((row) => row.text === text))
  if (tasks.length === 0 || kind === "add") {
    const edit = reading(
      {},
      () => workspaceActions.addTask(target, text),
      added,
    )
    return Object.assign(edit, { isWhole: true })
  }
  const row = pick(tasks)
  const { id, owner, done } = row
  if (kind === "remove")
    return {
      changes: goneValuesOf(`task:${id}`, TASK_FIELDS),
      run: () => workspaceActions.removeTask(id),
    }
  if (kind === "done")
    return {
      changes: { [`task:${id}.done`]: !done },
      run: () => workspaceActions.setTaskDone(id, !done),
    }
  if (kind === "text") {
    const shown = typeof owner === "string" ? { personalEvent: owner } : null
    const task = { ...row, owner: shown ?? { class: owner as ClassCopy } }
    const state = tab.useWorkspaceStore.getState()
    const on = shown && dateOfTasks(state, shown.personalEvent)
    return reading(
      { [`task:${id}.text`]: text },
      () => workspaceActions.saveTaskText(task, text, undefined, on),
      // Under a new id when the other tab removed it at the same time.
      (rows) => added(rows.filter((other) => other.id !== id)),
    )
  }
  const places = (rows: TaskRow[]) => {
    const before = taskValuesOf(tasks)
    const after = Object.entries(taskValuesOf(rows))
    const changed = after.filter(
      ([field, value]) =>
        /(position|owner)$/.test(field) &&
        field in before &&
        !Object.is(before[field], value),
    )
    return Object.fromEntries(changed)
  }
  if (kind === "attach")
    return reading({}, () => workspaceActions.attachTask(id, target), places)
  const list = typeof owner === "string" ? { personalId: owner } : {}
  const direction = pick(["down", "up"] as const)
  return reading(
    {},
    () => workspaceActions.moveTask({ ...HIDEABLE, ...list }, id, direction),
    places,
  )
}

/** An edit of a tab: what it changes, and how to make it. */
function editNew(
  random: Random,
  tab: Tab,
  serverNames: Record<string, string>,
  step: number,
): NewEdit {
  const { chance, pick } = random
  const { workspaceActions } = tab
  if (chance(0.25)) return editEvent(random, tab, step)
  if (chance(0.3)) return editTask(random, tab, `Task ${step} ${tabName(tab)}`)
  const { calendars } = tab.useWorkspaceStore.getState()
  const kind = pick(
    "calendar subject subject exam mark list hide hide show".split(" "),
  )
  const id = pick(CALENDARS)
  const calendar = calendars.find(({ token }) => token === `token-${id}`)
  if (kind === "list" && !calendar)
    return {
      changes: { [`${id}.exists`]: true, [`${id}.name`]: serverNames[id] },
      isWhole: true,
      run: () =>
        workspaceActions.addCalendar({
          token: `token-${id}`,
          name: serverNames[id]!,
        }),
    }
  // One calendar always stays, so that a page never starts without any.
  if (kind === "list" && calendar && id === "c2")
    return {
      changes: {
        "c2.exists": false,
        "c2.name": undefined,
        "c2.color": undefined,
        "c2.visible": undefined,
      },
      run: () => workspaceActions.removeCalendar(calendar.id),
    }
  if (kind === "calendar" && calendar) {
    const field = pick(["name", "color", "visible"] as const)
    if (field === "visible")
      return {
        changes: { [`${id}.visible`]: "toggled" },
        run: () => workspaceActions.toggleCalendar(calendar.id),
      }
    if (field === "color") {
      const color = pick(["#EF4444", "#84CC16", "#06B6D4"])
      return {
        changes: { [`${id}.color`]: color },
        run: () => workspaceActions.recolorCalendar(calendar.id, color),
      }
    }
    // The screen asks the server first.
    serverNames[id] = `New ${step}`
    return {
      changes: { [`${id}.name`]: serverNames[id] },
      run: () => workspaceActions.renameCalendar(calendar.id, serverNames[id]!),
    }
  }
  if (kind === "mark") {
    const isForced = chance(0.5)
    return {
      changes: { "mark.exam": isForced ? "forced" : null },
      run: () =>
        workspaceActions.setEventExamStatus(
          makeEventData({ uid: MARK }),
          isForced,
          "occurrence",
        ),
    }
  }
  if (kind === "hide" || kind === "show") {
    const isHidden = kind === "hide"
    const name = pick([...SUBJECTS, "class"])
    const event = { ...HIDEABLE, ...(name !== "class" && { title: name }) }
    const run = () => {
      if (isHidden)
        return workspaceActions.hideClass(
          event,
          name === "class" ? "occurrence" : "subject",
        )
      return name === "class"
        ? workspaceActions.showClass(event)
        : workspaceActions.showSubject(name as SubjectKey)
    }
    return { changes: { [`${name}.hidden`]: isHidden || null }, run }
  }
  const key = pick(SUBJECTS)
  if (chance(0.05))
    return {
      changes: Object.fromEntries(
        ["title", "note", "emoji", "exam"].map((f) => [`${key}.${f}`, null]),
      ),
      run: () =>
        workspaceActions.resetSubject(
          key as Parameters<typeof workspaceActions.resetSubject>[0],
        ),
    }
  const input: SaveSubjectInput = { rawTitle: key }
  if (kind === "exam") {
    const exam = pick(["forced", "dismissed", "auto"] as const)
    return {
      changes: { [`${key}.exam`]: exam === "auto" ? null : exam },
      run: () => workspaceActions.saveSubject({ ...input, examRule: exam }),
    }
  }
  const field = pick(["title", "note", "emoji"] as TextField[])
  const text = field === "emoji" ? pick(["🎓", "🧪", "📐"]) : `New ${step}`
  const value = chance(0.2) ? null : text
  return {
    changes: { [`${key}.${field}`]: value },
    run: () =>
      workspaceActions.saveSubject({ ...input, [TEXTS[field]]: value ?? "" }),
  }
}

/**
 * The values each field can have once these edits, made together, are saved.
 * None listed: any value is right.
 */
function expectedAfter(edits: NewEdit[], shown: Values) {
  const expected: Record<string, unknown[]> = {}
  for (const { changes } of edits)
    for (const [field, value] of Object.entries(changes)) {
      const others = expected[field]
      const isToggle = value === "toggled"
      // The order of two edits is not known, and two toggles cancel out.
      if (isToggle) expected[field] = [others ? shown[field] : !shown[field]]
      else expected[field] = [...(others ?? []), value]
    }
  // An added calendar takes a colour, and a removed one has no field left.
  for (const id of CALENDARS) {
    if (!expected[`${id}.exists`]) continue
    const isOneEdit = edits.length === 1 && expected[`${id}.exists`]![0]
    const free = isOneEdit ? ["color", "visible"] : CALENDAR_FIELDS
    if (isOneEdit || edits.length > 1)
      for (const field of free) expected[`${id}.${field}`] = []
  }
  // An event removed in one tab takes the tasks that it has at that time.
  const isEventRemoved = Object.entries(expected).some(
    ([field, values]) =>
      /^event:.*exists$/.test(field) && !values.every(Boolean),
  )
  if (edits.length > 1 && isEventRemoved)
    for (const [field, values] of Object.entries(expected))
      if (field.startsWith("task:")) values.push(undefined, shown[field])
  return expected
}

const writeBlock = (text: string) =>
  localStorage.setItem(LEGACY_STORAGE_KEY, text)
const tellTabs = () =>
  window.dispatchEvent(new StorageEvent("storage", { key: LEGACY_STORAGE_KEY }))
const pause = () => new Promise((resolve) => setTimeout(resolve, 5))

/** Damages the block, as a whole or in two fields. */
function damage(block: ReturnType<typeof newBlock>, isWhole: boolean) {
  const broken = structuredClone(block)
  broken.subjects.algo!.note = 17
  broken.calendars[0]!.color = "red"
  writeBlock(isWhole ? "{oops" : JSON.stringify(broken))
}

/** The tabs get the timetables at the same time, and must show them. */
async function refresh(
  tabs: Tab[],
  serverNames: Record<string, string>,
  step: number,
  log: string,
) {
  const date = new Date().toISOString()
  const results = CALENDARS.map((id) =>
    makeSynced(`token-${id}`, serverNames[id]!, [
      makeEventData({ title: `Refresh ${step}` }),
      HIDEABLE,
    ]),
  )
  await Promise.all(
    tabs.map((tab) => tab.workspaceActions.applySyncResults(results, date)),
  )
  for (const tab of tabs)
    await vi.waitFor(() => {
      const { eventCache } = tab.useWorkspaceStore.getState()
      expect(
        eventCache["token-c1"]?.events.map(({ title }) => title),
        log,
      ).toEqual([`Refresh ${step}`, "Hideable"])
    })
}

/** The old version sometimes saved just before the block was damaged. */
function editUnseen(
  { chance, pick }: Random,
  old: ReturnType<typeof newBlock>,
  step: number,
) {
  if (chance(0.5)) return null
  const note = `Old ${step}`
  const color = pick(["#10B981", "#F59E0B", "#8B5CF6"])
  old.subjects.algo!.note = note
  old.calendars[0]!.color = color
  return { note, color }
}

/** A page that cannot save says that its edits do not last. */
const isSaving = (tab: Tab) => {
  const { storage, status } = tab.useWorkspaceStore.getState()
  return storage === "saved" && status === "ready"
}

const saveNote = (tab: Tab, step: number) =>
  tab.workspaceActions.saveSubject({ rawTitle: "algo", note: `New ${step}` })

type Undo = {
  /** Resolves to false when it was not saved. */
  run: () => Promise<boolean>
  from: Values
  to: Values
  madeAt: number
  /** The fields that anything can have changed since the edit. */
  touched: Set<string>
}

/** The field has its value of before again, unless it changed since the edit. */
function expectedUndone(
  { from, to, touched }: Undo,
  truth: Values,
  before: Values,
) {
  const expected: Record<string, unknown[]> = {}
  for (const [field, value] of Object.entries(from))
    if ([truth[field], before[field]].includes(value))
      expected[field] = touched.has(field)
        ? [to[field], truth[field]]
        : [to[field]]
  return expected
}

/** Notes the fields that a later step can have changed. */
function touch(
  { touched }: Undo,
  allowed: Record<string, unknown[]>,
  truth: Values,
) {
  for (const [field, values] of Object.entries(allowed))
    if (values.length !== 1 || !Object.is(values[0], truth[field]))
      touched.add(field)
}

/** Undoes an edit of `tab`, which says so when it cannot. */
const undoIn = (tab: Tab, undo: () => Promise<void>) => async () => {
  const { failure } = tab.useWorkspaceStore.getState()
  await undo()
  return tab.useWorkspaceStore.getState().failure === failure
}

const firstOf = (values: Record<string, unknown[]>): Values =>
  Object.fromEntries(
    Object.entries(values).map(([field, [value]]) => [field, value]),
  )

function makeTabs() {
  const tabs: (Tab | null)[] = [null, null]
  const openTab = async (index: number) => {
    vi.resetModules()
    const tab = await import("./calendarStore")
    await tab.openWorkspace()
    tabs[index] = tab
  }
  const closeTab = async (index: number) => {
    await tabs[index]?.closeWorkspace()
    tabs[index] = null
  }
  return { tabs, openTab, closeTab }
}

/** The next visit and the open tabs show one of the values allowed. */
async function checkStep(
  tabs: (Tab | null)[],
  allowed: Record<string, unknown[]>,
  log: string,
) {
  const { shown } = await nextVisit()
  expect(Object.keys(allowed), log).toEqual(
    expect.arrayContaining(Object.keys(shown)),
  )
  for (const [field, values] of Object.entries(allowed)) {
    if (values.length === 0) continue
    expect(values, `${log}: ${field}`).toContainEqual(shown[field])
  }
  for (const tab of tabs) {
    if (tab?.useWorkspaceStore.getState().storage !== "saved") continue
    // A busy machine can take more than the second that it waits by default.
    await vi.waitFor(
      async () => {
        const { saved } = await nextVisit()
        expect(screenOf(tab), `${log}: screen`).toEqual(saved)
      },
      { timeout: 10_000 },
    )
  }
  return shown
}

const newCounts = () => ({
  edits: 0,
  refused: 0,
  undos: 0,
  old: 0,
  broken: 0,
  /** Of the edits: classes hidden, personal events and tasks edited. */
  hidden: 0,
  events: 0,
  tasks: 0,
})

function countSaved(counts: ReturnType<typeof newCounts>, saved: NewEdit[]) {
  counts.edits += saved.length
  for (const { changes } of saved) {
    const fields = Object.keys(changes)
    if (fields.some((field) => field.endsWith(".hidden") && changes[field]))
      counts.hidden += 1
    if (fields.some((field) => field.startsWith("event:"))) counts.events += 1
    if (fields.some((field) => field.startsWith("task:"))) counts.tasks += 1
  }
}

async function run(seed: number) {
  const random = randomOf(seed)
  const { chance, pick } = random
  const old = newBlock()
  /**
   * What the old version saved and nothing here had imported when the block was
   * damaged: it comes back with the block, unless it was edited here since.
   */
  let hidden: Record<string, unknown[]> = {}
  let isDamaged = chance(0.3)
  if (isDamaged) {
    damage(old, false)
    hidden["c1.color"] = [old.calendars[0]!.color]
  } else writeBlock(JSON.stringify(old))

  const { tabs, openTab, closeTab } = makeTabs()
  // One after the other: opened together, they would share one store.
  await openTab(0)
  await openTab(1)
  expect(tabs[0]!.useWorkspaceStore).not.toBe(tabs[1]!.useWorkspaceStore)

  let { saved: truth } = await nextVisit()
  /** What the server calls each calendar: a refresh brings it. */
  const serverNames: Record<string, string> = { c1: "Name c1", c2: "Name c2" }
  const counts = newCounts()

  let undo: Undo | null = null

  for (let step = 1; step <= STEPS; step += 1) {
    const { saved: before, shown, rows } = await nextVisit()
    const [meta] = rows.get("meta") as { value: LastImport }[]
    /** Nothing tells whether the block changed before an edit made here. */
    const isUnsure = !meta || (meta.value.edited?.length ?? 0) > 0
    const allowed: Record<string, unknown[]> = {}
    for (const [field, value] of Object.entries(truth)) allowed[field] = [value]
    /** The old version saves its whole block, which repairs it. */
    const saveOld = () => {
      writeBlock(JSON.stringify(old))
      Object.assign(allowed, hidden)
      hidden = {}
      isDamaged = false
    }

    const way = chance(0.3) ? pick(WAYS) : "none"
    if (way !== "none") counts.broken += 1
    const action = pick(ACTIONS)
    let log = `${step} ${action} (${way})`
    breakBrowser(way)

    if (action === "old" || action === "rollback") {
      if (action === "rollback") await Promise.all([closeTab(0), closeTab(1)])
      for (let i = pick([1, 1, 3]); i > 0; i -= 1) {
        const [field, value] = editOld(random, old, serverNames, step * 10 + i)
        counts.old += 1
        log += ` ${field}=${String(value)}`
        const isRemoved = field.startsWith("c2.") && !truth["c2.exists"]
        // A value it had at the last import does not look like an edit.
        const isBack = (importedOf(meta?.value)[field] ?? null) === value
        if (isRemoved) continue
        const others = [truth[field], before[field], ...(hidden[field] ?? [])]
        hidden[field] = isUnsure || isBack ? [value, ...others] : [value]
      }
      saveOld()
      tellTabs()
    } else if (action === "damage") {
      if (isDamaged) {
        saveOld()
        tellTabs()
      } else {
        const unseen = editUnseen(random, old, step)
        damage(old, chance(0.5))
        tellTabs()
        isDamaged = true
        const { shown: left } = await nextVisit()
        for (const [field, value] of Object.entries(truth)) {
          if (Object.is(left[field], value)) continue
          hidden[field] = [value]
          allowed[field] = [value, before[field]]
        }
        if (unseen) {
          const others = isUnsure ? [truth["algo.note"]] : []
          hidden["algo.note"] = [unseen.note, ...others]
          hidden["c1.color"] = [unseen.color, truth["c1.color"]]
        }
      }
    } else if (action === "visit") {
      const index = pick([0, 1])
      await closeTab(index)
      await openTab(index)
    } else if (action === "race") {
      // The old version saved, and this tab edits before it hears of it.
      const tab = pick(tabs)
      old.subjects.algo!.note = `Old ${step}`
      saveOld()
      const result = tab && isSaving(tab) && (await saveNote(tab, step))
      log += result ? " saved" : " refused"
      tellTabs()
      allowed["algo.note"] = result
        ? [`New ${step}`]
        : [`Old ${step}`, ...(isUnsure ? [truth["algo.note"]] : [])]
    } else if (action === "undo") {
      if (undo) {
        const isSaved = await undo.run()
        log += isSaved ? " saved" : " refused"
        if (isSaved) {
          counts.undos += 1
          const undone = expectedUndone(undo, truth, before)
          Object.assign(allowed, undone)
          for (const [field, values] of Object.entries(undone))
            hidden[field]?.push(...values)
        }
        undo = null
      }
    } else {
      const chosen = action === "both" ? [0, 1] : [pick([0, 1])]
      const working = chosen.flatMap((index) => {
        const tab = tabs[index]
        return tab && isSaving(tab) ? [tab] : []
      })
      if (action === "refresh") {
        await refresh(working, serverNames, step, `seed ${seed}, ${log}`)
        for (const id of CALENDARS)
          if (truth[`${id}.exists`]) {
            const name = `${id}.name`
            allowed[name] = [truth[name], serverNames[id]]
            if (hidden[name]) hidden[name].push(...allowed[name])
          }
      } else {
        const edits = working.map((tab) =>
          editNew(random, tab, serverNames, step),
        )
        const results = await Promise.all(edits.map((edit) => edit.run()))
        const saved = edits.filter((_, index) => results[index])
        for (const [index, { changes }] of edits.entries())
          log += ` ${JSON.stringify(changes)} ${results[index] ? "saved" : "refused"}`
        counts.refused += edits.length - saved.length
        countSaved(counts, saved)
        const expected = expectedAfter(saved, shown)
        Object.assign(allowed, expected)
        for (const [field, values] of Object.entries(expected)) {
          // Choosing the value that is already there changes nothing.
          if (values.includes(truth[field])) hidden[field]?.push(...values)
          else delete hidden[field]
        }
        const [result] = results
        if (result && edits.length === 1 && !saved[0]!.isWhole)
          undo = {
            run: undoIn(working[0]!, result.undo),
            to: shown,
            from: firstOf(expected),
            madeAt: step,
            touched: new Set(Object.keys(hidden)),
          }
      }
    }

    // Lets what the old version saved arrive while the browser is still broken.
    await pause()
    for (const tab of tabs) await tab?.openWorkspace()
    vi.restoreAllMocks()
    vi.spyOn(console, "error").mockReturnValue()
    for (const index of [0, 1]) if (!tabs[index]) await openTab(index)

    const next = await checkStep(tabs, allowed, `seed ${seed}, ${log}`)
    if (undo && undo.madeAt < step) touch(undo, allowed, truth)
    truth = next
  }
  await Promise.all([closeTab(0), closeTab(1)])
  return counts
}

afterEach(async () => {
  vi.restoreAllMocks()
  localStorage.clear()
  await Dexie.delete(DATABASE_NAME)
})

describe("random edits in two tabs and the old version", () => {
  it.each(SEEDS)(
    "never lose a confirmed edit: seed %i",
    async (seed) => {
      vi.spyOn(console, "error").mockReturnValue()
      const counts = await run(seed)
      expect(counts.edits).toBeGreaterThan(STEPS / 5)
      // Both in the same run: neither disturbs the other.
      expect(counts.hidden).toBeGreaterThan(0)
      expect(counts.events).toBeGreaterThan(0)
      expect(counts.tasks).toBeGreaterThan(0)
      if (env.VITE_RANDOM_STEPS) console.info(seed, STEPS, counts)
    },
    STEPS * 500,
  )
})
