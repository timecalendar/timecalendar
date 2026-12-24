/** @jest-environment ./jest/node-environment.js */

import { normalizeSubjectKey } from "@timecalendar/client-core/subjects"

import {
  classMarks,
  db,
  eq,
  personalEvents,
  userCalendars,
  writeStudentEdits,
} from "@/db"
import { commitSync } from "@/features/calendar/data/sync/repository"
import { copyPresentClass } from "@/features/event-checklists/data/timetable"
import { remove, upsert } from "@/features/personal-events/data"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import {
  examOfEvent,
  marksOfToday,
  readMarkTable,
  removeOldTexts,
  saveOldTexts,
} from "@/test-support/class-marks-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import {
  classRow,
  insertCalendars,
  insertPersonalEvent,
} from "@/test-support/task-database"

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
  removeOldTexts()
  insertCalendars("cal-1")
  await commitSync([ALGEBRA, LAW])
})

const hidden = () => marksOfToday().uidHiddenEvents
const exams = () => marksOfToday().forcedUids

/** Two records of one class: marked, moved, then marked again under its new key. */
async function makeTwoRecords(): Promise<void> {
  saveOldTexts({ forcedUids: ["C-1"] })
  marksOfToday()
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
    const undo = showAgain({ classes: ["C-1"], subjects: ["Droit"] })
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
    saveOldTexts({ forcedUids: ["GONE"] })
    marksOfToday()
    expect(readMarkTable()).toMatchObject([
      { classUid: "GONE", class: null, exam: "forced" },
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
    showAgain({ subjects: ["droit"] })
    expect(marksOfToday().namedHiddenEvents).toEqual([])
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
  const event = {
    uid: "pers-1",
    title: "Dentist",
    color: "#E91E63",
    startsAt: new Date(at(8)),
    endsAt: new Date(at(8, 7)),
    exportedAt: new Date(at(1)),
    location: undefined,
    description: undefined,
  }

  it("carries its mark through an edit, and takes it away with it", async () => {
    // Stored with blanks around its id, as the old app did.
    insertPersonalEvent(" pers-1 ")
    setClassExam("pers-1", "forced")
    await upsert({ ...event, title: "Oral" })
    expect(examOfEvent("pers-1")).toBe("forced")
    expect(exams()).toEqual(["pers-1"])
    expect(db.select().from(personalEvents).all()).toHaveLength(1)

    await commitSync([LAW])
    expect(exams()).toEqual(["pers-1"])
    await remove("pers-1")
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
})

it("the copy given to an old mark is a repair, not an edit of the student", async () => {
  saveOldTexts({ uidHiddenEvents: ["LATER"] })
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
