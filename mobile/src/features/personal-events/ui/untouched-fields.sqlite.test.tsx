/** @jest-environment ./jest/node-environment.js */

import { act, fireEvent } from "@testing-library/react-native"

import { db, personalEvents, writeSyncOperations } from "@/db"
import { SETTINGS_KEYS } from "@/features/settings/prefs"
import i18n from "@/i18n"
import { setString } from "@/storage"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import { closeSheet } from "@/test-support/form-sheet"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { usePlatform } from "@/test-support/platform"
import { questionOn, questionTakesAnswers } from "@/test-support/question"
import {
  type FormView,
  openForm,
  repeatOn,
  turnSwitch,
} from "@/test-support/repeat-form"
import { saveEvents, screensToFollow } from "@/test-support/task-database"
import { BASKET, DENTIST, ON_FRIDAY } from "@/test-support/weekly-series"

// The form of an event is open, and another device edits that event. What nobody typed is
// what the event has now, what was typed stays, and nothing changes in a field where the
// student is. The website tells the same stories in `untouchedFields.test.tsx`.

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
/** A picker that gives the moment of the test, and shows the one that it has. */
jest.mock("@/components/chrome/date-time-picker", () => {
  const { Text } = jest.requireActual("react-native")
  const { format } = jest.requireActual("date-fns")
  return {
    DateTimePicker: ({ value, ...props }: { value: Date }) => (
      <Text testID="dialog" {...props}>
        {format(value, "yyyy-MM-dd HH:mm")}
      </Text>
    ),
  }
})

/** Once for the file: it listens to the questions of the system. */
const question = questionOn("ios")
let database: NodeExpoDatabase
const OPEN = "open"
type Time = { startsAt: string; endsAt: string }

beforeAll(async () => {
  await i18n.changeLanguage("en")
  database = await migrateAppDatabase()
})
beforeEach(() => {
  clearAppDatabase(database)
  jest.clearAllMocks()
  turnSwitch(true)
  setString(SETTINGS_KEYS.timezone, "Europe/Paris")
})

const change = (fields: {
  title?: string
  color?: string
  location?: string
  description?: string
  time?: Time
}) =>
  act(async () => {
    writeSyncOperations([
      { do: "put", kind: "personalEvent", record: OPEN, fields },
    ])
    await screensToFollow()
  })
const stored = () => {
  const rows = db.select().from(personalEvents).all()
  return rows.find(({ uid }) => uid === OPEN)
}
const FIELDS = {
  title: "personal-event-title-input",
  location: "personal-event-location-input",
  description: "personal-event-description-input",
} as const
type Field = keyof typeof FIELDS
const input = (view: FormView, field: Field) => view.getByTestId(FIELDS[field])
const has = (view: FormView, field: Field, text: string) =>
  expect(input(view, field)).toHaveProp("value", text)
const type = (view: FormView, field: Field, text: string) =>
  fireEvent.changeText(input(view, field), text)
const START = "personal-event-start-picker"
const END = "personal-event-end-picker"

