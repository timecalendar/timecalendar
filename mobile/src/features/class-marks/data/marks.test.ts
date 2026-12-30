/** @jest-environment ./jest/node-environment.js */

import { getIdOnlyMarkKey } from "@timecalendar/client-core/classes"
import { normalizeSubjectKey } from "@timecalendar/client-core/subjects"
import type { Fields } from "@timecalendar/client-core/sync"

import {
  classMarks,
  db,
  eq,
  personalEvents,
  userCalendars,
  writeStudentEdits,
  writeSyncOperations,
} from "@/db"
import { commitSync } from "@/features/calendar/data/sync/repository"
import { copyPresentClass } from "@/features/event-checklists/data/timetable"
import { EventChangedError } from "@/features/personal-events/data"
import {
  clearAppDatabase,
  dump,
  migrateAppDatabase,
} from "@/test-support/app-database"
import {
  examOfEvent,
  marksOfToday,
  readMarkTable,
  removeOldText,
  saveOldText,
} from "@/test-support/class-marks-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { changeEvent, deleteEvent } from "@/test-support/personal-event-edits"
import {
  classRow,
  insertCalendars,
  insertPersonalEvent,
} from "@/test-support/task-database"
import { BASKET_RULE } from "@/test-support/weekly-series"

import {
  hideClass,
  hideSubject,
  removeLostExam,
  setClassExam,
  setSubjectExam,
  showAgain,
} from "./actions"
import { getMarkBook, undoMarks } from "./store"

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")
jest.mock("@/db", () => {
  const actual = jest.requireActual<Record<string, () => void>>("@/db")
  return { ...actual, writeStudentEdits: jest.fn(actual.writeStudentEdits) }
})
jest.mock("@/features/event-checklists/data/timetable", () => {
  const actual = jest.requireActual<Record<string, () => void>>(
    "@/features/event-checklists/data/timetable",
  )
  return { ...actual, copyPresentClass: jest.fn(actual.copyPresentClass) }
})

let database: NodeExpoDatabase

beforeAll(async () => {
  database = await migrateAppDatabase()
})

const at = (day: number, hour = 6) =>
  new Date(Date.UTC(2026, 9, day, hour)).toISOString()

const ALGEBRA = classRow({ uid: "C-1", start: at(5) })
const LAW = classRow({ uid: "C-2", title: "Droit", start: at(6) })

beforeEach(async () => {
  clearAppDatabase(database)
  removeOldText()
  insertCalendars("cal-1")
  await commitSync([ALGEBRA, LAW])
})

const hidden = () => marksOfToday().uidHiddenEvents
const exams = () => marksOfToday().forcedUids

/** Two records of one class: marked, moved, then marked again under its new key. */
async function makeTwoRecords(): Promise<void> {
  setClassExam("C-1", "forced")
  const first = readMarkTable()[0]!
  await commitSync([{ ...ALGEBRA, startsAt: at(5, 9) }, LAW])
  const { class: saved } = first
  db.insert(classMarks)
    .values({
      ...first,
      key: "0".repeat(64),
      class: saved!.replace("T06:00:00Z", "T07:00:00Z"),
    })
    .run()
}

describe("a mark of a class", () => {
  it("goes into the record the class has", async () => {
    hideClass("C-1")
    await commitSync([{ ...ALGEBRA, startsAt: at(5, 9) }, LAW])
    setClassExam("C-1", "forced")
    expect(readMarkTable()).toHaveLength(1)
    expect(hidden()).toEqual(["C-1"])
    expect(exams()).toEqual(["C-1"])
  })

  it("makes one copy, whatever the student marked before", () => {
    setClassExam("C-1", "forced")
    jest.mocked(copyPresentClass).mockClear()
    setClassExam("C-2", "forced")
    expect(exams()).toEqual(["C-1", "C-2"])
    expect(copyPresentClass).toHaveBeenCalledTimes(1)
  })

  it("removed, never comes back from an older record", async () => {
    await makeTwoRecords()
    expect(exams()).toEqual(["C-1"])
    setClassExam("C-1", null)
    expect(exams()).toEqual([])
    expect(readMarkTable().map(({ exam }) => exam)).toEqual([null, null])
    // Whichever record is the closest the next day.
    for (const startsAt of [at(5, 6), at(5, 7), at(6, 6), at(20, 6)]) {
      await commitSync([{ ...ALGEBRA, startsAt }, LAW])
      expect(exams()).toEqual([])
    }
  })

  it("undone, gives every record what the class showed", async () => {
    await makeTwoRecords()
    const undo = setClassExam("C-1", "dismissed")
    expect(marksOfToday().dismissedUids).toEqual(["C-1"])
    undoMarks(undo)
    expect(exams()).toEqual(["C-1"])
    const hide = hideClass("C-1")
    undoMarks(hide)
    expect(hidden()).toEqual([])
    expect(exams()).toEqual(["C-1"])
  })

  it("fails out loud when no class and no event could ever find it", () => {
    expect(() => hideClass("é".repeat(300))).toThrow()
    expect(readMarkTable()).toEqual([])
  })
})

