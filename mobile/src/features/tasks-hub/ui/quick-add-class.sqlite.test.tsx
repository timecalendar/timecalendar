/** @jest-environment ./jest/node-environment.js */

import { act, fireEvent, render, waitFor } from "@testing-library/react-native"
import { router } from "expo-router"

import { db, eq, userCalendars } from "@/db"
import { commitSync } from "@/features/calendar/data/sync/repository"
import { hideClass } from "@/features/class-marks/data"
import { saveTaskPositionsAtStart } from "@/features/event-checklists"
import { readTasks } from "@/features/event-checklists/data"
import * as replacedCalendars from "@/features/event-checklists/data/replaced-calendars"
import { GONE_AFTER_MS } from "@/features/personal-events/data"
import { saveSubjectOverride } from "@/features/subject-customization/data"
import i18n from "@/i18n"
import {
  clearAppDatabase,
  dump,
  migrateAppDatabase,
} from "@/test-support/app-database"
import {
  holdChanges,
  type NodeExpoDatabase,
} from "@/test-support/node-expo-sqlite"
import {
  classRow,
  insertCalendars,
  insertOldTask,
  readTaskRows,
  screensToFollow,
} from "@/test-support/task-database"

import { QuickAddTaskScreen } from "./quick-add-task-screen"

// The sheet of a task on the real database, when a refresh of the timetable changes the
// class that is picked. Schools give the id of a class to another one.

const mockParams = jest.fn((): object => ({}))
const mockZone = jest.fn(() => "Europe/Paris")
jest.mock("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }))
jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")
jest.mock("expo-router", () => ({
  router: { back: jest.fn() },
  Stack: jest.requireActual("@/test-support/stack-toolbar").mockStack,
  useFocusEffect: jest.fn(),
  useLocalSearchParams: () => mockParams(),
}))
jest.mock("@/features/settings/prefs", () => ({
  ...jest.requireActual<object>("@/features/settings/prefs"),
  useDisplayZone: () => mockZone(),
}))

type Row = ReturnType<typeof classRow>

const on = (day: number) => ({
  start: `2026-10-${day}T09:00:00.000Z`,
  end: `2026-10-${day}T10:00:00.000Z`,
})
const ALGEBRA = classRow({
  uid: "C-1",
  title: "Algebra",
  location: "A1",
  ...on(27),
})
const HISTORY = classRow({
  uid: "C-2",
  title: "History",
  location: "B2",
  ...on(28),
})
const moved = (row: Row, day: number): Row => {
  const { start: startsAt, end: endsAt } = on(day)
  return { ...row, startsAt, endsAt }
}
const EXCHANGED = [
  { ...ALGEBRA, uid: "C-2" },
  { ...HISTORY, uid: "C-1" },
]

let database: NodeExpoDatabase
beforeAll(async () => {
  await i18n.changeLanguage("en")
  database = await migrateAppDatabase()
})
beforeEach(async () => {
  jest.useFakeTimers({
    now: new Date("2026-10-26T08:00:00Z"),
    doNotFake: ["queueMicrotask", "nextTick", "setTimeout", "setImmediate"],
  })
  jest.clearAllMocks()
  mockZone.mockReturnValue("Europe/Paris")
  clearAppDatabase(database)
  insertCalendars("cal-1", "cal-2")
  await commitSync([ALGEBRA, HISTORY])
  insertOldTask("lost-1", "gone", 1, "Shoes")
  saveTaskPositionsAtStart()
})
afterEach(() => jest.useRealTimers())

const rowOf = (uid: string) => `task-add-event-${uid}`

async function open() {
  const view = await render(<QuickAddTaskScreen />)
  await waitFor(() => view.getByTestId(rowOf("C-1")))
  const button = () => view.getByTestId("toolbar-button-checkmark")
  const input = () => view.getByTestId("task-add-content-input")
  return {
    view,
    pick: (uid: string) => fireEvent.press(view.getByTestId(rowOf(uid))),
    type: (text: string) => fireEvent.changeText(input(), text),
    refresh: (rows: readonly Row[]) =>
      act(async () => {
        await commitSync(rows)
        await screensToFollow()
      }),
    save: () =>
      act(async () => {
        void fireEvent.press(button())
        await screensToFollow()
      }),
    /** "Save" is pressed before the sheet shows what the refresh brought. */
    saveDuring: async (rows: readonly Row[]) => {
      const pressed = button()
      await act(async () => {
        void commitSync(rows)
        void fireEvent.press(pressed)
        await screensToFollow()
      })
    },
    /** "Save" is pressed before the app hears of the refresh, as on a slow phone. */
    saveUntold: (rows: readonly Row[]) =>
      act(async () => {
        const tell = holdChanges()
        await commitSync(rows)
        void fireEvent.press(button())
        await screensToFollow()
        tell()
        await screensToFollow()
      }),
    /** The rows that are ticked: one at most. */
    ticked: () =>
      view
        .getAllByTestId(/^task-add-event-/u)
        .filter((row) => row.props.accessibilityState?.selected)
        .map((row) => String(row.props.testID)),
    /** Nothing can be saved until the student picks again. */
    waits: () => {
      expect(button()).toBeDisabled()
      expect(input()).toHaveProp("value", "Water")
    },
    notice: () => view.queryByTestId("task-add-error"),
  }
}

/** A class that is missing for that long never comes back by itself. */
const tooLong = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, GONE_AFTER_MS + 50))
  })

