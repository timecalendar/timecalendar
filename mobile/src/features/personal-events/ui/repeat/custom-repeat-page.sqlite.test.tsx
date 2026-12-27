/** @jest-environment ./jest/node-environment.js */

import { act, fireEvent, waitFor } from "@testing-library/react-native"
import { router, Stack } from "expo-router"
import {
  renderRouter,
  type RenderRouterResult,
  screen,
} from "expo-router/testing-library"
import {
  AccessibilityInfo,
  Alert,
  BackHandler,
  StyleSheet,
  Text,
} from "react-native"

import { inOnePiece } from "@/features/calendar/data"
import { onMovedDate } from "@/features/personal-events/data"
import {
  CustomRepeatScreen,
  PersonalEventFormLayout,
  PersonalEventFormScreen,
} from "@/features/personal-events/ui"
import { SETTINGS_KEYS } from "@/features/settings/prefs"
import i18n from "@/i18n"
import { setString } from "@/storage"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { usePlatform } from "@/test-support/platform"
import { pressTogether } from "@/test-support/press-together"
import {
  type FormView,
  messageOf,
  receive,
  repeatOn,
  tooLong,
  turnSwitch,
  WITHOUT_THE_29TH,
} from "@/test-support/repeat-form"
import { readContent } from "@/test-support/series-content"
import { insertPersonalEvent, saveEvents } from "@/test-support/task-database"
import { BASKET, ON_FRIDAY, otherRule } from "@/test-support/weekly-series"

// The page "Personnaliser" over the real form, with the real router and a real database.

jest.mock("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }))
jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.mock("expo-application", () => ({
  applicationId: "app.test",
  nativeApplicationVersion: "4.0.0",
  nativeBuildVersion: "1",
}))
const PHONE = { width: 412, height: 915, scale: 2, fontScale: 1 }
const mockWindow = jest.fn(() => PHONE)
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => mockWindow(),
}))
const mockBeforeSaving = jest.fn(() => Promise.resolve())
jest.mock("@/features/personal-events/form/hooks", () => {
  const actual = jest.requireActual<typeof import("../../form/hooks")>(
    "@/features/personal-events/form/hooks",
  )
  return {
    ...actual,
    useCreateEvent: () => {
      const real = actual.useCreateEvent()
      return {
        ...real,
        create: async (...event: Parameters<typeof real.create>) => {
          await mockBeforeSaving()
          return real.create(...event)
        },
      }
    },
  }
})
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

let database: NodeExpoDatabase
beforeAll(async () => {
  await i18n.changeLanguage("en")
  database = await migrateAppDatabase()
})
beforeEach(() => {
  clearAppDatabase(database)
  turnSwitch(true)
  // The days of the tests are those of Paris, wherever the phone is.
  setString(SETTINGS_KEYS.timezone, "Europe/Paris")
  mockWindow.mockReturnValue(PHONE)
  // Expo Router and expo-notifications say what a build does not have here.
  jest.spyOn(console, "warn").mockImplementation(() => undefined)
})

const routes = {
  _layout: () => <Stack screenOptions={{ headerShown: false }} />,
  index: () => <Text>home</Text>,
  details: () => <Text>details</Text>,
  // As in `src/app/personal-event-form/`.
  "personal-event-form/_layout": {
    default: PersonalEventFormLayout,
    unstable_settings: { anchor: "index" },
  },
  "personal-event-form/index": PersonalEventFormScreen,
  "personal-event-form/repeat": CustomRepeatScreen,
}

const FORM = "/personal-event-form"
const PAGE = `${FORM}/repeat`
/** A Thursday. */
const NEW_EVENT = `${FORM}?prefillDay=2030-10-17`
const TITLE = "personal-event-title-input"
const LINE = "personal-event-repeat"
const ID = "personal-event-custom-repeat"

/** `screen` is another object after each render. */
const view = () => screen as unknown as FormView
const press = (id: string) => fireEvent.press(screen.getByTestId(id))
const speak = (language: string) =>
  act(async () => void (await i18n.changeLanguage(language)))
let app: RenderRouterResult
const pathname = () => app.getPathname()
const go = (href: string) => act(async () => router.push(href as never))
const back = () => act(async () => router.back())

async function start(initialUrl = "/") {
  app = await renderRouter(routes, { initialUrl })
  // `renderRouter` stops the clock, and the form waits for a date that left.
  jest.useRealTimers()
}

async function openForm(href = NEW_EVENT) {
  await start()
  await go(href)
  await waitFor(() => screen.getByTestId(TITLE))
}