describe("an undo", () => {
  it("takes back one action, and keeps what was marked since", () => {
    hideClass("C-1")
    hideSubject("Droit")
    const undo = showAgain({
      classes: ["C-1"],
      subjects: [normalizeSubjectKey("Droit")],
    })
    expect(marksOfToday().namedHiddenEvents).toEqual([])
    setClassExam("C-2", "forced")
    undoMarks(undo)
    expect(marksOfToday()).toMatchObject({
      uidHiddenEvents: ["C-1"],
      namedHiddenEvents: ["Droit"],
      forcedUids: ["C-2"],
    })
  })

  it("of a mark on the subject gives back the mark its class had", () => {
    const key = normalizeSubjectKey("Droit")
    setClassExam("C-2", "dismissed")
    const undo = setSubjectExam(key, "forced", "C-2")
    expect(marksOfToday()).toMatchObject({
      dismissedUids: [],
      forcedSubjects: ["droit"],
    })
    undoMarks(undo)
    expect(marksOfToday()).toMatchObject({
      dismissedUids: ["C-2"],
      forcedSubjects: [],
    })
  })

  it("does nothing for an action that changed nothing", () => {
    expect(setClassExam("C-1", null)).toEqual([])
    expect(readMarkTable()).toEqual([])
    expect(() => undoMarks([])).not.toThrow()
  })
})

