import {
  act,
  fireEvent,
  render,
  type RenderResult,
  waitFor,
  within,
} from "@testing-library/react-native"
import { REFUSED, STATES } from "@timecalendar/client-core/sync/testing"
import { fromZonedTime } from "date-fns-tz"
import { router, useLocalSearchParams } from "expo-router"
import { Alert, BackHandler, StyleSheet } from "react-native"

import { haptics } from "@/design"
import {
  type DateOfForm,
  type PersonalEvent,
  toDateOnScreen,
} from "@/features/personal-events/data"
import {
  type PersonalEventEditRequest,
  usePersonalEventEdit,
} from "@/features/personal-events/edits/use-personal-event-edit"
import { useCreateEvent, useEventToEdit } from "@/features/personal-events/form"
import i18n from "@/i18n"
import { closeSheet } from "@/test-support/form-sheet"
import { renderHeaderSide } from "@/test-support/header-actions"
import { inAccount } from "@/test-support/in-account"
import { usePlatform } from "@/test-support/platform"
import { stackToolbarMock } from "@/test-support/stack-toolbar"
import { inSeries } from "@/test-support/weekly-series"
import {
  Colors,
  resolveEventAppearance,
  ResponsiveContentWidths,
} from "@/theme"

import { DEFAULT_SWATCH, SWATCH_PRESETS } from "./color-swatch-presets"
import { PersonalEventEditor } from "./personal-event-editor"
import PersonalEventFormScreen from "./personal-event-form-screen"

const COLOR_NAMES = {
  en: [
    "Pink",
    "Purple",
    "Indigo",
    "Light blue",
    "Teal",
    "Green",
    "Orange",
    "Brown",
  ],
  fr: [
    "Rose",
    "Violet",
    "Indigo",
    "Bleu clair",
    "Sarcelle",
    "Vert",
    "Orange",
    "Marron",
  ],
} as const

// Presentational form (70% floor): renders localized labels through the real
// theme + i18n trees, drives the real validate/build logic, and asserts the
// save/delete/edit HOOKS are called (mocked — the wiring without a real DB).
// expo-router (useLocalSearchParams / router) is stubbed. The native
// DateTimePicker is mocked suite-wide (setup-expo-ui.ts) — its mock fires
// onValueChange with a fixed date so the picker→state wiring is assertable.

const mockCreate = jest.fn<Promise<"saved" | "failed">, [PersonalEvent]>(() =>
  Promise.resolve("saved"),
)
type Outcome = Awaited<
  ReturnType<ReturnType<typeof usePersonalEventEdit>["start"]>
>
/** Every change and every deletion. What it asks has its own test. */
const mockStart = jest.fn<Promise<Outcome>, [PersonalEventEditRequest]>(() =>
  Promise.resolve("saved"),
)

jest.mock("@/features/personal-events/form", () => {
  const actual = jest.requireActual("@/features/personal-events/form")
  return {
    ...actual,
    useCreateEvent: jest.fn(),
    useEventToEdit: jest.fn(),
  }
})
type StateOfDate = Omit<DateOfForm, "date">
const FOLLOWED: StateOfDate = {
  isAway: false,
  isGone: false,
  isDeleted: false,
  hasOtherDates: false,
  isNewEvent: false,
  inRows: null,
  values: null,
}
let mockStateOfDate = FOLLOWED
let mockIsOnlyThisDate = false
// The date of the form is read from the real database in edited-elsewhere.sqlite.test.tsx.
jest.mock("@/features/personal-events/data", () => {
  const actual = jest.requireActual<
    typeof import("@/features/personal-events/data")
  >("@/features/personal-events/data")
  const useDateOfForm: typeof actual.useDateOfForm = (event) =>
    event ? { date: actual.toDateOnScreen(event), ...mockStateOfDate } : null
  return { ...actual, useDateOfForm, isOnlyThisDate: () => mockIsOnlyThisDate }
})
jest.mock("@/features/personal-events/edits/use-personal-event-edit", () => ({
  usePersonalEventEdit: jest.fn(),
}))

jest.mock("expo-router", () => ({
  useLocalSearchParams: jest.fn(),
  router: { back: jest.fn() },
  useFocusEffect: jest.fn(),
  useNavigation: jest.requireActual("@/test-support/form-sheet")
    .mockUseNavigation,
  Stack: jest.requireActual("@/test-support/stack-toolbar").mockStack,
}))

// buildEventFromForm (real, via requireActual above) calls the @/db seam's
// newId → expo-crypto, which has no off-device JS. Mock newId deterministically
// while keeping the rest of the @/db surface (the form hooks' repository imports
// resolve their tables/operators through the suite-wide setup-db mock).
jest.mock("@/db", () => ({
  ...jest.requireActual("@/db"),
  newId: jest.fn(() => "generated-uid"),
}))

const mockUseLocalSearchParams = useLocalSearchParams as jest.Mock
const mockUseCreateEvent = useCreateEvent as jest.Mock
const mockUsePersonalEventEdit = usePersonalEventEdit as jest.Mock
const mockUseEventToEdit = useEventToEdit as jest.Mock
const mockBack = router.back as jest.Mock

const found = (event: PersonalEvent) => ({ status: "found", event })
let mockAlert: jest.SpiedFunction<typeof Alert.alert>

const editEvent: PersonalEvent = {
  uid: "u1",
  title: "Old",
  color: "#E91E63",
  startsAt: new Date("2030-01-01T10:00:00.000Z"),
  endsAt: new Date("2030-01-01T11:00:00.000Z"),
  exportedAt: new Date("2030-01-01T09:00:00.000Z"),
  location: "Library",
  description: "Bring notes",
}

/** The date that its form was opened on. */
const SHOWN = toDateOnScreen(editEvent)

/** Its form, before anything is typed. */
const OPENED = {
  title: "Old",
  color: "#E91E63",
  startsAt: editEvent.startsAt,
  endsAt: editEvent.endsAt,
  location: "Library",
  description: "Bring notes",
}