describe.each([
  // In the summer time of Paris.
  ["a date of a series", ON_FRIDAY, { uid: OPEN, day: "2026-10-22" }, "+02:00"],
  ["an event that shows once", DENTIST, { uid: OPEN }, "+01:00"],
] as const)("the open form of %s", (_name, row, params, offset) => {
  const day = row.startsAt.slice(0, 10)
  const at = (hour: string) => new Date(`${day}T${hour}:00${offset}`)
  const time: Time = {
    startsAt: at("14:00").toISOString(),
    endsAt: at("14:45").toISOString(),
  }
  const open = () => {
    saveEvents({ rows: [BASKET, { ...row, uid: OPEN }], marks: [] })
    mockParams.mockReturnValue(params)
    return openForm()
  }

  describe("on an iPhone", () => {
    usePlatform("ios")
    const { save, cancel } = repeatOn("ios")
    beforeEach(question.forget)
    const showsHours = (view: FormView, start: string, end: string) => {
      expect(view.getByTestId(START)).toHaveTextContent(`${day} ${start}`)
      expect(view.getByTestId(END)).toHaveTextContent(`${day} ${end}`)
    }

    it("shows the texts and the hours of now, and saves only what was typed", async () => {
      const view = await open()
      const now = {
        title: "Tournament",
        color: "#9C27B0",
        location: "Stadium",
        description: "Bring water",
      }
      await change({ ...now, time })
      has(view, "title", now.title)
      has(view, "location", now.location)
      has(view, "description", now.description)
      showsHours(view, "14:00", "14:45")
      expect(view.getByTestId("color-swatch-#9C27B0")).toBeSelected()

      await type(view, "location", "Pool")
      await questionTakesAnswers()
      await save(view)
      if (row.partOf) await question.answer(view, "this")
      expect(closeSheet).toHaveBeenCalledTimes(1)
      expect(stored()).toMatchObject({ ...now, location: "Pool", ...time })
    })

    it("closes without a question when nothing was typed", async () => {
      const view = await open()
      await change({ title: "Tournament", time })
      await cancel(view)
      expect(question.isAsked(view)).toBe(false)
      expect(closeSheet).toHaveBeenCalledTimes(1)
    })

    it("keeps what was typed, also when the event gets the same for a while", async () => {
      const view = await open()
      await type(view, "title", "Match")
      const picked = new Date(`${day}T23:00`)
      await fireEvent(view.getByTestId(END), "valueChange", {}, picked)
      await change({ title: "Match", location: "Stadium" })
      await change({ title: "Tournament", time })
      has(view, "title", "Match")
      has(view, "location", "Stadium")
      showsHours(view, "14:00", "23:00")
      await questionTakesAnswers()
      await save(view)
      expect(question.isAsked(view)).toBe(false)
      expect(stored()).toMatchObject({
        title: "Match",
        location: "Stadium",
        startsAt: time.startsAt,
        endsAt: at("23:00").toISOString(),
      })
    })

    it("saves a title that the event had for a while, before the question", async () => {
      const view = await open()
      await type(view, "title", "Match")
      await type(view, "location", "Pool")
      await change({ title: "Match" })
      await questionTakesAnswers()
      await save(view)
      if (row.partOf) {
        await change({ title: "Tournament" })
        await question.answer(view, "this")
      }
      expect(closeSheet).toHaveBeenCalledTimes(1)
      expect(stored()).toMatchObject({ title: "Match", location: "Pool" })
    })

    it("saves nothing, and asks nothing, when only spaces were typed", async () => {
      const view = await open()
      await type(view, "title", `${row.title} `)
      await type(view, "location", `${row.location ?? ""} `)
      await type(view, "description", " ")
      const now = {
        title: "Tournament",
        location: "Stadium",
        description: "Bring water",
      }
      await change({ ...now, time })
      await questionTakesAnswers()
      await save(view)
      expect(question.isAsked(view)).toBe(false)
      expect(closeSheet).toHaveBeenCalledTimes(1)
      expect(stored()).toMatchObject({ ...now, ...time })
    })

    it("saves nothing for one more space, once the event has another text", async () => {
      const view = await open()
      await type(view, "title", `${row.title} `)
      await type(view, "description", " ")
      const now = { title: "Tournament", description: "Bring water" }
      await change(now)
      await type(view, "title", `${row.title}  `)
      await type(view, "description", "  ")
      await questionTakesAnswers()
      await save(view)
      expect(question.isAsked(view)).toBe(false)
      expect(closeSheet).toHaveBeenCalledTimes(1)
      expect(stored()).toMatchObject(now)
    })

    it("asks nothing when the event has all that was typed, but for a space", async () => {
      const view = await open()
      await type(view, "title", `${row.title} `)
      await type(view, "location", "Pool")
      const now = { title: "Tournament", location: "Pool" }
      await change(now)
      await questionTakesAnswers()
      await save(view)
      expect(question.isAsked(view)).toBe(false)
      expect(closeSheet).toHaveBeenCalledTimes(1)
      expect(stored()).toMatchObject(now)
    })

    it("follows again once the text is typed back", async () => {
      const view = await open()
      await type(view, "title", "Match")
      await type(view, "title", row.title)
      await change({ title: "Tournament" })
      has(view, "title", "Tournament")
    })

    it("does not change a text where the student is", async () => {
      const view = await open()
      await fireEvent(input(view, "title"), "focus")
      await change({ title: "Tournament", location: "Stadium" })
      has(view, "title", row.title)
      has(view, "location", "Stadium")
      await fireEvent(input(view, "title"), "blur")
      has(view, "title", "Tournament")
    })

    it("leaves the title of elsewhere when the form is saved from the title", async () => {
      const view = await open()
      await fireEvent(input(view, "title"), "focus")
      await change({ title: "Tournament" })
      await questionTakesAnswers()
      await save(view)
      expect(closeSheet).toHaveBeenCalledTimes(1)
      expect(stored()?.title).toBe("Tournament")
    })
  })

  describe("on Android", () => {
    usePlatform("android")
    const dialog = (view: FormView) => view.getByTestId("dialog")
    const pills = (view: FormView) =>
      [START, END].map(
        (id) =>
          (
            view.getByTestId(`${id}-time`).props as {
              accessibilityLabel: string
            }
          ).accessibilityLabel,
      )

    it("does not change the hours while a dialog is open", async () => {
      const view = await open()
      const before = pills(view)
      await fireEvent.press(view.getByTestId(`${END}-time`))
      expect(dialog(view)).toBeOnTheScreen()
      await change({ location: "Stadium", time })
      has(view, "location", "Stadium")
      expect(pills(view)).toEqual(before)
      await fireEvent(dialog(view), "dismiss")
      expect(pills(view)).not.toEqual(before)
      expect(pills(view)[0]).toContain("14:00")
      expect(pills(view)[1]).toContain("14:45")
    })

    it("keeps the end that was picked meanwhile, and the start follows", async () => {
      const view = await open()
      await fireEvent.press(view.getByTestId(`${END}-time`))
      await change({ time })
      const picked = new Date(`${day}T23:00`)
      await fireEvent(dialog(view), "valueChange", {}, picked)
      expect(view.queryByTestId("dialog")).toBeNull()
      expect(pills(view)[0]).toContain("14:00")
      expect(pills(view)[1]).toContain("23:00")
    })
  })
})