describe("a class that is not found", () => {
  const HOLIDAY = [classRow({ uid: "X", title: "Forum", start: at(5) }), LAW]

  it("hides nothing else, and is listed as it was", async () => {
    hideClass("C-1")
    setClassExam("C-1", "forced")
    await commitSync(HOLIDAY)
    expect(marksOfToday()).toMatchObject({
      uidHiddenEvents: [],
      forcedUids: [],
    })
    const { lostHides } = getMarkBook()
    expect(lostHides).toMatchObject([
      { savedClass: { title: "Algèbre TD", start: "2026-10-05T06:00:00Z" } },
    ])

    // Shown again from the list, and hidden again by the undo.
    const undo = showAgain({ lost: [lostHides[0]!.key] })
    expect(getMarkBook().lostHides).toEqual([])
    undoMarks(undo)
    expect(getMarkBook().lostHides).toHaveLength(1)
    await commitSync([ALGEBRA, LAW])
    expect(hidden()).toEqual(["C-1"])
    expect(exams()).toEqual(["C-1"])
  })

  it("is listed as an exam when it was marked, the first one first", async () => {
    setClassExam("C-2", "forced")
    setClassExam("C-1", "forced")
    await commitSync([])
    expect(getMarkBook().lostExams).toMatchObject([
      { savedClass: { title: "Algèbre TD", start: "2026-10-05T06:00:00Z" } },
      { savedClass: { title: "Droit", start: "2026-10-06T06:00:00Z" } },
    ])
  })

  it("is not listed as an exam when it was dismissed, or when it is hidden", async () => {
    setClassExam("C-1", "dismissed")
    setClassExam("C-2", "forced")
    hideClass("C-2")
    await commitSync([])
    expect(readMarkTable()).toHaveLength(2)
    expect(getMarkBook().lostExams).toEqual([])
    expect(getMarkBook().lostHides).toHaveLength(1)
  })

  it("is kept and not listed as an exam when only its id is known", () => {
    writeSyncOperations([
      {
        do: "put",
        kind: "classMark",
        record: getIdOnlyMarkKey("GONE")!,
        fields: { exam: "yes" },
      },
    ])
    expect(readMarkTable()).toMatchObject([
      { key: getIdOnlyMarkKey("GONE"), class: null, exam: "forced" },
    ])
    expect(getMarkBook().lostExams).toEqual([])
  })

  it.each([true, false])(
    "removed from the exams, keeps hidden = %s on its record, and an undo restores the mark",
    async (hidden) => {
      setClassExam("C-1", "forced")
      setClassExam("C-2", "forced")
      db.update(classMarks).set({ hidden }).run()
      await commitSync(HOLIDAY)
      const { key } = readMarkTable().find(
        ({ class: saved }) => saved?.includes("Algèbre TD") === true,
      )!
      const mark = () => readMarkTable().find((row) => row.key === key)

      const undo = removeLostExam(key)
      expect(mark()).toMatchObject({ exam: null, hidden })
      expect(getMarkBook().lostExams).toEqual([])
      undoMarks(undo)
      expect(mark()).toMatchObject({ exam: "forced", hidden })
      expect(getMarkBook().lostExams).toHaveLength(hidden ? 0 : 1)
      // The other class of the student kept its own mark all along.
      expect(exams()).toEqual(["C-2"])
    },
  )

  it("keeps its mark for a list that still shows it while the refresh ends", async () => {
    hideClass("C-1")
    await commitSync(HOLIDAY)
    // The rows of before are on screen until each list read again.
    expect(getMarkBook().hidden.uidHiddenEvents).toEqual(["C-1"])
  })

  it("keeps no id of the refresh before that, in a school that gives new ids each time", async () => {
    hideClass("C-1")
    for (const uid of ["C-10", "C-20", "C-30"])
      await commitSync([{ ...ALGEBRA, uid }, LAW])
    expect(getMarkBook().hidden.uidHiddenEvents.toSorted()).toEqual([
      "C-20",
      "C-30",
    ])
  })

  it("is not taken from another class that uses its id again", async () => {
    hideClass("C-1")
    await commitSync([
      classRow({ uid: "C-1", title: "Anglais", start: at(28) }),
      LAW,
    ])
    expect(getMarkBook().hidden.uidHiddenEvents).toEqual([])
  })
})

describe("a hidden subject", () => {
  it("hides every spelling of its title, and is listed once", async () => {
    await commitSync([
      ALGEBRA,
      LAW,
      classRow({ uid: "C-3", title: "DROIT ", start: at(7) }),
    ])
    hideSubject("Droit")
    expect(marksOfToday().namedHiddenEvents).toEqual(["DROIT", "Droit"])
    expect(getMarkBook().hiddenSubjects).toEqual([
      { key: "droit", title: "Droit" },
    ])
    showAgain({ subjects: [normalizeSubjectKey("Droit")] })
    expect(marksOfToday().namedHiddenEvents).toEqual([])
  })

  it("is shown again by its own key, which is not made a second time", () => {
    // The key of this key is the one of another subject.
    hideSubject("E\u200b\u0301conomie")
    showAgain({
      subjects: getMarkBook().hiddenSubjects.map(({ key }) => key),
    })
    expect(getMarkBook().hiddenSubjects).toEqual([])
  })

  it("stays hidden while the school shows none of its classes", async () => {
    hideSubject("Droit")
    await commitSync([ALGEBRA])
    expect(getMarkBook().hiddenSubjects).toHaveLength(1)
    await commitSync([ALGEBRA, { ...LAW, uid: "NEW" }])
    expect(getMarkBook().hidden.namedHiddenEvents).toEqual(["Droit"])
  })
})