type Sheet = Awaited<ReturnType<typeof open>>

/** Pressed before the sheet shows the refresh: nothing is written, and the text stays. */
function expectRefused({ view, notice }: Sheet) {
  expect(router.back).not.toHaveBeenCalled()
  const texts = [...readTaskRows().values()].map(({ content }) => content)
  expect(texts).toEqual(["Shoes"])
  expect(view.getByTestId("task-add-content-input")).toHaveProp(
    "value",
    "Water",
  )
  expect(notice()).toHaveTextContent(
    "This event changed in the meantime. Your change was not saved.",
  )
}

/** Then the sheet still has the class, and the same button saves: no other press. */
async function expectSavedAtSecondPress(sheet: Sheet, uid: string) {
  expectRefused(sheet)
  expect(sheet.ticked()).toEqual([rowOf(uid)])
  await sheet.save()
  expect(router.back).toHaveBeenCalledTimes(1)
  expect(classWithTask()).toEqual([[uid, "Algebra", "found"]])
}

/** The class that shows the task "Water" today, with its id. */
const classWithTask = () =>
  readTasks().tasks.flatMap(({ item, savedClass, place }) =>
    item.content === "Water"
      ? [
          [
            item.eventUid,
            savedClass?.title,
            place === "notFound" ? place : "found",
          ],
        ]
      : [],
  )

