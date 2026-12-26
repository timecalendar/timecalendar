/** @jest-environment ./jest/node-environment.js */

import type { PersonalEventRow, StoredEvents } from "@/features/personal-events"
import i18n from "@/i18n"
import {
  clearAppDatabase,
  dump,
  migrateAppDatabase,
} from "@/test-support/app-database"
import { closeSheet } from "@/test-support/form-sheet"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { usePlatform } from "@/test-support/platform"
import { questionOn } from "@/test-support/question"
import {
  type FormView,
  messageOf,
  openForm,
  receive,
  repeatOn,
  tooLong,
  turnSwitch,
  WITHOUT_THE_29TH,
} from "@/test-support/repeat-form"
import { linesShown } from "@/test-support/series-requests"
import { saveEvents } from "@/test-support/task-database"
import {
  BASKET,
  ON_FRIDAY,
  otherRule,
  replaces,
} from "@/test-support/weekly-series"

// The date of the form and its series go away and come back, one after the other, on
// another device. The website plays the same nine in `repeatedDateSequences.test.tsx`: once
// the date was gone, the form never saves on an event that exists, and what happened to it
// counts, not only what is left. Every Thursday from 15 October to 17 December 2026; the
// form is the one of the 29th, made to repeat every day, four times.

jest.mock("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }))
jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.mock("expo-application", () => ({
  applicationId: "app.test",
  nativeApplicationVersion: "4.0.0",
  nativeBuildVersion: "1",
}))
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")
const mockParams = jest.fn((): object => ({}))
jest.mock("expo-router", () => ({
  useLocalSearchParams: () => mockParams(),
  router: { back: jest.fn() },
  useFocusEffect: jest.fn(),
  useNavigation: jest.requireActual("@/test-support/form-sheet")
    .mockUseNavigation,
  Stack: jest.requireActual("@/test-support/stack-toolbar").mockStack,
}))

let database: NodeExpoDatabase

beforeAll(async () => {
  await i18n.changeLanguage("en")
  database = await migrateAppDatabase()
})
beforeEach(() => {
  jest.useFakeTimers({
    now: new Date("2026-10-14T08:00:00Z"),
    advanceTimers: true,
    doNotFake: ["queueMicrotask", "nextTick"],
  })
  clearAppDatabase(database)
  jest.clearAllMocks()
  turnSwitch(true)
  mockParams.mockReturnValue({ uid: BASKET.uid, day: "2026-10-29" })
})

afterEach(() => jest.useRealTimers())

const ALONE = /This event no longer exists, but other dates are still there\./u
const GONE = /This event no longer exists\. Save it/u
const CHANGED = /This event has changed\. Open it again/u

/** An undo of its deletion gives the series another id. */
const MADE_AGAIN: PersonalEventRow = {
  ...BASKET,
  uid: "made-again",
  partOf: replaces("2026-10-15"),
}

describe.each(["ios", "android"] as const)("on %s", (os) => {
  usePlatform(os)
  const {
    pick,
    says,
    endSays,
    pickEnd,
    typeTimes,
    apply,
    endId,
    openChoices,
    optionId,
    save,
  } = repeatOn(os)
  const question = questionOn(os)
  beforeEach(question.forget)

  const arrives = async (
    view: FormView,
    rows: PersonalEventRow[],
    marks: StoredEvents["marks"],
    message: RegExp,
  ) => {
    await receive(rows, marks)
    await tooLong()
    expect(messageOf(view)).toHaveTextContent(message)
  }
  const loseDate = (view: FormView) =>
    arrives(view, [BASKET], WITHOUT_THE_29TH, ALONE)
  const loseSeries = (view: FormView) => arrives(view, [], [], GONE)
  const allComesBack = (view: FormView) =>
    arrives(view, [MADE_AGAIN], [], CHANGED)

  const showsNewEvent = (view: FormView) => {
    says(view, "Never")
    expect(view.queryByTestId("personal-event-repeat-end")).toBeNull()
  }
  const showsPicked = (view: FormView) => {
    says(view, "Every day")
    if (os === "android") endSays(view, "After 4 times")
    else
      expect(view.getByTestId(endId("count"))).toHaveAccessibilityValue({
        text: "4 times",
      })
  }

  type Sequence = [
    name: string,
    run: (view: FormView) => Promise<unknown>,
    shows: (view: FormView) => void,
    /** How many dates there are once it is saved. Null when nothing is written. */
    saved: number | null,
  ]
  const SEQUENCES: Sequence[] = [
    [
      "the date, then its series",
      async (view) => {
        await loseDate(view)
        await loseSeries(view)
      },
      showsNewEvent,
      1,
    ],
    ["the date and its series together", loseSeries, showsPicked, 4],
    [
      "the date, which comes back",
      async (view) => {
        await loseDate(view)
        await arrives(view, [BASKET], [], CHANGED)
      },
      showsNewEvent,
      null,
    ],
    [
      "the date, which comes back, then its series",
      async (view) => {
        await loseDate(view)
        await arrives(view, [BASKET], [], CHANGED)
        await loseSeries(view)
      },
      showsNewEvent,
      1,
    ],
    [
      "the date, then its series, which comes back without it",
      async (view) => {
        await loseDate(view)
        await loseSeries(view)
        await arrives(view, [MADE_AGAIN], WITHOUT_THE_29TH, ALONE)
      },
      showsNewEvent,
      10,
    ],
    [
      "the date, then its series, then all comes back",
      async (view) => {
        await loseDate(view)
        await loseSeries(view)
        await arrives(view, [MADE_AGAIN], WITHOUT_THE_29TH, ALONE)
        await allComesBack(view)
      },
      showsNewEvent,
      null,
    ],
    [
      "the two together, and an undo makes them again",
      async (view) => {
        await loseSeries(view)
        await allComesBack(view)
      },
      showsPicked,
      null,
    ],
    [
      "the two together, which come back as they were",
      async (view) => {
        await loseSeries(view)
        await arrives(view, [BASKET], [], CHANGED)
      },
      showsPicked,
      null,
    ],
    [
      "the two together, and the series comes back without it",
      async (view) => {
        await loseSeries(view)
        await loseDate(view)
      },
      showsNewEvent,
      10,
    ],
  ]

  const openPicked = async () => {
    saveEvents({ rows: [BASKET], marks: [] })
    const view = await openForm()
    await pick(view, "day")
    await pickEnd(view, "times")
    await typeTimes(view, 4)
    await apply(view)
    showsPicked(view)
    return view
  }

  it.each(SEQUENCES)("%s", async (_, run, shows, saved) => {
    const view = await openPicked()
    await run(view)
    shows(view)
    const before = dump(database)
    await save(view)
    expect(question.isAsked(view)).toBe(false)
    expect(closeSheet).toHaveBeenCalledTimes(saved === null ? 0 : 1)
    if (saved === null) return expect(dump(database)).toEqual(before)
    const dates = linesShown()
    expect(dates).toHaveLength(saved)
    expect(dates.filter((line) => line.startsWith("10-29"))).toHaveLength(1)
  })

  describe("under a question that waits", () => {
    /** It was about what is gone: its answer writes nothing. */
    const answerIsNotTaken = async (view: FormView) => {
      const before = dump(database)
      if (question.isAsked(view)) await question.answer(view)
      expect(question.isAsked(view)).toBe(false)
      expect(dump(database)).toEqual(before)
      expect(closeSheet).not.toHaveBeenCalled()
    }

    it.each(SEQUENCES)("Change: %s", async (_, run, shows) => {
      const view = await openPicked()
      await save(view)
      question.asks(view, "Change “Basketball”?")
      await run(view)
      await answerIsNotTaken(view)
      shows(view)
    })

    it.each(SEQUENCES)("Never: %s", async (_, run) => {
      saveEvents({ rows: [BASKET], marks: [] })
      const view = await openForm()
      await pick(view, "never")
      await save(view)
      question.asks(view, "Delete the following dates?")
      await run(view)
      await answerIsNotTaken(view)
      says(view, "Never")
    })
  })

  describe("a date that was moved, where another device stopped the series", () => {
    /** The practice of the 22nd, on Friday: the last thing that the series had. */
    const STOPPED = {
      ...BASKET,
      repeat: otherRule({ until: "2026-10-15" }),
    }
    const openFriday = async () => {
      mockParams.mockReturnValue({ uid: ON_FRIDAY.uid, day: "2026-10-22" })
      saveEvents({ rows: [BASKET, ON_FRIDAY], marks: [] })
      const view = await openForm()
      await receive([STOPPED, ON_FRIDAY])
      await pick(view, "day")
      await openChoices(view)
      return view
    }

    it("is gone, and its series is still there", async () => {
      const view = await openFriday()
      await arrives(view, [STOPPED], [], ALONE)
      if (os === "android")
        expect(view.queryByTestId(optionId("week"))).toBeNull()
      showsNewEvent(view)
    })

    it("still shows once an undo made it again under another id", async () => {
      const view = await openFriday()
      const again = { ...ON_FRIDAY, uid: "friday-again" }
      await arrives(view, [STOPPED, again], [], CHANGED)
    })
  })
})