describe("a personal event", () => {
  it("carries its mark through an edit, and takes it away with it", async () => {
    insertPersonalEvent("pers-1")
    setClassExam("pers-1", "forced")
    await changeEvent({ uid: "pers-1" }, { title: "Oral" })
    expect(examOfEvent("pers-1")).toBe("forced")
    expect(exams()).toEqual(["pers-1"])
    expect(db.select().from(personalEvents).all()).toHaveLength(1)

    await commitSync([LAW])
    expect(exams()).toEqual(["pers-1"])
    await deleteEvent({ uid: "pers-1" })
    expect(exams()).toEqual([])
    expect(readMarkTable()).toEqual([])
  })

  it("is marked and unmarked, with an undo", () => {
    insertPersonalEvent("pers-1")
    const undo = setClassExam("pers-1", "dismissed")
    expect(marksOfToday().dismissedUids).toEqual(["pers-1"])
    undoMarks(undo)
    expect(marksOfToday().dismissedUids).toEqual([])
  })

  describe("whose mark was taken away, with an undo", () => {
    const setElsewhere = (fields: Fields) =>
      writeSyncOperations([
        { do: "put", kind: "personalEvent", record: "pers-1", fields },
      ])
    const takeAway = () => {
      insertPersonalEvent("pers-1")
      setClassExam("pers-1", "forced")
      return setClassExam("pers-1", null)
    }

    it.each([
      ["taken away again", () => void setClassExam("pers-1", null), null],
      [
        "changed on another device",
        () => void setElsewhere({ exam: "dismissed" }),
        "dismissed",
      ],
    ])("plays it once: a mark %s stays so", (_, meanwhile, exam) => {
      const undo = takeAway()
      undoMarks(undo)
      expect(examOfEvent("pers-1")).toBe("forced")
      meanwhile()
      undoMarks(undo)
      expect(examOfEvent("pers-1")).toBe(exam)
    })

    it("plays it after a refusal, once the event does not repeat any more", () => {
      const undo = takeAway()
      setElsewhere({ repeat: BASKET_RULE })
      expect(() => undoMarks(undo)).toThrow(EventChangedError)
      expect(examOfEvent("pers-1")).toBeNull()
      setElsewhere({ repeat: null })
      undoMarks(undo)
      expect(examOfEvent("pers-1")).toBe("forced")
    })

    it.each(["personal_events", "subject_overrides"])(
      "plays it after a failure on %s, whole",
      (table) => {
        insertPersonalEvent("pers-1")
        setClassExam("pers-1", "dismissed")
        const undo = setSubjectExam(
          normalizeSubjectKey("Droit"),
          "forced",
          "pers-1",
        )
        expect(undo).toHaveLength(2)
        const before = dump(database)
        let failures = 0
        database.onExecute = (source) => {
          if (
            !new RegExp(`^(insert into|update) "${table}"`, "iu").test(source)
          )
            return
          failures += 1
          throw new Error("disk full")
        }
        expect(() => undoMarks(undo)).toThrow("disk full")
        database.onExecute = undefined
        expect(failures).toBe(1)
        expect(dump(database)).toEqual(before)
        undoMarks(undo)
        expect(marksOfToday()).toMatchObject({
          dismissedUids: ["pers-1"],
          forcedSubjects: [],
        })
      },
    )
  })
})

it("an id of two classes, hidden in the old app, hides none of them, also when one of them is left", async () => {
  insertCalendars("cal-2")
  const other = { ...LAW, uid: "C-1", userCalendarId: "cal-2" }
  await commitSync([ALGEBRA, LAW, other])
  saveOldText({ uidHiddenEvents: ["C-1"] })
  expect(hidden()).toEqual([])
  expect(getMarkBook().lostHides).toMatchObject([{ savedClass: null }])
  await commitSync([ALGEBRA, { ...other, uid: "C-3" }])
  // It could be the other one.
  expect(hidden()).toEqual([])
})

it("the copy given to an old mark is a repair, not an edit of the student", async () => {
  saveOldText({ uidHiddenEvents: ["LATER"] })
  marksOfToday()
  jest.mocked(writeStudentEdits).mockClear()
  await commitSync([ALGEBRA, LAW, classRow({ uid: "LATER", start: at(9) })])
  const [row] = readMarkTable()
  expect(row?.class).toContain("LATER")
  expect(
    jest.mocked(writeStudentEdits).mock.calls.flatMap(([edits]) => edits),
  ).toEqual([
    {
      do: "change",
      kind: "classMark",
      record: row?.key,
      fields: { class: expect.objectContaining({ uid: "LATER" }) },
      isRepair: true,
    },
  ])
  // Written once: the school moves the class, the copy stays.
  await commitSync([ALGEBRA, LAW, classRow({ uid: "LATER", start: at(10) })])
  expect(readMarkTable()).toEqual([row])
})