describe.each<[string, { eventUid?: string; task?: string }]>([
  ["a new task", {}],
  ["a task that lost its class", { task: "lost-1" }],
  ["a new task on a class that was given", { eventUid: "C-1" }],
  [
    "a lost task on a class that was given",
    { task: "lost-1", eventUid: "C-1" },
  ],
])("%s", (_name, params) => {
  beforeEach(() => mockParams.mockReturnValue(params))

  /** Algebra is picked, by the student or by the page before, and the text is typed. */
  async function openOnAlgebra() {
    const sheet = await open()
    if (!params.eventUid) await sheet.pick("C-1")
    await sheet.type("Water")
    expect(sheet.ticked()).toEqual([rowOf("C-1")])
    return sheet
  }

  const FOUND: [string, Row[], string][] = [
    ["two classes exchange their ids", EXCHANGED, "C-2"],
    [
      "they are at the same hour",
      EXCHANGED.map((row) => moved(row, 27)),
      "C-2",
    ],
    [
      "every class has a new id",
      [
        { ...ALGEBRA, uid: "N-1" },
        { ...HISTORY, uid: "N-2" },
      ],
      "N-1",
    ],
    ["the class has a new room", [{ ...ALGEBRA, location: "Z9" }], "C-1"],
  ]

  it.each<[string, Row[], string]>([
    ...FOUND,
    ["nothing changes", [ALGEBRA, HISTORY], "C-1"],
  ])("follows its class when %s", async (_, rows, uid) => {
    const { refresh, save, ticked, notice } = await openOnAlgebra()
    await refresh(rows)
    expect(ticked()).toEqual([rowOf(uid)])
    await tooLong()
    expect(ticked()).toEqual([rowOf(uid)])
    expect(notice()).toBeNull()
    await save()
    expect(router.back).toHaveBeenCalledTimes(1)
    expect(classWithTask()).toEqual([[uid, "Algebra", "found"]])
  })

  it.each(
    FOUND.flatMap(([name, rows, uid]) =>
      (["saveDuring", "saveUntold"] as const).map((press) => ({
        name,
        rows,
        uid,
        press,
      })),
    ),
  )(
    "goes to its class at the second press when the first comes before the sheet shows that $name ($press)",
    async ({ rows, uid, press }) => {
      const sheet = await openOnAlgebra()
      await sheet[press](rows)
      await expectSavedAtSecondPress(sheet, uid)
    },
  )

  it.each(["saveDuring", "saveUntold"] as const)(
    "is saved at the first press when a refresh changes nothing (%s)",
    async (press) => {
      const sheet = await openOnAlgebra()
      await sheet[press]([HISTORY, ALGEBRA])
      expect(router.back).toHaveBeenCalledTimes(1)
      expect(classWithTask()).toEqual([["C-1", "Algebra", "found"]])
    },
  )

  const LOST: [string, Row[]][] = [
    ["another class has its id", [{ ...HISTORY, uid: "C-1" }]],
    [
      "its calendar has two others like it",
      ["C-7", "C-8"].map((uid) => ({ ...ALGEBRA, uid, location: uid })),
    ],
    [
      "two classes come with its id, and it is the second one",
      [{ ...HISTORY, uid: "C-1" }, ALGEBRA],
    ],
    [
      "only another calendar has it",
      [{ ...ALGEBRA, uid: "C-9", userCalendarId: "cal-2" }, HISTORY],
    ],
    ["it is at another hour", [moved(ALGEBRA, 29), HISTORY]],
    ["it has another title", [{ ...ALGEBRA, title: "Algebra 2" }, HISTORY]],
    [
      "it has a new id and a new room",
      [{ ...ALGEBRA, uid: "C-9", location: "Z9" }, HISTORY],
    ],
    [
      "it has a new id and a new room, and another one has its id and its hour",
      [
        { ...ALGEBRA, uid: "C-9", location: "Z9" },
        { ...moved(HISTORY, 27), uid: "C-1" },
      ],
    ],
  ]

  it.each(LOST)(
    "goes nowhere when the class is not there as the student saw it: %s",
    async (_, rows) => {
      const { refresh, pick, save, ticked, waits } = await openOnAlgebra()
      await refresh(rows)
      expect(ticked()).toEqual([])
      waits()
      await tooLong()
      waits()
      const before = dump(database)
      await save()
      expect(dump(database)).toEqual(before)

      const [again] = rows
      await pick(again!.uid)
      await save()
      expect(router.back).toHaveBeenCalledTimes(1)
      expect(classWithTask()).toEqual([[again!.uid, again!.title, "found"]])
    },
  )

  it.each(
    LOST.flatMap(([name, rows]) =>
      (["saveDuring", "saveUntold"] as const).map((press) => ({
        name,
        rows,
        press,
      })),
    ),
  )(
    "goes nowhere when it is saved before the sheet shows that $name ($press)",
    async ({ rows, press }) => {
      const sheet = await openOnAlgebra()
      await sheet[press](rows)
      expectRefused(sheet)
      expect(sheet.ticked()).toEqual([])
      sheet.waits()
    },
  )

  /** Another class, before the picked one in the list. */
  const ROOM_B2 = { uid: "B-1", location: "B2" }
  it.each<[string, Row]>([
    [
      "is cancelled",
      { ...ALGEBRA, fields: JSON.stringify({ canceled: true }) },
    ],
    ["is over", { ...ALGEBRA, endsAt: "2026-10-26T07:30:00.000Z" }],
  ])(
    "goes to no other class with its name and hour when it %s",
    async (_, row) => {
      const start = { startsAt: "2026-10-26T07:00:00.000Z" }
      const { refresh, pick, type, save, ticked, waits } = await openOnAlgebra()
      const today = { ...ALGEBRA, ...start, endsAt: "2026-10-26T10:00:00.000Z" }
      await refresh([today, HISTORY])
      await pick("C-1")
      await type("Water")
      await refresh([
        { ...row, ...start },
        { ...today, ...ROOM_B2 },
      ])
      expect(ticked()).toEqual([])
      waits()
      await tooLong()
      const before = dump(database)
      await save()
      expect(dump(database)).toEqual(before)
    },
  )

  it("goes to no other class with its name and hour when the list ends before it", async () => {
    const { refresh, save, ticked, waits } = await openOnAlgebra()
    const earlier = Array.from({ length: 79 }, (_, index) => ({
      ...HISTORY,
      uid: `E-${index}`,
      startsAt: new Date(Date.UTC(2026, 9, 26, 9, index)).toISOString(),
      endsAt: "2026-10-26T12:00:00.000Z",
    }))
    await refresh([...earlier, { ...ALGEBRA, ...ROOM_B2 }, ALGEBRA])
    if (params.eventUid) {
      // The class that the page before gave is always in the list.
      await save()
      expect(classWithTask()).toEqual([["C-1", "Algebra", "found"]])
      return
    }
    expect(ticked()).toEqual([])
    waits()
    const before = dump(database)
    await save()
    expect(dump(database)).toEqual(before)
  })

  it.each<[string, Row[]]>([
    ["another class", [{ ...HISTORY, uid: "C-1" }]],
    ["another hour", [moved(ALGEBRA, 29)]],
    ["another title", [{ ...ALGEBRA, title: "Algebra 2" }]],
    ["another calendar", [{ ...ALGEBRA, userCalendarId: "cal-2" }]],
  ])("says that the class changed when its row shows %s", async (_, rows) => {
    const { refresh, pick, notice } = await openOnAlgebra()
    await refresh(rows)
    expect(notice()).toHaveTextContent(
      "This event has changed. Open it again to continue.",
    )
    await pick("C-1")
    expect(notice()).toBeNull()
  })

  /** Two classes with the same name and hour. */
  const TWINS = [ALGEBRA, { ...ALGEBRA, uid: "C-3", location: "B2" }]
  const TWINS_EXCHANGED = [
    { ...ALGEBRA, uid: "C-3" },
    { ...ALGEBRA, uid: "C-1", location: "B2" },
  ]
  it.each<[string, Row[], string]>([
    ["exchange their ids", TWINS_EXCHANGED, "C-3"],
    [
      "both have a new id",
      TWINS.map((row, index) => ({ ...row, uid: `N-${index}` })).reverse(),
      "N-0",
    ],
  ])(
    "stays in its room when two classes with the same name and hour %s",
    async (_, rows, uid) => {
      await commitSync(TWINS)
      const { refresh, save, ticked } = await openOnAlgebra()
      await refresh(rows)
      expect(ticked()).toEqual([rowOf(uid)])
      await save()
      expect(classWithTask()).toEqual([[uid, "Algebra", "found"]])
    },
  )

  // The id that the class had at first is the one of another class by the second refresh.
  it.each(
    [
      {
        name: "gets a new id, then a new room while History takes its first id",
        before: [ALGEBRA, HISTORY],
        first: [{ ...ALGEBRA, uid: "C-9" }, HISTORY],
        second: [
          { ...ALGEBRA, uid: "C-9", location: "Z9" },
          { ...moved(HISTORY, 27), uid: "C-1" },
        ],
        uid: "C-9",
      },
      {
        name: "exchanges its id with one like it, then gets a new room",
        before: TWINS,
        first: TWINS_EXCHANGED,
        second: [
          { ...ALGEBRA, uid: "C-3", location: "Z9" },
          { ...ALGEBRA, uid: "C-1", location: "B2" },
        ],
        uid: "C-3",
      },
    ].flatMap((one) =>
      (["refresh", "saveDuring", "saveUntold"] as const).map((press) => ({
        ...one,
        press,
      })),
    ),
  )(
    "stays on its class when it $name ($press)",
    async ({ before, first, second, uid, press }) => {
      await commitSync(before)
      const sheet = await openOnAlgebra()
      await sheet.refresh(first)
      await sheet[press](second)
      if (press === "refresh") {
        expect(sheet.ticked()).toEqual([rowOf(uid)])
        await sheet.save()
        expect(router.back).toHaveBeenCalledTimes(1)
      } else await expectSavedAtSecondPress(sheet, uid)
      expect(readTasks().tasks).toContainEqual(
        expect.objectContaining({
          item: expect.objectContaining({ content: "Water", eventUid: uid }),
        }),
      )
      expect(classWithTask()).toEqual([[uid, "Algebra", "found"]])
    },
  )

  /** The same class in the other calendar, that comes first in the answer of the server. */
  const ELSEWHERE = { ...ALGEBRA, uid: "A-2", userCalendarId: "cal-2" }
  it.each(
    [
      {
        name: "gets a new room",
        isOn: false,
        rows: [ELSEWHERE, { ...ALGEBRA, location: "B2" }],
        uid: "C-1",
      },
      {
        name: "gets a new id like every class",
        isOn: false,
        rows: [
          { ...ELSEWHERE, uid: "N-2" },
          { ...ALGEBRA, uid: "N-1" },
        ],
        uid: "N-1",
      },
      {
        name: "gets a new id like every class",
        isOn: true,
        rows: [
          { ...ELSEWHERE, uid: "N-2" },
          { ...ALGEBRA, uid: "N-1" },
        ],
        uid: "N-1",
      },
      { name: "is gone", isOn: false, rows: [ELSEWHERE, HISTORY] },
      { name: "is gone", isOn: true, rows: [ELSEWHERE, HISTORY] },
    ].flatMap((one) =>
      (["refresh", "saveDuring", "saveUntold"] as const).map((press) => ({
        ...one,
        press,
      })),
    ),
  )(
    "never goes to the same class of another calendar (on: $isOn) when its own $name ($press)",
    async ({ isOn, rows, uid, press }) => {
      db.update(userCalendars)
        .set({ visible: isOn })
        .where(eq(userCalendars.id, "cal-2"))
        .run()
      await commitSync([ELSEWHERE, ALGEBRA])
      const sheet = await openOnAlgebra()
      expect(sheet.view.queryAllByTestId(rowOf("A-2"))).toHaveLength(
        isOn ? 1 : 0,
      )
      await sheet[press](rows)
      if (press !== "refresh") expectRefused(sheet)
      expect(sheet.ticked()).toEqual(uid ? [rowOf(uid)] : [])
      if (!uid) sheet.waits()
      await sheet.save()
      expect(classWithTask()).toEqual(uid ? [[uid, "Algebra", "found"]] : [])
    },
  )

  /** The same class again in the same room, that the student hid. */
  const HIDDEN = { ...ALGEBRA, uid: "A-2" }
  it.each(
    [
      {
        name: "gets a new room",
        rows: [HIDDEN, { ...ALGEBRA, location: "B2" }, HISTORY],
        isThere: true,
      },
      { name: "is gone", rows: [HIDDEN, HISTORY], isThere: false },
    ].flatMap((one) =>
      (["refresh", "saveDuring", "saveUntold"] as const).map((press) => ({
        ...one,
        press,
      })),
    ),
  )(
    "never goes to the same class that is hidden when the one that was picked $name ($press)",
    async ({ rows, isThere, press }) => {
      await commitSync([HIDDEN, ALGEBRA, HISTORY])
      hideClass("A-2")
      const sheet = await openOnAlgebra()
      await sheet[press](rows)
      if (press !== "refresh") expectRefused(sheet)
      expect(sheet.view.queryByTestId(rowOf("A-2"))).toBeNull()
      expect(sheet.ticked()).toEqual(isThere ? [rowOf("C-1")] : [])
      if (!isThere) {
        sheet.waits()
        await sheet.pick("C-2")
      }
      await sheet.save()
      expect(router.back).toHaveBeenCalledTimes(1)
      expect(classWithTask()).toEqual([
        isThere ? ["C-1", "Algebra", "found"] : ["C-2", "History", "found"],
      ])
    },
  )

  // Both are saved at the same instant: 20:00 on October 27 in Montréal, and all of the 28th.
  const EVENING = {
    ...ALGEBRA,
    startsAt: "2026-10-28T00:00:00.000Z",
    endsAt: "2026-10-28T01:00:00.000Z",
  }
  const ALL_DAY = {
    ...EVENING,
    allDay: true,
    endsAt: "2026-10-29T00:00:00.000Z",
  }
  it.each(
    [
      { name: "an evening class", picked: EVENING, other: ALL_DAY },
      { name: "an all-day class", picked: ALL_DAY, other: EVENING },
    ].flatMap((one) =>
      (["refresh", "saveDuring", "saveUntold"] as const).map((press) => ({
        ...one,
        press,
      })),
    ),
  )(
    "keeps $name apart from the other that starts at the same instant ($press)",
    async ({ picked, other, press }) => {
      mockZone.mockReturnValue("America/Toronto")
      await commitSync([{ ...other, uid: "A-2" }, picked])
      const sheet = await openOnAlgebra()
      await sheet.refresh([
        { ...other, uid: "N-2" },
        { ...picked, uid: "N-1" },
      ])
      expect(sheet.ticked()).toEqual([rowOf("N-1")])
      await sheet[press]([{ ...other, uid: "N-2" }])
      if (press !== "refresh") expectRefused(sheet)
      expect(sheet.ticked()).toEqual([])
      sheet.waits()
      await sheet.save()
      expect(classWithTask()).toEqual([])
    },
  )

  it.each(["refresh", "saveDuring", "saveUntold"] as const)(
    "goes to no class that takes its id and its hour after it moved (%s)",
    async (press) => {
      const { view, ...sheet } = await openOnAlgebra()
      await sheet.refresh([moved(ALGEBRA, 29), HISTORY])
      await sheet[press]([
        { ...moved(ALGEBRA, 29), uid: "C-9" },
        { ...moved(HISTORY, 27), uid: "C-1" },
      ])
      expect(sheet.ticked()).toEqual([])
      await sheet.save()
      expect(router.back).not.toHaveBeenCalled()
      expect(classWithTask()).toEqual([])
      sheet.waits()
      expect(view.getByTestId("task-add-error")).toBeOnTheScreen()
    },
  )

  it("goes to no class like it, that came between two sheets", async () => {
    const first = await openOnAlgebra()
    await first.view.unmount()
    await commitSync(TWINS)
    const { refresh, ticked, waits } = await openOnAlgebra()
    await refresh(TWINS.slice(1))
    expect(ticked()).toEqual([])
    waits()
  })

  it("can be picked when the first read of the whole timetable fails", async () => {
    await commitSync([HISTORY, ALGEBRA])
    const read = jest
      .spyOn(replacedCalendars, "readReplacedCalendars")
      .mockImplementation(() => {
        throw new Error("cannot read")
      })
    try {
      const { ticked } = await openOnAlgebra()
      expect(ticked()).toEqual([rowOf("C-1")])
    } finally {
      read.mockRestore()
    }
  })

  it("goes to a class that the school writes with spaces around its texts", async () => {
    await commitSync([{ ...ALGEBRA, title: " Algebra ", location: " A1 " }])
    const { save } = await openOnAlgebra()
    await save()
    expect(router.back).toHaveBeenCalledTimes(1)
    expect(classWithTask()).toEqual([
      ["C-1", expect.stringContaining("Algebra"), "found"],
    ])
  })

  it("follows a class that the student gave another name", async () => {
    await saveSubjectOverride({
      key: "algebra",
      rawTitle: "Algebra",
      customTitle: "Maths",
    })
    const sheet = await openOnAlgebra()
    expect(sheet.view.getByText("Maths")).toBeOnTheScreen()
    await sheet.refresh(EXCHANGED)
    expect(sheet.ticked()).toEqual([rowOf("C-2")])
    await sheet.saveDuring([ALGEBRA, HISTORY])
    await expectSavedAtSecondPress(sheet, "C-1")
  })

  it("goes to a class that has no title", async () => {
    const untitled = { ...ALGEBRA, title: "" }
    await commitSync([untitled, HISTORY])
    const { refresh, save, ticked } = await openOnAlgebra()
    await refresh([moved(HISTORY, 29), untitled])
    expect(ticked()).toEqual([rowOf("C-1")])
    await save()
    expect(router.back).toHaveBeenCalledTimes(1)
    expect(classWithTask()).toEqual([["C-1", "", "found"]])
  })
})