const secondEditEvent: PersonalEvent = {
  ...editEvent,
  uid: "u2",
  title: "Second",
  location: "Lab",
  description: "Bring laptop",
}

const editWith = (failure: object | null) => ({
  start: mockStart,
  question: null,
  failure,
})

function useEditEvent() {
  mockUseLocalSearchParams.mockReturnValue({ uid: editEvent.uid })
  mockUseEventToEdit.mockReturnValue(found(editEvent))
}

/** The parts of the form that have a testID, from the top of the screen down. */
const idsFromTop = (view: RenderResult): string[] =>
  Array.from(
    JSON.stringify(view.toJSON()).matchAll(/"testID":"([^"]+)"/gu),
    ([, id = ""]) => id,
  )

function latestAlert() {
  const call = mockAlert.mock.calls[mockAlert.mock.calls.length - 1]
  if (call === undefined) {
    throw new Error("Expected Alert.alert to have been called")
  }
  return { buttons: call[2] ?? [], options: call[3] }
}

beforeEach(() => {
  mockAlert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined)
  mockBack.mockReset()
  closeSheet.mockReset()
  stackToolbarMock.reset()
  mockCreate.mockClear().mockResolvedValue("saved")
  mockStart.mockReset().mockResolvedValue("saved")
  mockStateOfDate = FOLLOWED
  mockIsOnlyThisDate = false
  mockUseLocalSearchParams.mockReturnValue({})
  mockUseCreateEvent.mockReturnValue({ create: mockCreate, failure: null })
  mockUsePersonalEventEdit.mockReturnValue(editWith(null))
  mockUseEventToEdit.mockReturnValue({ status: "idle" })
})

afterEach(() => {
  try {
    mockAlert.mockRestore()
  } finally {
    closeSheet.mockReset()
  }
})

type View = Awaited<ReturnType<typeof render>>

// iOS puts Cancel / Save in the native toolbar (an `xmark` and a prominent
// `checkmark`); the stack-toolbar mock renders them as inspectable buttons.
const saveButton = (view: View) => view.getByTestId("toolbar-button-checkmark")
const cancelButton = (view: View) => view.getByTestId("toolbar-button-xmark")
const titleInput = (view: View) =>
  view.getByTestId("personal-event-title-input")

async function typeTitle(view: View, text: string) {
  await act(async () => {
    fireEvent.changeText(titleInput(view), text)
  })
}

async function pressSave(view: View) {
  await act(async () => {
    fireEvent.press(saveButton(view))
  })
}