it("the marks of a removed calendar wait for it", async () => {
  hideClass("C-1")
  db.delete(userCalendars).where(eq(userCalendars.id, "cal-1")).run()
  await commitSync([])
  expect(hidden()).toEqual([])
  insertCalendars("cal-1")
  await commitSync([ALGEBRA, LAW])
  expect(hidden()).toEqual(["C-1"])
})

describe("a refresh between the question and the answer", () => {
  /** What the page showed when the student touched the button. */
  const SHOWN = {
    uid: "C-1",
    title: "Algèbre TD",
    start: at(5),
    calendarId: "cal-1",
  }
  const OTHER = classRow({ uid: "C-1", title: "Anglais", start: at(28) })

  it("marks the class that was shown, under its new id", async () => {
    await commitSync([{ ...ALGEBRA, uid: "NEW" }, OTHER])
    hideClass(SHOWN)
    setClassExam(SHOWN, "forced")
    expect(hidden()).toEqual(["NEW"])
    expect(exams()).toEqual(["NEW"])
  })

  it("marks nothing when that class is gone, and says so", async () => {
    await commitSync([OTHER, LAW])
    expect(() => hideClass(SHOWN)).toThrow()
    expect(() => setClassExam(SHOWN, "forced")).toThrow()
    expect(readMarkTable()).toEqual([])
  })

  it("never marks a class with another title that took the id and the start", async () => {
    const taken = classRow({ uid: "C-1", title: "Anglais", start: at(5) })
    await commitSync([{ ...ALGEBRA, uid: "NEW", location: "B12" }, taken])
    setClassExam("C-1", "forced")
    const before = readMarkTable()
    expect(() => hideClass(SHOWN)).toThrow()
    expect(() => setClassExam(SHOWN, "dismissed")).toThrow()
    setSubjectExam(normalizeSubjectKey("Algèbre TD"), "dismissed", SHOWN)
    expect(readMarkTable()).toEqual(before)
  })

  it("marks the subject, and leaves the mark of the class that took the id", async () => {
    await commitSync([OTHER, LAW])
    setClassExam("C-1", "forced")
    setSubjectExam(normalizeSubjectKey("Algèbre TD"), "dismissed", SHOWN)
    expect(marksOfToday()).toMatchObject({
      forcedUids: ["C-1"],
      dismissedSubjects: ["algèbre td"],
    })
  })
})

describe("a mark whose copy is damaged", () => {
  const OTHER = classRow({ uid: "C-1", title: "Anglais", start: at(28) })

  it.each([
    ["cannot be read", "{"],
    ["is not an object", "true"],
    ["has a wrong shape", `{"titleKey":{"toString":0},"start":"${at(5)}"}`],
  ])(
    "stays as it is, on no class, beside the others, when it %s",
    async (_, text) => {
      hideClass("C-1")
      db.update(classMarks).set({ class: text }).run()
      hideClass("C-2")
      await commitSync([OTHER, LAW])
      expect(hidden()).toEqual(["C-2"])
      expect(getMarkBook().lostHides).toMatchObject([{ savedClass: null }])
      expect(readMarkTable()).toContainEqual(
        expect.objectContaining({ class: text, hidden: true }),
      )
      // Its id is the one of another class now, which takes a mark of its own.
      hideClass("C-1")
      expect(hidden()).toEqual(["C-1", "C-2"])
      expect(readMarkTable()).toHaveLength(3)
    },
  )
})

it.each([
  ["nothing in it", {}],
  ["no id", { title: "Algèbre TD", start: at(5) }],
  ["a start that cannot be read", { uid: "C-1", start: "bad" }],
])("marking again repairs a copy with %s", async (_, copy) => {
  hideClass("C-1")
  setClassExam("C-1", "forced")
  db.update(classMarks)
    .set({ class: JSON.stringify(copy) })
    .run()
  await commitSync([ALGEBRA, LAW])
  hideClass("C-1")
  await commitSync([{ ...ALGEBRA, uid: "NEW" }, LAW])
  expect(hidden()).toEqual(["NEW"])
  expect(readMarkTable()).toHaveLength(1)
})

