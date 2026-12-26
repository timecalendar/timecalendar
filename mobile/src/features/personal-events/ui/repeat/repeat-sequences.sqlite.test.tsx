/** @jest-environment ./jest/node-environment.js */

import type { PersonalEventRow, StoredEvents } from "@/features/personal-events"
import i18n from "@/i18n"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { usePlatform } from "@/test-support/platform"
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
  router: { back: jest.fn(), canDismiss: jest.fn(), dismiss: jest.fn() },
  useFocusEffect: jest.fn(),
  Stack: jest.requireActual("@/test-support/stack-toolbar").mockStack,
}))

let database: NodeExpoDatabase

beforeAll(async () => {
  await i18n.changeLanguage("en")
  database = await migrateAppDatabase()
})
beforeEach(() => {
  clearAppDatabase(database)
  jest.clearAllMocks()
  turnSwitch(true)
  mockParams.mockReturnValue({ uid: BASKET.uid, day: "2026-10-29" })
})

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
  } = repeatOn(os)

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

  it.each<
    [string, (view: FormView) => Promise<unknown>, (view: FormView) => void]
  >([
    [
      "the date, then its series",
      async (view) => {
        await loseDate(view)
        await loseSeries(view)
      },
      showsNewEvent,
    ],
    ["the date and its series together", loseSeries, showsPicked],
    [
      "the date, which comes back",
      async (view) => {
        await loseDate(view)
        await arrives(view, [BASKET], [], CHANGED)
      },
      showsNewEvent,
    ],
    [
      "the date, which comes back, then its series",
      async (view) => {
        await loseDate(view)
        await arrives(view, [BASKET], [], CHANGED)
        await loseSeries(view)
      },
      showsNewEvent,
    ],
    [
      "the date, then its series, which comes back without it",
      async (view) => {
        await loseDate(view)
        await loseSeries(view)
        await arrives(view, [MADE_AGAIN], WITHOUT_THE_29TH, ALONE)
      },
      showsNewEvent,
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
    ],
    [
      "the two together, and an undo makes them again",
      async (view) => {
        await loseSeries(view)
        await allComesBack(view)
      },
      showsPicked,
    ],
    [
      "the two together, which come back as they were",
      async (view) => {
        await loseSeries(view)
        await arrives(view, [BASKET], [], CHANGED)
      },
      showsPicked,
    ],
    [
      "the two together, and the series comes back without it",
      async (view) => {
        await loseSeries(view)
        await loseDate(view)
      },
      showsNewEvent,
    ],
  ])("%s", async (_, run, shows) => {
    saveEvents({ rows: [BASKET], marks: [] })
    const view = await openForm()
    await pick(view, "day")
    await pickEnd(view, "times")
    await typeTimes(view, 4)
    await apply(view)
    showsPicked(view)
    await run(view)
    shows(view)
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