/** What the form says under the page that covers it. */
const underneath = (text: string) =>
  expect(
    screen.getByTestId(LINE, { includeHiddenElements: true }),
  ).toHaveTextContent(new RegExp(text, "u"))

/** The sheet itself, which holds the form and its page. */
const sheetOptions = () =>
  screen.container.queryAll(({ type }) => type === "RNSScreen")[1]?.props

/** The buttons of the iPhone's bar are not views: the bar says which one was pressed. */
async function pressInTheBar(label: string) {
  type Button = { accessibilityLabel?: string; buttonId: string }
  const [bar] = screen.container
    .queryAll(({ type }) => type === "RNSScreenStackHeaderConfig")
    .filter(({ props }) => props.headerRightBarButtonItems !== undefined)
  const buttons = bar?.props.headerRightBarButtonItems as Button[]
  const button = buttons.find((one) => one.accessibilityLabel === label)
  await fireEvent(bar!, "pressHeaderBarButtonItem", {
    nativeEvent: { buttonId: button?.buttonId },
  })
}

describe.each(["ios", "android"] as const)("on %s", (os) => {
  usePlatform(os)
  const isIos = os === "ios"
  const on = repeatOn(os)
  const says = (text: string) => on.says(view(), text)

  async function openPage() {
    await press(LINE)
    await press(isIos ? `${LINE}-custom` : `${LINE}-choices-more`)
    if (pathname() !== PAGE) return
    if (!isIos && screen.queryByTestId(`${ID}-days-room`)) await measureDays()
  }
  const measureDays = () =>
    fireEvent(screen.getByTestId(`${ID}-days-room`), "layout", {
      nativeEvent: { layout: { x: 0, y: 0, width: 392, height: 48 } },
    })
  const toggle = (day: number) =>
    press(isIos ? `${ID}-day-${day}` : `${ID}-days-${day}`)
  const isDayPicked = (day: number) => {
    const { accessibilityState } = screen.getByTestId(
      isIos ? `${ID}-day-${day}` : `${ID}-days-${day}`,
    ).props as {
      accessibilityState: { selected?: boolean; checked?: boolean }
    }
    return accessibilityState.checked ?? accessibilityState.selected
  }
  const pickUnit = async (unit: string) => {
    await press(`${ID}-unit`)
    await press(isIos ? `${ID}-unit-${unit}` : `menu-action-${unit}`)
    if (!isIos && unit === "week") await measureDays()
  }
  const step = (by: "increment" | "decrement") =>
    isIos
      ? fireEvent(screen.getByTestId(`${ID}-every`), "accessibilityAction", {
          nativeEvent: { actionName: by },
        })
      : press(`${ID}-every-${by === "increment" ? "increase" : "decrease"}`)
  /** What is on the page counts: at once on an iPhone, with "Appliquer" on Android. */
  const finish = () => (isIos ? back() : press(`${ID}-apply`))
  const summary = () =>
    screen.getByTestId(isIos ? `${ID}-rule-footer` : `${ID}-summary`)

  describe("the rule in words", () => {
    afterEach(() => speak("en"))

    it.each([
      {
        language: "en",
        title: isIos ? "Custom repeat" : "Custom",
        start: [
          "Every Thursday",
          "Next dates: Thu Oct 17, Thu Oct 24, Thu Oct 31",
        ],
        weeks: [
          "Every 2 weeks on Monday and Thursday",
          "Next dates: Thu Oct 17, Mon Oct 28, Thu Oct 31",
        ],
        days: [
          "Every 2 days",
          "Next dates: Thu Oct 17, Sat Oct 19, Mon Oct 21",
        ],
        months: [
          "Every 2 months on the 17th",
          "Next dates: Thu Oct 17 2030, Tue Dec 17 2030, Mon Feb 17 2031",
        ],
        years: [
          "Every 2 years on October 17",
          "Next dates: Thu Oct 17 2030, Sun Oct 17 2032, Tue Oct 17 2034",
        ],
      },
      {
        language: "fr",
        title: isIos ? "Répétition personnalisée" : "Personnaliser",
        start: [
          "Tous les jeudis",
          "Prochaines dates : jeu. 17 oct., jeu. 24 oct., jeu. 31 oct.",
        ],
        weeks: [
          "Toutes les 2 semaines, le lundi et le jeudi",
          "Prochaines dates : jeu. 17 oct., lun. 28 oct., jeu. 31 oct.",
        ],
        days: [
          "Tous les 2 jours",
          "Prochaines dates : jeu. 17 oct., sam. 19 oct., lun. 21 oct.",
        ],
        months: [
          "Tous les 2 mois, le 17",
          "Prochaines dates : jeu. 17 oct. 2030, mar. 17 déc. 2030, lun. 17 févr. 2031",
        ],
        years: [
          "Tous les 2 ans, le 17 octobre",
          "Prochaines dates : jeu. 17 oct. 2030, dim. 17 oct. 2032, mar. 17 oct. 2034",
        ],
      },
    ])("in $language", async ({ language, title, ...texts }) => {
      await speak(language)
      await openForm()
      await openPage()
      const reads = (lines: string[]) =>
        expect(summary()).toHaveTextContent(lines.join(""), { exact: true })
      const bars = screen.container
        .queryAll(({ type }) => type === "RNSScreenStackHeaderConfig")
        .map(({ props }) => props.title as unknown)
      expect(bars).toContain(title)
      reads(texts.start)
      await step("increment")
      await toggle(1)
      reads(texts.weeks)
      await pickUnit("day")
      reads(texts.days)
      await pickUnit("month")
      reads(texts.months)
      await pickUnit("year")
      reads(texts.years)
      expect(
        screen.queryByText(language === "fr" ? "Jours" : "Days"),
      ).toBeNull()
      // The days stayed while another unit was tried.
      await pickUnit("week")
      reads(texts.weeks)
    })

    it.each([
      [
        "en",
        ["day", "week", "month", "year"],
        ["days", "weeks", "months", "years"],
      ],
      [
        "fr",
        ["jour", "semaine", "mois", "an"],
        ["jours", "semaines", "mois", "ans"],
      ],
    ] as const)("the units in %s", async (language, one, many) => {
      await speak(language)
      await openForm()
      await openPage()
      const every = language === "fr" ? ["Tous les", "Toutes les"] : ["Every"]
      const units = ["day", "week", "month", "year"]
      const says = async (names: readonly string[], number: number) => {
        for (const [index, unit] of units.entries()) {
          await pickUnit(unit)
          if (isIos) {
            const name = screen.getByTestId(`${ID}-every`).props
              .accessibilityValue as { text: string }
            expect(name.text).toBe(`${number} ${names[index]}`)
          } else {
            const name = language === "fr" ? "Unité" : "Unit"
            expect(
              screen.getByRole("button", { name: `${name}, ${names[index]}` }),
            ).toBeOnTheScreen()
            const label = every[unit === "week" ? every.length - 1 : 0]
            expect(screen.getByTestId(`${ID}-every`)).toHaveProp(
              "accessibilityLabel",
              label,
            )
          }
        }
      }
      await says(one, 1)
      await step("increment")
      await says(many, 2)
    })

    it("says what is skipped, in both languages", async () => {
      await openForm(`${FORM}?prefillDay=2030-10-31`)
      await openPage()
      await pickUnit("month")
      expect(summary()).toHaveTextContent(
        /Months without a 31st are skipped\./u,
      )
      await speak("fr")
      expect(summary()).toHaveTextContent(/Les mois sans 31 sont ignorés\./u)
    })

    it("has its next dates also when the end is too far", async () => {
      await openForm()
      await on.pick(view(), "year")
      await on.pickEnd(view(), "times")
      await on.apply(view())
      await openPage()
      for (let count = 1; count < 20; count += 1) await step("increment")
      expect(summary()).toHaveTextContent(
        "Every 20 years on October 17Next dates: Thu Oct 17 2030, Mon Oct 17 2050, Fri Oct 17 2070",
        { exact: true },
      )
      // The form keeps that end, and says what is wrong with it.
      await finish()
      await on.openEnd(view())
      expect(screen.queryAllByText("Choose a smaller number.")).not.toEqual([])
    })

    it("says one next date, and the first of a month", async () => {
      await speak("fr")
      await openForm(`${FORM}?prefillDay=2030-11-01`)
      await on.pick(view(), "week")
      await on.pickEnd(view(), "times")
      await on.typeTimes(view(), 1)
      await on.apply(view())
      await openPage()
      expect(summary()).toHaveTextContent(/Prochaine date : ven\. 1er nov\.$/u)
      await speak("en")
      expect(summary()).toHaveTextContent(/Next date: Fri Nov 1$/u)
    })

    it.each([
      ["en", "No dates with this repeat. Change the days or the end."],
      ["fr", "Aucune date avec cette répétition. Changez les jours ou la fin."],
    ])("says when no date is left, in %s", async (language, none) => {
      // Its last date: only Thursday is before the end.
      const repeat = otherRule({ until: "2026-12-17" })
      saveEvents({ rows: [{ ...BASKET, repeat }], marks: [] })
      await openForm(`${FORM}?uid=${BASKET.uid}&day=2026-12-17`)
      await speak(language)
      await openPage()
      await toggle(5)
      expect(screen.queryByText(none)).toBeNull()
      await toggle(4)
      expect(screen.getByText(none)).toBeOnTheScreen()
      expect(screen.queryByText(/Next date|Prochaine/u)).toBeNull()
      // It is said on the form too, which refuses it.
      await finish()
      expect(screen.getAllByText(none)).not.toHaveLength(0)
    })
  })

  it("starts from the event: every week, on its day, and gives it back", async () => {
    await openForm()
    await openPage()
    expect(pathname()).toBe(PAGE)
    expect([1, 2, 3, 4, 5, 6, 7].filter(isDayPicked)).toEqual([4])
    await step("increment")
    await toggle(1)
    await finish()
    expect(pathname()).toBe(FORM)
    says("Every 2 weeks, Mon and Thu")
  })

  it("starts from the rule that is picked", async () => {
    await openForm()
    await on.pick(view(), "workdays")
    await openPage()
    expect([1, 2, 3, 4, 5, 6, 7].filter(isDayPicked)).toEqual([1, 2, 3, 4, 5])
    await toggle(5)
    await finish()
    says("Every week, Mon, Tue, Wed, and Thu")
  })

  it("keeps at least one day", async () => {
    await openForm()
    await openPage()
    await toggle(4)
    expect(isDayPicked(4)).toBe(true)
    await toggle(2)
    await toggle(4)
    expect([1, 2, 3, 4, 5, 6, 7].filter(isDayPicked)).toEqual([2])
    await toggle(2)
    expect(isDayPicked(2)).toBe(true)
  })

  it("stays between 1 and 99", async () => {
    await openForm()
    await openPage()
    const number = () =>
      isIos
        ? (
            screen.getByTestId(`${ID}-every`).props.accessibilityValue as {
              now: number
            }
          ).now
        : Number(screen.getByTestId(`${ID}-every`).props.value)
    if (isIos) await step("decrement")
    else expect(screen.getByTestId(`${ID}-every-decrease`)).toBeDisabled()
    expect(number()).toBe(1)
    if (isIos)
      for (let count = 0; count < 100; count += 1) await step("increment")
    else {
      const field = screen.getByTestId(`${ID}-every`)
      await fireEvent(field, "focus")
      await fireEvent.changeText(field, "150")
      expect(screen.getByTestId(`${ID}-every-increase`)).toBeDisabled()
    }
    expect(number()).toBe(99)
    await finish()
    says("Every 99 weeks on Thursday")
  })

  it("shows its rule in the list of the form", async () => {
    await openForm()
    await openPage()
    await toggle(1)
    await finish()
    await press(LINE)
    const custom = screen.getByTestId(
      isIos ? `${LINE}-custom` : `${LINE}-choices-more`,
    )
    if (isIos)
      expect(custom.props.accessibilityState).toMatchObject({ checked: true })
    else {
      expect(custom).toHaveProp(
        "accessibilityLabel",
        "Custom…, Every week, Mon and Thu",
      )
      for (const answer of screen.getAllByRole("radio"))
        expect(answer).not.toBeSelected()
    }
    // A line of the list takes its place.
    await press(on.optionId("month"))
    says("Every month on the 17th")
  })

  describe("the sheet", () => {
    it("cannot be pulled down once something is picked, from the page too", async () => {
      await openForm()
      if (isIos) expect(sheetOptions()?.gestureEnabled).not.toBe(false)
      await openPage()
      await step("increment")
      await finish()
      expect(sheetOptions()).toHaveProperty("gestureEnabled", false)
      await openPage()
      expect(sheetOptions()).toHaveProperty("gestureEnabled", false)
      await finish()
      await on.pick(view(), "never")
      if (isIos) expect(sheetOptions()?.gestureEnabled).not.toBe(false)
    })

    it("has no page over a form that saves", async () => {
      let finishSaving = () => {}
      const saving = new Promise<void>((resolve) => (finishSaving = resolve))
      mockBeforeSaving.mockReturnValueOnce(saving)
      await openForm()
      await fireEvent.changeText(screen.getByTestId(TITLE), "Basket")
      if (isIos) await pressInTheBar("Save")
      else await press("personal-event-save")
      await openPage()
      expect(pathname()).toBe(FORM)
      says("Never")
      await act(async () => finishSaving())
      await waitFor(() => expect(pathname()).toBe("/"))
    })

    it.each([
      ["the page", PAGE, FORM],
      ["another screen", "/details", "/details"],
    ])(
      "closes when it is saved, also with a link to %s meanwhile",
      async (_, link, shown) => {
        let finishSaving = () => {}
        const saving = new Promise<void>((resolve) => (finishSaving = resolve))
        mockBeforeSaving.mockReturnValueOnce(saving)
        await openForm()
        await on.pick(view(), "week")
        await fireEvent.changeText(screen.getByTestId(TITLE), "Basket")
        if (isIos) await pressInTheBar("Save")
        else await press("personal-event-save")
        await go(link)
        await waitFor(() => expect(pathname()).toBe(shown))
        expect(screen.queryByTestId(`${ID}-page`)).toBeNull()
        await act(async () => finishSaving())
        const isThere = { includeHiddenElements: true }
        await waitFor(() =>
          expect(screen.queryByTestId(TITLE, isThere)).toBeNull(),
        )
        expect(pathname()).toBe(link === PAGE ? "/" : link)
        expect(readContent().events).toHaveLength(1)
      },
    )

    it("closes as a whole when the event is saved", async () => {
      await openForm()
      await fireEvent.changeText(screen.getByTestId(TITLE), "Basket")
      await openPage()
      await finish()
      if (isIos) await pressInTheBar("Save")
      else await press("personal-event-save")
      await waitFor(() => expect(pathname()).toBe("/"))
      expect(screen.queryByTestId(TITLE)).toBeNull()
    })

    describe("with days that leave out the one of the start", () => {
      const saveForm = async () => {
        if (isIos) await pressInTheBar("Save")
        else await press("personal-event-save")
        await waitFor(() => expect(screen.queryByTestId(TITLE)).toBeNull())
      }

      it("adds the event on the first day of its rule", async () => {
        await openForm()
        await fireEvent.changeText(screen.getByTestId(TITLE), "Basket")
        await openPage()
        await toggle(1)
        await toggle(4)
        await finish()
        expect(
          screen.getByText("The first event will be on Mon, Oct 21, 2030."),
        ).toBeOnTheScreen()
        await saveForm()
        const [event, ...others] = readContent().events
        expect(others).toEqual([])
        expect(event?.repeat).toMatchObject({
          from: "2030-10-21",
          shift: 0,
          weekdays: null,
          until: null,
        })
        expect(event?.time.startsAt.toISOString()).toMatch(/^2030-10-21/u)
      })

      it("moves an event there, and the screens that show it follow", async () => {
        const moved = jest.fn()
        const stopListening = onMovedDate(moved)
        // A Tuesday.
        insertPersonalEvent("pers-1")
        await openForm(`${FORM}?uid=pers-1`)
        await openPage()
        await toggle(4)
        await toggle(2)
        await finish()
        await saveForm()
        stopListening()
        const [event] = readContent().events
        expect(event?.id).toBe("pers-1")
        const startsAt = new Date("2026-12-17T10:00:00.000Z")
        expect(event?.time.startsAt).toEqual(startsAt)
        expect(moved.mock.calls).toEqual([
          [
            expect.objectContaining({ uid: "pers-1" }),
            expect.objectContaining({ uid: "pers-1", startsAt }),
          ],
        ])
      })
    })

    it.each<[string, string[]]>([
      ["with the details under it", ["/details"]],
      ["alone, without details under it", []],
    ])("closes %s when the event is deleted", async (_, under) => {
      insertPersonalEvent("pers-1")
      await start()
      for (const href of under) await go(href)
      await go(`${FORM}?uid=pers-1&origin=event-details`)
      await waitFor(() => screen.getByTestId(TITLE))
      await openPage()
      await back()
      const alert = jest.spyOn(Alert, "alert").mockImplementation()
      await press("personal-event-delete")
      const answers = alert.mock.calls[0]?.[2] ?? []
      const yes = answers.find(({ style }) => style === "destructive")
      await new Promise((resolve) => setTimeout(resolve, 550))
      await act(async () => yes?.onPress?.())
      alert.mockRestore()
      await waitFor(() => expect(pathname()).toBe("/"))
    })

    it("has the form under a link to the page, which has nothing to show", async () => {
      await start(PAGE)
      await waitFor(() => screen.getByTestId(TITLE))
      await waitFor(() => expect(pathname()).toBe(FORM))
      expect(screen.queryByTestId(ID)).toBeNull()
    })

    it("opens the page by a link where the form has a repetition", async () => {
      await openForm()
      await on.pick(view(), "week")
      await go(PAGE)
      expect(pathname()).toBe(PAGE)
      expect(summary()).toHaveTextContent(/^Every Thursday/u)
    })

    it("has nothing to change on an iPhone while the event does not repeat", async () => {
      await openForm()
      await go(PAGE)
      expect(pathname()).toBe(isIos ? FORM : PAGE)
      if (!isIos) await press(`${ID}-apply`)
      says(isIos ? "Never" : "Every Thursday")
    })
  })

  describe("while another device writes", () => {
    const DATE = `${FORM}?uid=${BASKET.uid}&day=2026-10-29`
    beforeEach(() => saveEvents({ rows: [BASKET], marks: [] }))

    it("follows a new rule until the student touches it", async () => {
      await openForm(DATE)
      await openPage()
      const repeat = otherRule({ weekdays: [2, 4] })
      await receive([{ ...BASKET, repeat }])
      expect([1, 2, 3, 4, 5, 6, 7].filter(isDayPicked)).toEqual([2, 4])
      await toggle(5)
      await receive([{ ...BASKET, repeat: otherRule({ weekdays: [1, 4] }) }])
      expect([1, 2, 3, 4, 5, 6, 7].filter(isDayPicked)).toEqual([2, 4, 5])
    })

    it("closes when the date goes alone, and what is picked then is a new event's", async () => {
      await openForm(DATE)
      await openPage()
      await step("increment")
      await receive([BASKET], WITHOUT_THE_29TH)
      await tooLong()
      await waitFor(() => expect(pathname()).toBe(FORM))
      expect(messageOf(view())).toHaveTextContent(
        /no longer exists, but other dates/u,
      )
      says("Never")
      expect(screen.queryByTestId(on.optionId("week"))).toBeNull()

      await openPage()
      expect(pathname()).toBe(PAGE)
      expect(summary()).toHaveTextContent(/^Every Thursday/u)
      await finish()
      says("Every Thursday")
      on.endSays(view(), "Never")
    })

    it("closes under the screen that is over it, and that one stays", async () => {
      await openForm(DATE)
      await openPage()
      await step("increment")
      await go("/details")
      await receive([BASKET], WITHOUT_THE_29TH)
      await tooLong()
      expect(pathname()).toBe("/details")
      await back()
      expect(pathname()).toBe(FORM)
      says("Never")
    })

    it("stays when the date goes with its series", async () => {
      await openForm(DATE)
      await openPage()
      await step("increment")
      await receive([])
      await tooLong()
      expect(pathname()).toBe(PAGE)
      await toggle(1)
      await finish()
      says("Every 2 weeks, Mon and Thu")
    })

    it("closes when the event cannot repeat any more, and does not come back by itself", async () => {
      turnSwitch(false)
      saveEvents({ rows: [BASKET, ON_FRIDAY], marks: [] })
      await openForm(`${FORM}?uid=${ON_FRIDAY.uid}&day=2026-10-22`)
      await openPage()
      expect(pathname()).toBe(PAGE)
      const repeat = otherRule({ until: "2026-10-15" })
      await receive([{ ...BASKET, repeat }, ON_FRIDAY])
      await waitFor(() => expect(pathname()).toBe(FORM))
      expect(screen.queryByTestId(LINE)).toBeNull()
      await act(async () => turnSwitch(true))
      says("Never")
      expect(pathname()).toBe(FORM)
    })

    it("drops for good what was picked when the event cannot repeat any more", async () => {
      turnSwitch(false)
      saveEvents({ rows: [BASKET, ON_FRIDAY], marks: [] })
      await openForm(`${FORM}?uid=${ON_FRIDAY.uid}&day=2026-10-22`)
      await on.pick(view(), "twoWeeks")
      await on.pickEnd(view(), "times")
      await on.apply(view())
      expect(sheetOptions()).toHaveProperty("gestureEnabled", false)
      const repeat = otherRule({ until: "2026-10-15" })
      await receive([{ ...BASKET, repeat }, ON_FRIDAY])
      expect(screen.queryByTestId(LINE)).toBeNull()
      if (isIos) expect(sheetOptions()?.gestureEnabled).not.toBe(false)
      await act(async () => turnSwitch(true))
      says("Never")
      await on.pick(view(), "week")
      on.endSays(view(), "Never")
    })
  })
})