describe("a mark by id alone that comes from an account", () => {
  const putMark = (uid: string) =>
    writeSyncOperations([
      {
        do: "put",
        kind: "classMark",
        record: getIdOnlyMarkKey(uid)!,
        fields: { exam: "yes" },
      },
    ])

  it("finds the class that has this id, then follows it", async () => {
    putMark("LATER")
    expect(exams()).toEqual([])
    const later = classRow({ uid: "LATER", title: "Jury", start: at(9) })
    await commitSync([LAW, later])
    expect(exams()).toEqual(["LATER"])
    await commitSync([LAW, { ...later, uid: "NEW" }])
    expect(exams()).toEqual(["NEW"])
  })

  it("takes no copy while a calendar shows no class", async () => {
    insertCalendars("cal-2")
    putMark("C-1")
    await commitSync([ALGEBRA, LAW])
    // It shows meanwhile.
    expect(exams()).toEqual(["C-1"])
    expect(readMarkTable()).toMatchObject([{ class: null }])
    const other = classRow({
      uid: "C-1",
      title: "Anglais",
      start: at(28),
      calendarId: "cal-2",
    })
    await commitSync([{ ...ALGEBRA, uid: "NEW" }, LAW, other])
    expect(exams()).toEqual(["C-1"])
    expect(readMarkTable()[0]?.class).toContain("Anglais")
  })

  it("stays on the class that the student marks meanwhile", async () => {
    insertCalendars("cal-2")
    putMark("C-1")
    await commitSync([ALGEBRA, LAW])
    hideClass("C-1")
    const other = classRow({
      uid: "C-1",
      title: "Anglais",
      start: at(28),
      calendarId: "cal-2",
    })
    await commitSync([{ ...ALGEBRA, uid: "NEW" }, LAW, other])
    expect(hidden()).toEqual(["NEW"])
    expect(exams()).toEqual(["NEW"])
    expect(readMarkTable()).toHaveLength(1)
  })

  it("made on this phone takes its copy at once", async () => {
    insertCalendars("cal-2")
    saveOldText({ uidHiddenEvents: ["LATER"] })
    marksOfToday()
    await commitSync([classRow({ uid: "LATER" })])
    expect(readMarkTable()[0]?.class).toContain("LATER")
  })

  it("finds a class that is there already", () => {
    putMark("C-1")
    expect(exams()).toEqual(["C-1"])
  })

  it("scans calendar_events only once across commitSync and the trailing table-change tick", async () => {
    hideClass("C-1")
    // Ensure the marks store subscription is active and settled
    await new Promise((resolve) => setTimeout(resolve, 10))
    let postWriteScans = 0
    let counting = false
    const prev = database.onExecute
    database.onExecute = (source) => {
      if (source.startsWith('insert into "calendar_events"')) counting = true
      if (counting && source.includes('from "calendar_events"'))
        postWriteScans += 1
      prev?.(source)
    }
    try {
      await commitSync([
        ALGEBRA,
        LAW,
        classRow({ uid: "C-3", title: "Physique", start: at(7) }),
      ])
      await new Promise((resolve) => setTimeout(resolve, 10))
    } finally {
      database.onExecute = prev
    }
    expect(postWriteScans).toBe(1)
  })

  it("reuses the timetable loaded by saveMarks during cold start without a second scan", () => {
    putMark("UNMATCHED-ID")
    const dbMod = jest.requireActual<typeof import("@/db")>("@/db")
    let timetableScans = 0
    jest.isolateModules(() => {
      jest.doMock("@/db", () => dbMod)
      const freshStore = jest.requireActual<typeof import("./store")>("./store")
      database.onExecute = (source) => {
        if (
          source.includes('from "calendar_events"') &&
          source.includes("order by")
        )
          timetableScans += 1
      }
      freshStore.startClassMarks()
      database.onExecute = undefined
    })
    expect(timetableScans).toBe(1)
  })
})