describe("PersonalEventFormScreen", () => {
  usePlatform("ios")

  describe("native editor header", () => {
    it("titles a create sheet and pairs an xmark Cancel with a prominent Save", async () => {
      const view = await render(<PersonalEventFormScreen />)
      expect(stackToolbarMock.screenOptions.title).toBe("New Event")
      expect(view.queryByText("New Event")).toBeNull()
      expect(cancelButton(view)).toHaveProp("accessibilityLabel", "Cancel")
      expect(saveButton(view)).toHaveProp("accessibilityLabel", "Save")
      expect(saveButton(view).props.variant).toBe("prominent")
      expect(saveButton(view).props.tintColor).toBe(Colors.light.primaryStrong)
    })

    it("titles an edit sheet", async () => {
      useEditEvent()
      await render(<PersonalEventFormScreen />)
      expect(stackToolbarMock.screenOptions.title).toBe("Edit Event")
    })

    it("disables Save until the title has a non-blank character", async () => {
      const view = await render(<PersonalEventFormScreen />)
      expect(saveButton(view)).toBeDisabled()
      await typeTitle(view, "   ")
      expect(saveButton(view)).toBeDisabled()
      await typeTitle(view, "Gym")
      expect(saveButton(view)).toBeEnabled()
      await typeTitle(view, "")
      expect(saveButton(view)).toBeDisabled()
      expect(mockCreate).not.toHaveBeenCalled()
    })

    it("enables Save at once on an existing event", async () => {
      useEditEvent()
      const view = await render(<PersonalEventFormScreen />)
      expect(saveButton(view)).toBeEnabled()
    })

    it("swaps Save for a spinner, locks dismissal and admits one save", async () => {
      let resolveSave: ((outcome: "saved") => void) | undefined
      mockCreate.mockImplementationOnce(
        () =>
          new Promise<"saved">((resolve) => {
            resolveSave = resolve
          }),
      )
      const view = await render(<PersonalEventFormScreen />)
      await typeTitle(view, "Lunch")
      const button = saveButton(view)
      await act(async () => {
        // A double tap lands both presses before React re-renders.
        void fireEvent.press(button)
        void fireEvent.press(button)
      })

      expect(view.queryByTestId("toolbar-button-checkmark")).toBeNull()
      expect(view.getByTestId("toolbar-view")).toBeOnTheScreen()
      expect(stackToolbarMock.screenOptions.gestureEnabled).toBe(false)
      expect(cancelButton(view)).toBeDisabled()
      expect(mockCreate).toHaveBeenCalledTimes(1)

      await act(async () => {
        resolveSave?.("saved")
        await Promise.resolve()
      })
      expect(closeSheet).toHaveBeenCalledTimes(1)
    })
  })

  describe("on Android", () => {
    usePlatform("android")

    it("puts a filled Save in the full-screen dialog bar", async () => {
      const view = await render(<PersonalEventFormScreen />)
      await typeTitle(view, "Lunch")
      const right = await renderHeaderSide(
        stackToolbarMock.screenOptions,
        "right",
      )
      await act(async () => {
        fireEvent.press(right.getByTestId("personal-event-save"))
      })
      await waitFor(() => expect(closeSheet).toHaveBeenCalledTimes(1))
      expect(mockCreate).toHaveBeenCalledTimes(1)
    })

    it("splits each time row into a date pill and a time pill", async () => {
      const view = await render(<PersonalEventFormScreen />)
      for (const row of ["start", "end"]) {
        const date = view.getByTestId(`personal-event-${row}-picker-date`)
        const time = view.getByTestId(`personal-event-${row}-picker-time`)
        expect(date.props.accessibilityRole).toBe("button")
        expect(time.props.accessibilityRole).toBe("button")
        expect(time.props.accessibilityLabel).toMatch(
          row === "start" ? /^Starts, \d/ : /^Ends, \d/,
        )
      }
    })

    describe("in French", () => {
      beforeEach(() => i18n.changeLanguage("fr"))
      afterEach(() => i18n.changeLanguage("en"))

      it("writes the first of a month with its rank", async () => {
        const zone = "Europe/Paris"
        const view = await render(
          <PersonalEventEditor
            existing={undefined}
            prefill={{ title: "Basket", dayKey: "2030-10-01" }}
            locale="fr"
            displayZone={zone}
            now={() => fromZonedTime("2030-03-04T14:37:00", zone)}
          />,
        )
        for (const row of ["start", "end"])
          expect(
            within(
              view.getByTestId(`personal-event-${row}-picker-date`),
            ).getByText("mar. 1er oct."),
          ).toBeOnTheScreen()
      })
    })

    it("makes the title of the event the headline of a plain page", async () => {
      useEditEvent()
      const view = await render(<PersonalEventFormScreen />)
      expect(stackToolbarMock.screenOptions).toMatchObject({
        title: "Edit Event",
        headerTitle: "",
      })
      expect(view.getByTestId("personal-event-form-layout-owner")).toHaveStyle({
        backgroundColor: Colors.light.background,
      })
      const body = view.getByTestId(
        "personal-event-form-responsive-owner-content",
      )
      expect(
        StyleSheet.flatten(body.props.contentContainerStyle),
      ).toMatchObject({ paddingTop: 0, paddingHorizontal: 0 })
      expect(
        within(body)
          .getAllByTestId(/^personal-event-.*-cell$/)
          .map((row) => row.props.testID),
      ).toEqual(
        ["title", "start", "end", "location", "color", "notes"].map(
          (field) => `personal-event-${field}-cell`,
        ),
      )
      expect(view.queryByTestId("personal-event-bar")).toBeNull()
    })

    it("keeps the title of the bar while there is no form to show", async () => {
      mockUseLocalSearchParams.mockReturnValue({ uid: editEvent.uid })
      mockUseEventToEdit.mockReturnValue({ status: "loading" })
      await render(<PersonalEventFormScreen />)
      expect(stackToolbarMock.screenOptions).not.toHaveProperty("headerTitle")
    })

    it("names each field that shows an icon in place of its label", async () => {
      const view = await render(<PersonalEventFormScreen />)
      expect(titleInput(view)).toHaveProp("accessibilityLabel", "Title")
      expect(view.getByTestId("personal-event-location-input")).toHaveProp(
        "accessibilityLabel",
        "Location",
      )
      expect(view.getByTestId("personal-event-description-input")).toHaveProp(
        "accessibilityLabel",
        "Notes",
      )
      expect(view.queryByText("Color")).toBeNull()
      const swatch = view.getByRole("radio", { name: "Color, Indigo" })
      await fireEvent.press(swatch)
      expect(view.getByRole("radio", { name: "Color, Indigo" })).toBeChecked()
    })

    it("says under the end that it comes before the start", async () => {
      useEditEvent()
      const view = await render(<PersonalEventFormScreen />)
      // The clock of the suite picks 2 January, 03:04; the start goes after it.
      await fireEvent.press(
        view.getByTestId("personal-event-start-picker-date"),
      )
      await fireEvent.press(
        view.getByRole("adjustable", { includeHiddenElements: true }),
      )
      await fireEvent.press(view.getByTestId("personal-event-end-picker-time"))
      await fireEvent.press(
        view.getByRole("adjustable", { includeHiddenElements: true }),
      )
      const right = await renderHeaderSide(
        stackToolbarMock.screenOptions,
        "right",
      )
      await fireEvent.press(right.getByTestId("personal-event-save"))
      expect(
        view.getByTestId("personal-event-end-picker-error"),
      ).toHaveTextContent("The end must be after the start.")
      expect(mockStart).not.toHaveBeenCalled()
      expect(closeSheet).not.toHaveBeenCalled()
    })

    it("asks to delete from the last row", async () => {
      useEditEvent()
      const view = await render(<PersonalEventFormScreen />)
      await fireEvent.press(view.getByRole("button", { name: "Delete Event" }))
      expect(mockStart.mock.calls).toEqual([
        [expect.objectContaining({ edit: { do: "delete" } })],
      ])
    })

    it("says under the hours that they are for this date alone", async () => {
      mockIsOnlyThisDate = true
      useEditEvent()
      const view = await render(<PersonalEventFormScreen />)
      expect(
        within(view.getByTestId("personal-event-section-time")).getByText(
          "Your changes will apply to this event only.",
        ),
      ).toHaveStyle({ color: Colors.light.textSecondary })
    })

    it("keeps the messages off the edge of the page", async () => {
      mockUseCreateEvent.mockReturnValue({
        create: mockCreate,
        failure: "failed",
      })
      const view = await render(<PersonalEventFormScreen />)
      expect(view.getByTestId("personal-event-form-error")).toHaveStyle({
        margin: 16,
      })
    })

    it("asks before Android Back drops a dirty form", async () => {
      const handlers: Parameters<typeof BackHandler.addEventListener>[1][] = []
      const backPress = { type: "hardwareBackPress", timeStamp: 0 }
      const spy = jest
        .spyOn(BackHandler, "addEventListener")
        .mockImplementation((_event, handler) => {
          handlers.push(handler)
          return { remove: jest.fn() }
        })
      try {
        const view = await render(<PersonalEventFormScreen />)
        await typeTitle(view, "Draft")
        expect(handlers.at(-1)?.(backPress)).toBe(true)
        expect(mockAlert).toHaveBeenCalledWith(
          "Discard changes?",
          "Your changes to this event will be lost.",
          expect.any(Array),
          expect.objectContaining({ cancelable: true }),
        )
        expect(closeSheet).not.toHaveBeenCalled()

        await act(async () => latestAlert().buttons[1]?.onPress?.())
        expect(closeSheet).toHaveBeenCalledTimes(1)
        // Leaving: Back now falls through to the navigator.
        expect(handlers.at(-1)?.(backPress)).toBe(false)
      } finally {
        spy.mockRestore()
      }
    })
  })

  describe("discard guard", () => {
    it("closes a clean form at once and keeps the swipe dismiss", async () => {
      const view = await render(<PersonalEventFormScreen />)
      expect(stackToolbarMock.screenOptions.gestureEnabled).toBe(true)
      await fireEvent.press(cancelButton(view))
      expect(mockAlert).not.toHaveBeenCalled()
      expect(closeSheet).toHaveBeenCalledTimes(1)
    })

    it("locks the swipe and asks before discarding a dirty form", async () => {
      const view = await render(<PersonalEventFormScreen />)
      await typeTitle(view, "Draft")
      expect(stackToolbarMock.screenOptions.gestureEnabled).toBe(false)

      await fireEvent.press(cancelButton(view))
      const { buttons } = latestAlert()
      expect(buttons).toEqual([
        expect.objectContaining({ text: "Keep Editing", style: "cancel" }),
        expect.objectContaining({
          text: "Discard Changes",
          style: "destructive",
        }),
      ])
      await act(async () => buttons[0]?.onPress?.())
      expect(closeSheet).not.toHaveBeenCalled()
      expect(view.getByDisplayValue("Draft")).toBeTruthy()

      await fireEvent.press(cancelButton(view))
      expect(mockAlert).toHaveBeenCalledTimes(2)
      await act(async () => latestAlert().buttons[1]?.onPress?.())
      expect(closeSheet).toHaveBeenCalledTimes(1)
    })

    it("treats an edit restored to its original values as clean", async () => {
      useEditEvent()
      const view = await render(<PersonalEventFormScreen />)
      await typeTitle(view, "Changed")
      expect(stackToolbarMock.screenOptions.gestureEnabled).toBe(false)
      await typeTitle(view, "Old")
      expect(stackToolbarMock.screenOptions.gestureEnabled).toBe(true)
    })
  })

  describe("the form of an iPhone", () => {
    it("lays the cards out in the order of the system, on the greys of a sheet", async () => {
      useEditEvent()
      const view = await render(<PersonalEventFormScreen />)
      expect(
        StyleSheet.flatten(
          view.getByTestId("personal-event-form-layout-owner").props.style,
        ).backgroundColor,
      ).toBe(Colors.light.backgroundSheet)
      const body = view.getByTestId(
        "personal-event-form-responsive-owner-content",
      )
      const sections = ["details", "time", "color", "notes", "delete"].map(
        (id) => view.getByTestId(`personal-event-section-${id}`),
      )
      for (const section of sections) expect(body).toContainElement(section)
      expect(
        view.queryByTestId("personal-event-form-responsive-owner-actions"),
      ).toBeNull()
      expect(
        within(sections[0]!).getByTestId("personal-event-title-input"),
      ).toBeTruthy()
      expect(
        within(sections[0]!).getByTestId("personal-event-location-input"),
      ).toBeTruthy()
      expect(
        within(sections[3]!).getByTestId("personal-event-description-input"),
      ).toBeTruthy()
      // The sections space themselves; the layout adds no gap on top.
      expect(
        StyleSheet.flatten(body.props.contentContainerStyle),
      ).not.toHaveProperty("gap")
    })

    it("runs a bar in the color of the event beside its name and its hours", async () => {
      const view = await render(<PersonalEventFormScreen />)
      const bar = () =>
        StyleSheet.flatten(
          view.getByTestId("personal-event-bar", {
            includeHiddenElements: true,
          }).props.style,
        )
      const accentOf = (color: string) =>
        resolveEventAppearance({
          color,
          scheme: "light",
          increasedContrast: false,
        }).accent
      expect(bar()).toMatchObject({
        width: 6,
        backgroundColor: accentOf(DEFAULT_SWATCH),
      })
      await fireEvent.press(view.getByTestId("color-swatch-#3F51B5"))
      expect(bar().backgroundColor).toBe(accentOf("#3F51B5"))
    })

    it("says under the cards, not beside their bar, that the hours are for this date alone", async () => {
      const says = "Your changes will apply to this event only."
      useEditEvent()
      const view = await render(<PersonalEventFormScreen />)
      expect(view.queryByText(says)).toBeNull()
      mockIsOnlyThisDate = true
      // Only new hours ask again.
      await fireEvent.press(view.getByTestId("personal-event-start-picker"))
      expect(view.getByText(says)).toBeOnTheScreen()
      expect(
        within(view.getByTestId("personal-event-section-time")).queryByText(
          says,
        ),
      ).toBeNull()
    })

    it("names the borderless inputs and chains the keyboard to the next field", async () => {
      const view = await render(<PersonalEventFormScreen />)
      const title = titleInput(view)
      expect(title).toHaveProp("accessibilityLabel", "Title")
      expect(title).toHaveProp("placeholder", "Title")
      expect(title).toHaveProp("autoFocus", true)
      expect(title).toHaveProp("returnKeyType", "next")
      const location = view.getByTestId("personal-event-location-input")
      expect(location).toHaveProp("accessibilityLabel", "Location")
      expect(location).toHaveProp("placeholder", "Location")
      expect(location).toHaveProp("returnKeyType", "next")
      const notes = view.getByTestId("personal-event-description-input")
      expect(notes).toHaveProp("accessibilityLabel", "Notes")
      expect(notes).toHaveProp("multiline", true)

      await typeTitle(view, "Gym")
      await fireEvent(title, "submitEditing")
      expect(mockCreate).not.toHaveBeenCalled()
      expect(closeSheet).not.toHaveBeenCalled()
    })

    it("does not autofocus the title of an existing event", async () => {
      useEditEvent()
      const view = await render(<PersonalEventFormScreen />)
      expect(titleInput(view)).toHaveProp("autoFocus", false)
    })

    it("keeps the margin of a sheet, and a readable width, at every width", async () => {
      useEditEvent()
      const view = await render(<PersonalEventFormScreen />)
      const owner = view.getByTestId("personal-event-form-responsive-owner")
      const body = view.getByTestId(
        "personal-event-form-responsive-owner-content",
      )
      for (const width of [390, 600, 834, 1024]) {
        await fireEvent(owner, "layout", {
          persist: jest.fn(),
          nativeEvent: { layout: { width, height: 0, x: 0, y: 0 } },
        })
        const style = StyleSheet.flatten(body.props.contentContainerStyle)
        expect(style.maxWidth).toBe(ResponsiveContentWidths.readable + 2 * 16)
        expect(style.paddingHorizontal).toBe(16)
      }
    })

    it("selects the default swatch on create", async () => {
      const view = await render(<PersonalEventFormScreen />)
      for (const hex of SWATCH_PRESETS) {
        expect(
          view.getByTestId(`color-swatch-${hex}`).props.accessibilityState
            .selected,
        ).toBe(hex === DEFAULT_SWATCH)
      }
    })

    it.each(["en", "fr"] as const)(
      "names every swatch by its %s color name",
      async (language) => {
        await act(async () => {
          await i18n.changeLanguage(language)
        })
        try {
          const view = await render(<PersonalEventFormScreen />)
          SWATCH_PRESETS.forEach((hex, index) => {
            expect(
              view.getByTestId(`color-swatch-${hex}`).props.accessibilityLabel,
            ).toBe(COLOR_NAMES[language][index])
          })
        } finally {
          await act(async () => {
            await i18n.changeLanguage("en")
          })
        }
      },
    )
  })

  describe.each(["ios", "android"] as const)("a date gone on %s", (os) => {
    usePlatform(os)

    it.each([
      ["changed", false, "This event has changed. Open it again to continue."],
      [
        "deleted",
        true,
        "This event no longer exists. Save it to add it again.",
      ],
    ])(
      "says above the title that it is %s, and keeps the form",
      async (_, isDeleted, message) => {
        useEditEvent()
        const view = await render(<PersonalEventFormScreen />)
        await typeTitle(view, "Match")
        expect(view.queryByTestId("personal-event-form-error")).toBeNull()

        mockStateOfDate = { ...FOLLOWED, isAway: true, isGone: true, isDeleted }
        await view.rerender(<PersonalEventFormScreen />)
        const notice = view.getByTestId("personal-event-form-error")
        expect(within(notice).getByText(message)).toBeOnTheScreen()
        expect(titleInput(view)).toHaveProp("value", "Match")
        const [first, second] = idsFromTop(view).filter((id) =>
          /-form-error$|-(?:cell|input|picker|delete)$/u.test(id),
        )
        expect(first).toBe("personal-event-form-error")
        expect(second).toBe("personal-event-title-cell")
        // Nothing is left to delete, or the date is still somewhere.
        const deletion = view.queryByTestId("personal-event-delete")
        expect(deletion === null).toBe(isDeleted)
      },
    )
  })

  describe("time defaults", () => {
    it("starts a new event on the next half hour for one hour", async () => {
      const zone = "Europe/Paris"
      const now = fromZonedTime("2030-03-04T14:37:00", zone)
      const view = await render(
        <PersonalEventEditor
          existing={undefined}
          locale="en"
          displayZone={zone}
          now={() => now}
        />,
      )
      await typeTitle(view, "Lunch")
      await pressSave(view)
      await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1))
      expect(mockCreate.mock.calls[0]?.[0]).toEqual(
        expect.objectContaining({
          startsAt: fromZonedTime("2030-03-04T15:00:00", zone),
          endsAt: fromZonedTime("2030-03-04T16:00:00", zone),
        }),
      )
    })

    it("carries the end along when the start moves", async () => {
      useEditEvent()
      const view = await render(<PersonalEventFormScreen />)
      // The suite picker mock picks 2030-01-02T03:04Z; the event lasts 1 hour.
      await act(async () => {
        fireEvent.press(view.getByTestId("personal-event-start-picker"))
      })
      expect(view.getByTestId("personal-event-start-picker")).toHaveTextContent(
        "2030-01-02T03:04:00.000Z",
      )
      expect(view.getByTestId("personal-event-end-picker")).toHaveTextContent(
        "2030-01-02T04:04:00.000Z",
      )
      expect(view.queryByTestId("personal-event-end-picker-error")).toBeNull()
    })

    it("still reports an end the user sets at or before the start", async () => {
      useEditEvent()
      const view = await render(<PersonalEventFormScreen />)
      await act(async () => {
        fireEvent.press(view.getByTestId("personal-event-start-picker"))
      })
      await act(async () => {
        fireEvent.press(view.getByTestId("personal-event-end-picker"))
      })
      await pressSave(view)

      expect(
        view.getByTestId("personal-event-end-picker-error"),
      ).toHaveTextContent("The end must be after the start.")
      expect(mockCreate).not.toHaveBeenCalled()
      expect(closeSheet).not.toHaveBeenCalled()
    })
  })

  describe("saving", () => {
    it("saves a valid create through the save hook with a built event", async () => {
      const view = await render(<PersonalEventFormScreen />)
      expect(view.getByTestId("personal-event-location-input")).toHaveProp(
        "value",
        "",
      )
      expect(view.queryByTestId("personal-event-delete")).toBeNull()
      await typeTitle(view, "Lunch")
      await pressSave(view)

      await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1))
      const saved = mockCreate.mock.calls[0]?.[0]
      expect(saved).toEqual(
        expect.objectContaining({
          title: "Lunch",
          color: DEFAULT_SWATCH,
          location: undefined,
          description: undefined,
        }),
      )
      expect(saved!.endsAt.getTime() - saved!.startsAt.getTime()).toBe(
        60 * 60 * 1000,
      )
      expect(saved!.startsAt.getUTCMinutes() % 15).toBe(0)
      expect(mockAlert).not.toHaveBeenCalled()
      expect(closeSheet).toHaveBeenCalledTimes(1)
    })

    it("saves a long title, a place and a long note as they were typed", async () => {
      const title = "Entraînement de basket avec l'équipe de l'école ".repeat(5)
      const note = "Certificat médical, chaussures de salle\n".repeat(40)
      const view = await render(<PersonalEventFormScreen />)
      await typeTitle(view, title)
      await fireEvent.changeText(
        view.getByTestId("personal-event-description-input"),
        note,
      )
      await fireEvent.changeText(
        view.getByTestId("personal-event-location-input"),
        "Gymnase Jean-Moulin",
      )
      expect(titleInput(view)).toHaveProp("value", title)
      await pressSave(view)
      await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1))
      expect(mockCreate.mock.calls[0]?.[0]).toMatchObject({
        title: title.trim(),
        description: note.trim(),
        location: "Gymnase Jean-Moulin",
      })
    })

    it("saves the selected swatch value unchanged", async () => {
      const view = await render(<PersonalEventFormScreen />)
      await typeTitle(view, "Lunch")
      await fireEvent.press(view.getByTestId("color-swatch-#3F51B5"))
      await pressSave(view)

      await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1))
      expect(mockCreate).toHaveBeenCalledWith(
        expect.objectContaining({ color: "#3F51B5" }),
        undefined,
      )
    })

    it("keeps the editor open with an error notice at the top of the form", async () => {
      mockCreate.mockResolvedValueOnce("failed")
      const view = await render(<PersonalEventFormScreen />)
      await typeTitle(view, "Lunch")
      await pressSave(view)
      expect(closeSheet).not.toHaveBeenCalled()

      mockUseCreateEvent.mockReturnValue({
        create: mockCreate,
        failure: "failed",
      })
      await view.rerender(<PersonalEventFormScreen />)
      const notice = view.getByTestId("personal-event-form-error")
      expect(notice).toHaveTextContent("Could not save the event.")
      const body = view.getByTestId(
        "personal-event-form-responsive-owner-content",
      )
      expect(body).toContainElement(notice)
      expect(view.getByDisplayValue("Lunch")).toBeTruthy()
    })
  })

  describe("loading the edited event", () => {
    it("prefills edit mode when the event resolves after the first render", async () => {
      mockUseLocalSearchParams.mockReturnValue({ uid: editEvent.uid })
      mockUseEventToEdit.mockReturnValue({ status: "loading" })
      const view = await render(<PersonalEventFormScreen />)
      // G3-M11: no editor (so no Save that would mint a duplicate) until the
      // event resolves — a loading status with only a Cancel.
      expect(view.getByTestId("personal-event-form-loading")).toBeTruthy()
      expect(view.queryByTestId("personal-event-title-input")).toBeNull()
      expect(view.queryByTestId("toolbar-button-checkmark")).toBeNull()
      expect(cancelButton(view)).toBeTruthy()

      mockUseEventToEdit.mockReturnValue(found(editEvent))
      await view.rerender(<PersonalEventFormScreen />)

      await waitFor(() => expect(view.getByDisplayValue("Old")).toBeTruthy())
      expect(view.getByDisplayValue("Library")).toBeTruthy()
      expect(view.getByDisplayValue("Bring notes")).toBeTruthy()
    })

    it("preserves typed values across unrelated rerenders", async () => {
      useEditEvent()
      const view = await render(<PersonalEventFormScreen />)
      await typeTitle(view, "Typed value")
      await view.rerender(<PersonalEventFormScreen />)
      expect(view.getByDisplayValue("Typed value")).toBeTruthy()
    })

    it("keeps what is typed when the event changes elsewhere, and saves only that", async () => {
      useEditEvent()
      const view = await render(<PersonalEventFormScreen />)
      await typeTitle(view, "Typed value")
      mockUseEventToEdit.mockReturnValue(
        found({ ...editEvent, title: "Theirs", location: "Room 5" }),
      )
      await view.rerender(<PersonalEventFormScreen />)
      expect(titleInput(view)).toHaveProp("value", "Typed value")

      await pressSave(view)
      await waitFor(() =>
        expect(mockStart.mock.calls).toEqual([
          [
            {
              date: SHOWN,
              title: "Old",
              edit: {
                do: "change",
                form: {
                  opened: OPENED,
                  saved: { ...OPENED, title: "Typed value" },
                  zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
                },
              },
            },
          ],
        ]),
      )
      expect(mockCreate).not.toHaveBeenCalled()
      expect(closeSheet).toHaveBeenCalled()
    })

    it("does not let a stale event overwrite a changed route uid", async () => {
      useEditEvent()
      const view = await render(<PersonalEventFormScreen />)
      await waitFor(() => expect(view.getByDisplayValue("Old")).toBeTruthy())

      mockUseLocalSearchParams.mockReturnValue({ uid: secondEditEvent.uid })
      mockUseEventToEdit.mockReturnValue({ status: "loading" })
      await view.rerender(<PersonalEventFormScreen />)
      expect(view.queryByDisplayValue("Old")).toBeNull()

      mockUseEventToEdit.mockReturnValue(found(secondEditEvent))
      await view.rerender(<PersonalEventFormScreen />)
      expect(view.getByDisplayValue("Second")).toBeTruthy()
    })

    it("returns to blank create defaults when the route drops uid", async () => {
      useEditEvent()
      const view = await render(<PersonalEventFormScreen />)
      await waitFor(() => expect(view.getByDisplayValue("Old")).toBeTruthy())

      mockUseLocalSearchParams.mockReturnValue({})
      mockUseEventToEdit.mockReturnValue({ status: "idle" })
      await view.rerender(<PersonalEventFormScreen />)

      expect(titleInput(view)).toHaveProp("value", "")
      expect(view.queryByTestId("personal-event-delete")).toBeNull()
    })

    it("decodes an encoded uid route param before loading it (G3-C4)", async () => {
      mockUseLocalSearchParams.mockReturnValue({
        uid: ["event~2F1@example.fr"],
      })
      await render(<PersonalEventFormScreen />)
      expect(mockUseEventToEdit).toHaveBeenCalledWith(
        "event/1@example.fr",
        undefined,
      )
    })

    it("asks nothing and closes when nothing changed", async () => {
      useEditEvent()
      const view = await render(<PersonalEventFormScreen />)
      await pressSave(view)
      expect(mockStart).not.toHaveBeenCalled()
      expect(closeSheet).toHaveBeenCalledTimes(1)
    })

    it("closes once for two quick presses, also when nothing changed", async () => {
      useEditEvent()
      const view = await render(<PersonalEventFormScreen />)
      const button = saveButton(view)
      await act(async () => {
        void fireEvent.press(button)
        void fireEvent.press(button)
      })
      expect(closeSheet).toHaveBeenCalledTimes(1)
    })

    it("stays open with all that is typed when the student closes the question", async () => {
      mockStart.mockResolvedValueOnce("cancelled")
      useEditEvent()
      const error = jest.spyOn(haptics, "error")
      const view = await render(<PersonalEventFormScreen />)
      await typeTitle(view, "Typed value")
      await pressSave(view)
      expect(closeSheet).not.toHaveBeenCalled()
      expect(error).not.toHaveBeenCalled()
      expect(titleInput(view)).toHaveProp("value", "Typed value")
      expect(saveButton(view)).toBeEnabled()
      await pressSave(view)
      expect(mockStart).toHaveBeenCalledTimes(2)
      expect(closeSheet).toHaveBeenCalledTimes(1)
      // Nothing more is taken while the form closes.
      await pressSave(view)
      expect(mockStart).toHaveBeenCalledTimes(2)
    })

    it.each([
      ["failed", "Could not save the event."],
      [
        "changed",
        "This event changed in the meantime. Your change was not saved.",
      ],
    ] as const)("says why it stays open: %s", async (reason, message) => {
      mockStart.mockResolvedValueOnce(reason)
      useEditEvent()
      const view = await render(<PersonalEventFormScreen />)
      await typeTitle(view, "Typed value")
      await pressSave(view)
      expect(closeSheet).not.toHaveBeenCalled()
      mockUsePersonalEventEdit.mockReturnValue(
        editWith({ deed: "change", reason }),
      )
      await view.rerender(<PersonalEventFormScreen />)
      expect(view.getByTestId("personal-event-form-error")).toHaveTextContent(
        message,
      )
      expect(titleInput(view)).toHaveProp("value", "Typed value")
    })

    it("does not edit an event whose rule it cannot read, and leads back", async () => {
      mockUseLocalSearchParams.mockReturnValue({ uid: editEvent.uid })
      mockUseEventToEdit.mockReturnValue(
        found({ ...editEvent, series: inSeries({ rule: null }) }),
      )
      const view = await render(<PersonalEventFormScreen />)
      expect(
        view.getByText("This version does not support this repeat"),
      ).toBeOnTheScreen()
      expect(view.queryByDisplayValue("Old")).toBeNull()
      await fireEvent.press(view.getByTestId("personal-event-form-go-back"))
      expect(mockBack).toHaveBeenCalledTimes(1)
    })

    it("shows not-found instead of an editor for a deleted event — no duplicate on save (G3-M11)", async () => {
      mockUseLocalSearchParams.mockReturnValue({ uid: "gone" })
      mockUseEventToEdit.mockReturnValue({ status: "not-found" })
      const view = await render(<PersonalEventFormScreen />)

      expect(
        view.getByText("This event no longer exists.", { exact: false }),
      ).toBeTruthy()
      expect(view.queryByTestId("toolbar-button-checkmark")).toBeNull()
      expect(view.queryByTestId("personal-event-title-input")).toBeNull()

      await fireEvent.press(view.getByTestId("personal-event-form-go-back"))
      expect(mockBack).toHaveBeenCalledTimes(1)
      await fireEvent.press(cancelButton(view))
      expect(mockBack).toHaveBeenCalledTimes(2)
      expect(mockCreate).not.toHaveBeenCalled()
    })

    it("shows a load error instead of an editor when the read fails (G3-M11)", async () => {
      mockUseLocalSearchParams.mockReturnValue({ uid: editEvent.uid })
      mockUseEventToEdit.mockReturnValue({ status: "error" })
      const view = await render(<PersonalEventFormScreen />)

      expect(view.getByText("The event could not be loaded.")).toBeTruthy()
      expect(view.queryByTestId("toolbar-button-checkmark")).toBeNull()
    })
  })

  describe("deleting", () => {
    it("offers no Delete row on create", async () => {
      const view = await render(<PersonalEventFormScreen />)
      expect(view.queryByTestId("personal-event-section-delete")).toBeNull()
    })

    const pressDelete = async (view: View) => {
      await fireEvent.press(view.getByTestId("personal-event-delete"))
    }

    it("asks, then goes back, even when something is typed", async () => {
      useEditEvent()
      const view = await render(<PersonalEventFormScreen />)
      expect(
        within(view.getByTestId("personal-event-delete")).getByText(
          "Delete Event",
        ),
      ).toHaveStyle({ color: Colors.light.destructiveAction })
      await typeTitle(view, "Edited, then deleted")
      await pressDelete(view)
      expect(mockStart.mock.calls).toEqual([
        [
          {
            date: SHOWN,
            title: "Old",
            edit: { do: "delete" },
            onWrite: haptics.warning,
          },
        ],
      ])
      expect(closeSheet).toHaveBeenCalledTimes(1)
      expect(mockAlert).not.toHaveBeenCalled()
      await pressDelete(view)
      expect(mockStart).toHaveBeenCalledTimes(1)
    })

    it("keeps the form when the student cancels, and asks again on the next press", async () => {
      mockStart.mockResolvedValue("cancelled")
      useEditEvent()
      const view = await render(<PersonalEventFormScreen />)
      await pressDelete(view)
      expect(view.getByDisplayValue("Old")).toBeTruthy()
      expect(view.getByDisplayValue("Library")).toBeTruthy()
      expect(closeSheet).not.toHaveBeenCalled()
      await pressDelete(view)
      expect(mockStart).toHaveBeenCalledTimes(2)
    })

    // Edit is reached from /event-details/[uid]; a plain back would land on
    // that screen showing "event not found" for the uid just deleted.
    it("pops past the deleted event's details screen when opened from it", async () => {
      mockUseLocalSearchParams.mockReturnValue({
        uid: editEvent.uid,
        origin: "event-details",
      })
      mockUseEventToEdit.mockReturnValue(found(editEvent))
      const view = await render(<PersonalEventFormScreen />)
      await fireEvent.press(view.getByTestId("personal-event-delete"))
      await waitFor(() => expect(closeSheet).toHaveBeenCalledWith(2))
      expect(closeSheet).toHaveBeenCalledTimes(1)
    })

    it("keeps populated values and the error visible after failure, then permits retry", async () => {
      mockStart.mockResolvedValueOnce("failed")
      useEditEvent()
      const view = await render(<PersonalEventFormScreen />)
      await pressDelete(view)
      expect(closeSheet).not.toHaveBeenCalled()

      mockUsePersonalEventEdit.mockReturnValue(
        editWith({ deed: "remove", reason: "failed" }),
      )
      await view.rerender(<PersonalEventFormScreen />)
      expect(view.getByTestId("personal-event-form-error")).toHaveTextContent(
        "Could not delete the event.",
      )
      expect(view.getByDisplayValue("Old")).toBeTruthy()
      expect(view.getByDisplayValue("Bring notes")).toBeTruthy()

      await pressDelete(view)
      expect(mockStart).toHaveBeenCalledTimes(2)
      expect(closeSheet).toHaveBeenCalledTimes(1)
    })
  })

  describe("create prefill query params", () => {
    it("prefills title and 09:00-10:00 on prefillDay and saves a new event", async () => {
      mockUseLocalSearchParams.mockReturnValue({
        prefillTitle: "  Study: Partiel BDD  ",
        prefillDay: "2030-03-10",
      })
      const view = await render(<PersonalEventFormScreen />)

      expect(titleInput(view)).toHaveProp("value", "Study: Partiel BDD")
      expect(titleInput(view)).toHaveProp("autoFocus", false)
      expect(saveButton(view)).toBeEnabled()
      // Unmodified prefill stays clean so immediate Cancel needs no prompt.
      expect(stackToolbarMock.screenOptions.gestureEnabled).toBe(true)

      await pressSave(view)
      await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1))
      const saved = mockCreate.mock.calls[0]?.[0]
      expect(saved).toEqual(
        expect.objectContaining({
          uid: "generated-uid",
          title: "Study: Partiel BDD",
        }),
      )
      expect(saved!.endsAt.getTime() - saved!.startsAt.getTime()).toBe(
        60 * 60 * 1000,
      )
    })

    it("seeds 09:00-10:00 in the display zone for a future prefillDay", async () => {
      const zone = "Europe/Paris"
      const now = fromZonedTime("2030-03-04T14:37:00", zone)
      const view = await render(
        <PersonalEventEditor
          existing={undefined}
          prefill={{ title: "Review Algo", dayKey: "2030-03-10" }}
          locale="en"
          displayZone={zone}
          now={() => now}
        />,
      )

      await pressSave(view)
      await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1))
      expect(mockCreate.mock.calls[0]?.[0]).toEqual(
        expect.objectContaining({
          title: "Review Algo",
          startsAt: fromZonedTime("2030-03-10T09:00:00", zone),
          endsAt: fromZonedTime("2030-03-10T10:00:00", zone),
        }),
      )
    })

    it("keeps the next half-hour slot when prefillDay is today", async () => {
      const zone = "Europe/Paris"
      const now = fromZonedTime("2030-03-04T14:37:00", zone)
      const view = await render(
        <PersonalEventEditor
          existing={undefined}
          prefill={{ title: "Review Algo", dayKey: "2030-03-04" }}
          locale="en"
          displayZone={zone}
          now={() => now}
        />,
      )

      await pressSave(view)
      await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1))
      expect(mockCreate.mock.calls[0]?.[0]).toEqual(
        expect.objectContaining({
          startsAt: fromZonedTime("2030-03-04T15:00:00", zone),
          endsAt: fromZonedTime("2030-03-04T16:00:00", zone),
        }),
      )
    })

    it("ignores an invalid prefillDay and falls back to normal create defaults", async () => {
      const zone = "Europe/Paris"
      const now = fromZonedTime("2030-03-04T14:37:00", zone)
      const view = await render(
        <PersonalEventEditor
          existing={undefined}
          prefill={{ title: "Review Algo", dayKey: "2030-02-31" }}
          locale="en"
          displayZone={zone}
          now={() => now}
        />,
      )

      await pressSave(view)
      await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1))
      expect(mockCreate.mock.calls[0]?.[0]).toEqual(
        expect.objectContaining({
          startsAt: fromZonedTime("2030-03-04T15:00:00", zone),
          endsAt: fromZonedTime("2030-03-04T16:00:00", zone),
        }),
      )
    })

    it("ignores prefill params when editing an existing event", async () => {
      mockUseLocalSearchParams.mockReturnValue({
        uid: editEvent.uid,
        prefillTitle: "Should Not Override",
        prefillDay: "2030-03-10",
      })
      mockUseEventToEdit.mockReturnValue(found(editEvent))
      const view = await render(<PersonalEventFormScreen />)

      expect(titleInput(view)).toHaveProp("value", "Old")
    })
  })
})

it("says that the account refused this event, and no other", async () => {
  const [refused] = REFUSED
  const open = (uid: string) => {
    mockUseLocalSearchParams.mockReturnValue({ uid })
    mockUseEventToEdit.mockReturnValue(found({ ...editEvent, uid }))
    return render(
      inAccount(<PersonalEventFormScreen />, {
        state: STATES.itemsRefused,
        refused: REFUSED,
      }),
    )
  }
  const view = await open(refused!.record)
  expect(await view.findByText(/^Too long to sync/)).toBeOnTheScreen()
  await view.unmount()

  const other = await open("another")
  await act(async () => undefined)
  expect(other.queryByTestId("account-item-notice")).toBeNull()
})