describe("on an iPhone", () => {
  usePlatform("ios")

  it("takes each choice at once, also the first one", async () => {
    await openForm()
    await press(LINE)
    await press(`${LINE}-custom`)
    underneath("Every Thursday")
    await press(`${ID}-day-1`)
    underneath("Every week, Mon and Thu")
    await press(`${ID}-unit`)
    await press(`${ID}-unit-month`)
    underneath("Every month on the 17th")
  })

  it("closes when the repetition that it shows is gone", async () => {
    saveEvents({ rows: [BASKET, ON_FRIDAY], marks: [] })
    await openForm(`${FORM}?uid=${ON_FRIDAY.uid}&day=2026-10-22`)
    await press(LINE)
    await press(`${LINE}-custom`)
    expect(pathname()).toBe(PAGE)
    const repeat = otherRule({ until: "2026-10-15" })
    await receive([{ ...BASKET, repeat }, ON_FRIDAY])
    await waitFor(() => expect(pathname()).toBe(FORM))
    repeatOn("ios").says(view(), "Never")
  })

  it.each([
    ["en", "Frequency", "Interval", "Days", "Thursday"],
    ["fr", "Fréquence", "Intervalle", "Jours", "Jeudi"],
  ])("names its lines in %s", async (language, unit, every, days, day) => {
    await speak(language)
    await openForm()
    await press(LINE)
    await press(`${LINE}-custom`)
    expect(screen.getByTestId(`${ID}-unit`)).toHaveTextContent(new RegExp(unit))
    expect(screen.getByTestId(`${ID}-every`)).toHaveProp(
      "accessibilityLabel",
      every,
    )
    expect(screen.getByRole("header", { name: days })).toBeOnTheScreen()
    expect(screen.getByTestId(`${ID}-day-4`)).toHaveTextContent(
      new RegExp(day, "iu"),
    )
    await speak("en")
  })

  it("tells the screen reader the rule and its dates when they change", async () => {
    const announce = jest.mocked(
      AccessibilityInfo.announceForAccessibilityWithOptions,
    )
    await openForm()
    await press(LINE)
    await press(`${LINE}-custom`)
    announce.mockClear()
    await press(`${ID}-day-1`)
    expect(announce.mock.calls.map(([text]) => text)).toEqual([
      `Every week on Monday and Thursday. Next dates: ${inOnePiece("Thu Oct 17")}, ${inOnePiece("Mon Oct 21")}, ${inOnePiece("Thu Oct 24")}`,
    ])
  })
})

describe("on Android", () => {
  usePlatform("android")
  const on = repeatOn("android")
  const openPage = async () => {
    await press(LINE)
    await press(`${LINE}-choices-more`)
  }
  type Listener = Parameters<typeof BackHandler.addEventListener>[1]
  let listeners: Listener[]
  beforeEach(() => {
    listeners = []
    jest.spyOn(BackHandler, "addEventListener").mockImplementation((_, one) => {
      listeners.push(one)
      return {
        remove: () => {
          listeners = listeners.filter((other) => other !== one)
        },
      }
    })
  })
  afterEach(() => jest.mocked(BackHandler.addEventListener).mockRestore())
  /** As the system does: the last one that listens answers first. */
  const goBack = () =>
    void listeners
      .toReversed()
      .some((listener) => listener({ type: "hardwareBackPress", timeStamp: 0 }))
  const pressBack = () => act(async () => goBack())
  /** What a finger on "Appliquer" calls, to press it before the page is drawn again. */
  const applyHandler = () => {
    const { onClick } = screen.getByTestId(`${ID}-apply`).props as {
      onClick: (event: object) => void
    }
    return () => onClick({})
  }

  it("closes the list, then leaves the form as it was without Apply", async () => {
    await openForm()
    await openPage()
    expect(screen.queryByTestId(`${LINE}-choices-week`)).toBeNull()
    await press(`${ID}-every-increase`)
    underneath("Never")
    await pressBack()
    expect(pathname()).toBe(FORM)
    on.says(view(), "Never")
    // What was tried there is gone.
    await openPage()
    expect(screen.getByTestId(`${ID}-summary`)).toHaveTextContent(
      /^Every Thursday/u,
    )
  })

  it("asks before Back drops the form, not on the page over it", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation()
    await openForm()
    await openPage()
    await press(`${ID}-apply`)
    await openPage()
    await pressBack()
    expect(alert).not.toHaveBeenCalled()
    expect(pathname()).toBe(FORM)
    await pressBack()
    expect(alert).toHaveBeenCalledTimes(1)
    expect(pathname()).toBe(FORM)
    alert.mockRestore()
  })

  it.each<[string, ("Back" | "Apply")[], string]>([
    ["Apply twice", ["Apply", "Apply"], "Every Thursday"],
    ["Back twice", ["Back", "Back"], "Never"],
    ["Back, then Apply", ["Back", "Apply"], "Never"],
    ["Apply, then Back", ["Apply", "Back"], "Every Thursday"],
  ])("closes only itself for %s at once", async (_, presses, repeats) => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation()
    await openForm()
    await fireEvent.changeText(screen.getByTestId(TITLE), "Basket")
    await openPage()
    const apply = applyHandler()
    await act(async () => {
      for (const press of presses) (press === "Back" ? goBack : apply)()
    })
    expect(pathname()).toBe(FORM)
    expect(screen.getByTestId(TITLE)).toHaveProp("value", "Basket")
    on.says(view(), repeats)
    expect(alert).not.toHaveBeenCalled()
    // The next one is for the form.
    await pressBack()
    expect(alert).toHaveBeenCalledTimes(1)
    alert.mockRestore()
  })

  it("applies the last taps, also before they are drawn", async () => {
    await openForm()
    await openPage()
    await fireEvent(screen.getByTestId(`${ID}-days-room`), "layout", {
      nativeEvent: { layout: { x: 0, y: 0, width: 392, height: 48 } },
    })
    const parts = ["every-increase", "days-1", "apply"]
    await pressTogether(
      ...parts.map((part) => screen.getByTestId(`${ID}-${part}`)),
    )
    expect(pathname()).toBe(FORM)
    on.says(view(), "Every 2 weeks, Mon and Thu")
  })

  it("applies nothing once the date changed", async () => {
    saveEvents({ rows: [BASKET], marks: [] })
    await openForm(`${FORM}?uid=${BASKET.uid}&day=2026-10-29`)
    await openPage()
    await press(`${ID}-every-increase`)
    const apply = applyHandler()
    await receive([BASKET], WITHOUT_THE_29TH)
    await tooLong()
    await act(async () => apply())
    expect(pathname()).toBe(FORM)
    on.says(view(), "Never")
  })

  it("leaves Back to the screen over it", async () => {
    await openForm()
    await openPage()
    await go("/details")
    await pressBack()
    expect(pathname()).toBe(PAGE)
  })

  it("applies the last number while the field is empty", async () => {
    await openForm()
    await openPage()
    const field = screen.getByTestId(`${ID}-every`)
    await fireEvent(field, "focus")
    await fireEvent.changeText(field, "3")
    await fireEvent.changeText(field, "")
    await press(`${ID}-apply`)
    on.says(view(), "Every 3 weeks on Thursday")
  })

  it("reads the rule again when it changes", async () => {
    await openForm()
    await openPage()
    expect(screen.getByTestId(`${ID}-summary`)).toHaveProp(
      "accessibilityLiveRegion",
      "polite",
    )
  })

  it.each([
    // The page has margins of 24 and the row enters them by 4 on each side.
    { width: 412, fontScale: 1, margin: undefined, unit: 140 },
    { width: 360, fontScale: 1, margin: -8, unit: 140 },
    { width: 360, fontScale: 2, margin: -8, unit: 280 },
  ])(
    "has room for its days and its unit at $width dp, text x$fontScale",
    async ({ width, fontScale, margin, unit }) => {
      mockWindow.mockReturnValue({ ...PHONE, width, fontScale })
      await openForm()
      await openPage()
      const styleAround = (id: string) =>
        StyleSheet.flatten(screen.getByTestId(id).parent?.props.style as object)
      expect(styleAround(`${ID}-days-room`)).toEqual(
        margin === undefined ? undefined : { marginHorizontal: margin },
      )
      const units = screen.container.queryAll(
        ({ props }) =>
          (StyleSheet.flatten(props.style as object) as { flexBasis?: number })
            ?.flexBasis === unit,
      )
      expect(units).toHaveLength(1)
      // With both, Yoga reads a width of 0 and the field never goes to a new line.
      expect(StyleSheet.flatten(units[0]?.props.style as object)).toMatchObject(
        { flexGrow: 1, flexShrink: 0 },
      )
    },
  )
})
