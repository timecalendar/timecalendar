import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native"
import { STATES } from "@timecalendar/client-core/sync/testing"
import { AccessibilityInfo, Alert } from "react-native"

import {
  type RefreshProblem,
  useRenameCalendar,
  useUserCalendarActions,
  useUserCalendars,
} from "@/features/calendar-sources/data"
import {
  readRefreshProblems,
  saveRefreshProblems,
} from "@/features/calendar-sources/data/user-calendars/refresh-problems"
import { countTasksOnlyOn } from "@/features/event-checklists/data"
import i18n from "@/i18n"
import { inAccount } from "@/test-support/in-account"
import { usePlatform } from "@/test-support/platform"
import { readTexts } from "@/test-support/read-texts"

import { UserCalendarDetailScreen } from "./user-calendar-detail-screen"

// Per-calendar settings page rendered through the real native-list seam
// (Jest stubs for SwiftUI/Compose), theme, and i18n. The reactive read and the
// action hooks are mocked so rename, optimistic visibility, confirm-gated
// delete, and the write-failure alert are provable without SQLite.

jest.mock("@/features/event-checklists/data", () => ({
  countTasksOnlyOn: jest.fn(),
}))
jest.mock("@/features/calendar-sources/data", () => ({
  ...jest.requireActual<object>(
    "@/features/calendar-sources/data/effective-name",
  ),
  ...jest.requireActual<object>(
    "@/features/calendar-sources/data/user-calendars/refresh-problems",
  ),
  useUserCalendars: jest.fn(),
  useUserCalendarActions: jest.fn(),
  useRenameCalendar: jest.fn(),
}))

const mockBack = jest.fn()
const mockPush = jest.fn()
const mockScreenOptions = jest.fn()
jest.mock("expo-router", () => ({
  Stack: {
    Screen: ({ options }: { options?: unknown }) => {
      mockScreenOptions(options)
      return null
    },
  },
  router: { push: jest.fn() },
  useLocalSearchParams: () => ({ id: "cal-1" }),
  useRouter: () => ({ back: mockBack, push: mockPush }),
}))

const mockUseUserCalendars = useUserCalendars as jest.Mock
const mockUseUserCalendarActions = useUserCalendarActions as jest.Mock
const mockCountTasks = countTasksOnlyOn as jest.Mock
const mockUseRenameCalendar = useRenameCalendar as jest.Mock

const actions = {
  setVisible: jest.fn(),
  remove: jest.fn(),
  failed: false,
}

const renameActions = { rename: jest.fn(), isPending: false, isError: false }

function calendar(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: "cal-1",
    token: "tok-1",
    name: "ENSEEIHT",
    schoolName: "Toulouse INP",
    schoolId: "sch-1",
    lastUpdatedAt: new Date(),
    createdAt: new Date(),
    visible: true,
    ...overrides,
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, resolve, reject }
}

/** The question that opens, as the student reads it. */
async function pressDelete() {
  const alertSpy = jest.spyOn(Alert, "alert")
  await fireEvent.press(screen.getByTestId("user-calendar-delete"))
  const [title, message, buttons = []] = alertSpy.mock.lastCall!
  return { title, message, buttons }
}

async function pressDeleteAndChoose(label: string) {
  const { buttons } = await pressDelete()
  const button = buttons.find(({ text }) => text === label)
  expect(button).toBeDefined()
  await act(async () => {
    await button?.onPress?.()
  })
  return button
}

beforeEach(() => {
  jest.clearAllMocks()
  saveRefreshProblems(new Map())
  mockCountTasks.mockReturnValue(0)
  mockUseUserCalendars.mockReturnValue([calendar()])
  actions.setVisible.mockResolvedValue(true)
  actions.remove.mockResolvedValue(true)
  mockUseUserCalendarActions.mockReturnValue({ ...actions, failed: false })
  renameActions.rename.mockResolvedValue(undefined)
  mockUseRenameCalendar.mockReturnValue(renameActions)
})

describe("UserCalendarDetailScreen", () => {
  it("titles the page with the calendar name and lists its settings", async () => {
    await render(<UserCalendarDetailScreen />)
    expect(mockScreenOptions).toHaveBeenCalledWith({
      title: "ENSEEIHT",
      headerBackButtonDisplayMode: "minimal",
    })
    expect(
      screen.getByRole("button", { name: "Name" }).props.accessibilityHint,
    ).toBe("Rename calendar")
    expect(screen.getByText("ENSEEIHT")).toBeTruthy()
    // Only the editable Name row carries the pencil, not the School value.
    expect(screen.getAllByTestId("swiftui-image-pencil")).toHaveLength(1)
    expect(screen.getByTestId("user-calendar-school").props).toMatchObject({
      accessibilityValue: { text: "Toulouse INP" },
    })
    expect(screen.getByRole("button", { name: "Delete calendar" })).toBeTruthy()
    expect(
      screen.queryByTestId("user-calendars-write-error-message"),
    ).toBeNull()
  })

  it("falls back to the placeholder name and omits the school of a personal calendar", async () => {
    mockUseUserCalendars.mockReturnValue([
      calendar({ name: "  ", schoolName: null }),
    ])
    await render(<UserCalendarDetailScreen />)
    expect(mockScreenOptions).toHaveBeenCalledWith(
      expect.objectContaining({ title: "My timetable" }),
    )
    expect(screen.queryByTestId("user-calendar-school")).toBeNull()
  })

  it("renders an empty page for an unknown or deleted calendar", async () => {
    mockUseUserCalendars.mockReturnValue([calendar({ id: "other" })])
    await render(<UserCalendarDetailScreen />)
    expect(screen.queryByTestId("user-calendar-rename")).toBeNull()
    expect(mockScreenOptions).toHaveBeenCalledWith({ title: "" })
  })

  it("forwards the native switch value to setVisible", async () => {
    mockUseUserCalendars.mockReturnValue([calendar({ visible: true })])
    await render(<UserCalendarDetailScreen />)
    const visibilitySwitch = screen.getByRole("switch", {
      name: "Show in Home and Calendar",
      checked: true,
    })
    await fireEvent(visibilitySwitch, "valueChange", true)
    expect(actions.setVisible).toHaveBeenCalledWith("cal-1", true)
    expect(
      screen.getByText(
        "Events from this calendar appear in Home and Calendar. Turn off to hide them without deleting the calendar.",
      ),
    ).toBeTruthy()
  })

  it("updates visibility immediately and keeps it optimistic until the live query catches up", async () => {
    const write = deferred<boolean>()
    actions.setVisible.mockReturnValueOnce(write.promise)
    mockUseUserCalendars.mockReturnValue([calendar({ visible: true })])
    await render(<UserCalendarDetailScreen />)

    const switchName = "Show in Home and Calendar"
    const originalSwitch = screen.getByRole("switch", { name: switchName })
    await fireEvent(originalSwitch, "valueChange", false)
    expect(actions.setVisible).toHaveBeenCalledTimes(1)
    await screen.findByRole("switch", {
      name: switchName,
      checked: false,
    })
    await act(async () => {
      write.resolve(true)
      await write.promise
    })
    expect(
      screen.getByRole("switch", { name: switchName, checked: false }),
    ).toBeTruthy()
  })

  it("ignores rapid repeated and opposing input until the write settles", async () => {
    const firstWrite = deferred<boolean>()
    const secondWrite = deferred<boolean>()
    actions.setVisible
      .mockReturnValueOnce(firstWrite.promise)
      .mockReturnValueOnce(secondWrite.promise)
    mockUseUserCalendars.mockReturnValue([calendar({ visible: true })])
    await render(<UserCalendarDetailScreen />)

    const visibilitySwitch = screen.getByRole("switch", {
      name: "Show in Home and Calendar",
    })
    await fireEvent(visibilitySwitch, "valueChange", false)
    await fireEvent(visibilitySwitch, "valueChange", true)
    await fireEvent(visibilitySwitch, "valueChange", false)

    expect(actions.setVisible).toHaveBeenCalledTimes(1)
    expect(actions.setVisible).toHaveBeenCalledWith("cal-1", false)
    expect(
      await screen.findByRole("switch", {
        name: "Show in Home and Calendar",
        checked: false,
      }),
    ).toBeTruthy()

    await act(async () => {
      firstWrite.resolve(true)
      await firstWrite.promise
    })
    await fireEvent(
      screen.getByRole("switch", {
        name: "Show in Home and Calendar",
      }),
      "valueChange",
      true,
    )
    expect(actions.setVisible).toHaveBeenCalledTimes(2)
    expect(actions.setVisible).toHaveBeenLastCalledWith("cal-1", true)
  })

  it("does not let a delayed prior echo acknowledge a newer operation", async () => {
    const hideWrite = deferred<boolean>()
    const showWrite = deferred<boolean>()
    actions.setVisible
      .mockReturnValueOnce(hideWrite.promise)
      .mockReturnValueOnce(showWrite.promise)
    mockUseUserCalendars.mockReturnValue([calendar({ visible: true })])
    const view = await render(<UserCalendarDetailScreen />)
    const switchName = "Show in Home and Calendar"

    await fireEvent(
      screen.getByRole("switch", { name: switchName }),
      "valueChange",
      false,
    )
    await act(async () => {
      hideWrite.resolve(true)
      await hideWrite.promise
    })

    await fireEvent(
      screen.getByRole("switch", { name: switchName }),
      "valueChange",
      true,
    )
    expect(actions.setVisible).toHaveBeenLastCalledWith("cal-1", true)

    mockUseUserCalendars.mockReturnValue([calendar({ visible: false })])
    await view.rerender(<UserCalendarDetailScreen />)
    expect(
      screen.getByRole("switch", { name: switchName, checked: true }),
    ).toBeTruthy()

    await act(async () => {
      showWrite.resolve(true)
      await showWrite.promise
    })
    mockUseUserCalendars.mockReturnValue([calendar({ visible: true })])
    await view.rerender(<UserCalendarDetailScreen />)
    expect(
      screen.getByRole("switch", { name: switchName, checked: true }),
    ).toBeTruthy()
  })

  it("retires a newer operation after a coalesced final echo", async () => {
    const hideWrite = deferred<boolean>()
    const showWrite = deferred<boolean>()
    actions.setVisible
      .mockReturnValueOnce(hideWrite.promise)
      .mockReturnValueOnce(showWrite.promise)
    mockUseUserCalendars.mockReturnValue([calendar({ visible: true })])
    const view = await render(<UserCalendarDetailScreen />)
    const switchName = "Show in Home and Calendar"

    await fireEvent(
      screen.getByRole("switch", { name: switchName }),
      "valueChange",
      false,
    )
    await act(async () => {
      hideWrite.resolve(true)
      await hideWrite.promise
    })

    await fireEvent(
      screen.getByRole("switch", { name: switchName }),
      "valueChange",
      true,
    )
    await act(async () => {
      showWrite.resolve(true)
      await showWrite.promise
    })

    mockUseUserCalendars.mockReturnValue([calendar({ visible: true })])
    await view.rerender(<UserCalendarDetailScreen />)
    mockUseUserCalendars.mockReturnValue([calendar({ visible: false })])
    await view.rerender(<UserCalendarDetailScreen />)

    expect(
      screen.getByRole("switch", { name: switchName, checked: false }),
    ).toBeTruthy()
    expect(actions.setVisible).toHaveBeenCalledTimes(2)
  })

  it("discards an old optimistic value after canonical visibility changes", async () => {
    mockUseUserCalendars.mockReturnValue([calendar({ visible: true })])
    const view = await render(<UserCalendarDetailScreen />)
    const switchName = "Show in Home and Calendar"

    await fireEvent(
      screen.getByRole("switch", { name: switchName }),
      "valueChange",
      false,
    )
    await screen.findByRole("switch", { name: switchName, checked: false })

    mockUseUserCalendars.mockReturnValue([calendar({ visible: false })])
    await view.rerender(<UserCalendarDetailScreen />)
    await screen.findByRole("switch", { name: switchName, checked: false })

    mockUseUserCalendars.mockReturnValue([calendar({ visible: true })])
    await view.rerender(<UserCalendarDetailScreen />)
    await screen.findByRole("switch", { name: switchName, checked: true })
  })

  it("rolls optimistic visibility back when persistence fails", async () => {
    actions.setVisible.mockResolvedValueOnce(false)
    mockUseUserCalendars.mockReturnValue([calendar({ visible: true })])
    await render(<UserCalendarDetailScreen />)

    const switchName = "Show in Home and Calendar"
    await fireEvent(
      screen.getByRole("switch", { name: switchName }),
      "valueChange",
      false,
    )
    await waitFor(() =>
      expect(
        screen.getByRole("switch", {
          name: switchName,
          checked: true,
        }),
      ).toBeTruthy(),
    )
  })

  it("releases the visibility guard when persistence rejects", async () => {
    actions.setVisible.mockRejectedValueOnce(new Error("write failed"))
    mockUseUserCalendars.mockReturnValue([calendar({ visible: true })])
    await render(<UserCalendarDetailScreen />)
    const switchName = "Show in Home and Calendar"

    await fireEvent(
      screen.getByRole("switch", { name: switchName }),
      "valueChange",
      false,
    )

    expect(
      screen.getByRole("switch", { name: switchName, checked: true }),
    ).toBeTruthy()
    await fireEvent(
      screen.getByRole("switch", { name: switchName }),
      "valueChange",
      false,
    )
    expect(actions.setVisible).toHaveBeenCalledTimes(2)
  })

  it("rolls a failed write back to the latest canonical value", async () => {
    const write = deferred<boolean>()
    actions.setVisible.mockReturnValueOnce(write.promise)
    mockUseUserCalendars.mockReturnValue([calendar({ visible: true })])
    const view = await render(<UserCalendarDetailScreen />)
    const switchName = "Show in Home and Calendar"

    await fireEvent(
      screen.getByRole("switch", { name: switchName }),
      "valueChange",
      false,
    )
    mockUseUserCalendars.mockReturnValue([calendar({ visible: true })])
    await view.rerender(<UserCalendarDetailScreen />)
    await act(async () => {
      write.resolve(false)
      await write.promise
    })

    expect(
      screen.getByRole("switch", { name: switchName, checked: true }),
    ).toBeTruthy()
  })

  it("keeps an operation across row unmount and remount", async () => {
    const write = deferred<boolean>()
    actions.setVisible.mockReturnValueOnce(write.promise)
    mockUseUserCalendars.mockReturnValue([calendar({ visible: true })])
    const view = await render(<UserCalendarDetailScreen />)
    const switchName = "Show in Home and Calendar"

    await fireEvent(
      screen.getByRole("switch", { name: switchName }),
      "valueChange",
      false,
    )
    mockUseUserCalendars.mockReturnValue([])
    await view.rerender(<UserCalendarDetailScreen />)
    mockUseUserCalendars.mockReturnValue([calendar({ visible: true })])
    await view.rerender(<UserCalendarDetailScreen />)

    expect(
      screen.getByRole("switch", { name: switchName, checked: false }),
    ).toBeTruthy()
    expect(actions.setVisible).toHaveBeenCalledTimes(1)
    await act(async () => {
      write.resolve(true)
      await write.promise
    })
  })

  it("ignores a completion after acknowledgement and an external reversal", async () => {
    const write = deferred<boolean>()
    actions.setVisible.mockReturnValueOnce(write.promise)
    mockUseUserCalendars.mockReturnValue([calendar({ visible: true })])
    const view = await render(<UserCalendarDetailScreen />)
    const switchName = "Show in Home and Calendar"

    await fireEvent(
      screen.getByRole("switch", { name: switchName }),
      "valueChange",
      false,
    )
    mockUseUserCalendars.mockReturnValue([calendar({ visible: false })])
    await view.rerender(<UserCalendarDetailScreen />)
    mockUseUserCalendars.mockReturnValue([calendar({ visible: true })])
    await view.rerender(<UserCalendarDetailScreen />)
    await act(async () => {
      write.resolve(true)
      await write.promise
    })

    expect(
      screen.getByRole("switch", { name: switchName, checked: true }),
    ).toBeTruthy()
  })

  it("removes, announces, and pops back once the delete is confirmed", async () => {
    const announceSpy = jest.spyOn(
      AccessibilityInfo,
      "announceForAccessibility",
    )
    await render(<UserCalendarDetailScreen />)
    const confirm = await pressDeleteAndChoose("Delete")

    expect(confirm?.style).toBe("destructive")
    expect(actions.remove).toHaveBeenCalledWith("cal-1")
    expect(announceSpy).toHaveBeenCalledWith("ENSEEIHT deleted")
    expect(mockBack).toHaveBeenCalledTimes(1)
  })

  describe("the question before a deletion", () => {
    afterEach(async () => {
      await act(() => i18n.changeLanguage("en"))
    })

    const HERE = {
      en: "“ENSEEIHT” will disappear from this device. You can add it again later with its link.",
      fr: "« ENSEEIHT » disparaîtra de cet appareil. Vous pourrez l’ajouter à nouveau plus tard avec son lien.",
    }
    // {{here}}: what a student without an account reads about this device.
    const QUESTIONS = [
      ["en", undefined, 0, "Delete “ENSEEIHT”?", "{{here}}"],
      [
        "en",
        undefined,
        1,
        "Delete “ENSEEIHT”?",
        "{{here}} 1 task linked to its classes will stay in “Tasks without a class”.",
      ],
      [
        "en",
        STATES.upToDate,
        4,
        "Delete “ENSEEIHT”?",
        "It will be deleted from all your devices signed in to this account. 4 tasks linked to its classes will stay in “Tasks without a class”.",
      ],
      [
        "fr",
        undefined,
        0,
        "Supprimer «\u00a0ENSEEIHT\u00a0»\u00a0?",
        "{{here}}",
      ],
      [
        "fr",
        undefined,
        1,
        "Supprimer «\u00a0ENSEEIHT\u00a0»\u00a0?",
        "{{here}} 1 tâche liée à ses cours restera dans «\u00a0Tâches sans cours\u00a0».",
      ],
      [
        "fr",
        STATES.sessionEnded,
        0,
        "Supprimer «\u00a0ENSEEIHT\u00a0»\u00a0?",
        "Il sera supprimé de tous vos appareils connectés à ce compte.",
      ],
      [
        "fr",
        STATES.upToDate,
        4,
        "Supprimer «\u00a0ENSEEIHT\u00a0»\u00a0?",
        "Il sera supprimé de tous vos appareils connectés à ce compte. 4 tâches liées à ses cours resteront dans «\u00a0Tâches sans cours\u00a0».",
      ],
    ] as const

    it.each(QUESTIONS)(
      "in %s, account %j, %i tasks",
      async (language, state, tasks, title, message) => {
        await i18n.changeLanguage(language)
        mockCountTasks.mockReturnValue(tasks)
        await render(
          inAccount(
            <UserCalendarDetailScreen />,
            state === undefined ? {} : { state },
          ),
        )
        expect(await pressDelete()).toEqual({
          title,
          message: message.replace("{{here}}", HERE[language]),
          buttons: [
            expect.objectContaining({
              text: language === "fr" ? "Masquer plutôt" : "Hide it instead",
            }),
            {
              text: language === "fr" ? "Annuler" : "Cancel",
              style: "cancel",
            },
            expect.objectContaining({
              text: language === "fr" ? "Supprimer" : "Delete",
              style: "destructive",
            }),
          ],
        })
        expect(mockCountTasks).toHaveBeenCalledWith("cal-1")
      },
    )

    // Decision D12: without an account, nothing speaks of one.
    it.each([
      ["en", undefined],
      ["en", STATES.signedOut],
      ["en", STATES.accountDeleted],
      ["fr", undefined],
      ["fr", STATES.signedOut],
      ["fr", STATES.accountDeleted],
    ] as const)(
      "says nothing of an account in %s when there is none: %j",
      async (language, state) => {
        await i18n.changeLanguage(language)
        mockCountTasks.mockReturnValue(4)
        const page = <UserCalendarDetailScreen />
        await render(state ? inAccount(page, { state }) : page)
        const { title, message, buttons } = await pressDelete()
        const texts = [
          ...readTexts(screen.root!),
          title,
          message,
          ...buttons.map(({ text }) => text),
        ].join("\n")
        expect(message).toContain(HERE[language])
        expect(texts).not.toMatch(
          /account|sign(ed|ing)? |devices|compte|connect|appareils/i,
        )
      },
    )

    it("hides the calendar instead, and stays on the page", async () => {
      await render(<UserCalendarDetailScreen />)
      await pressDeleteAndChoose("Hide it instead")
      expect(actions.setVisible).toHaveBeenCalledWith("cal-1", false)
      expect(actions.remove).not.toHaveBeenCalled()
      expect(mockBack).not.toHaveBeenCalled()
      expect(
        screen.getByRole("switch", {
          name: "Show in Home and Calendar",
          checked: false,
        }),
      ).toBeTruthy()
    })

    it("does not offer to hide a calendar that is hidden already", async () => {
      mockUseUserCalendars.mockReturnValue([calendar({ visible: false })])
      await render(<UserCalendarDetailScreen />)
      const { buttons } = await pressDelete()
      expect(buttons.map(({ text }) => text)).toEqual(["Cancel", "Delete"])
    })
  })

  it("does nothing when the delete confirm is cancelled", async () => {
    await render(<UserCalendarDetailScreen />)
    const cancel = await pressDeleteAndChoose("Cancel")

    expect(cancel?.style).toBe("cancel")
    expect(cancel?.onPress).toBeUndefined()
    expect(actions.remove).not.toHaveBeenCalled()
    expect(mockBack).not.toHaveBeenCalled()
  })

  it("stays on the page without announcing when the delete write fails", async () => {
    const announceSpy = jest.spyOn(
      AccessibilityInfo,
      "announceForAccessibility",
    )
    actions.remove.mockResolvedValue(false)
    await render(<UserCalendarDetailScreen />)
    await pressDeleteAndChoose("Delete")

    expect(actions.remove).toHaveBeenCalledWith("cal-1")
    expect(announceSpy).not.toHaveBeenCalledWith("ENSEEIHT deleted")
    expect(mockBack).not.toHaveBeenCalled()
  })

  it("shows the write failure as the page's first alert", async () => {
    mockUseUserCalendarActions.mockReturnValue({ ...actions, failed: true })
    await render(<UserCalendarDetailScreen />)
    expect(screen.getByText("Couldn't update calendar")).toBeTruthy()
    expect(
      screen.getByTestId("user-calendars-write-error-message").props.children,
    ).toBe("We couldn't update your calendars. Please try again.")
    expect(
      screen
        .getAllByTestId(/^user-calendars?-(write-error-message|rename)$/)
        .map((node) => node.props.testID),
    ).toEqual(["user-calendars-write-error-message", "user-calendar-rename"])
  })

  it("opens the rename dialog seeded with the current name and closes it on cancel", async () => {
    await render(<UserCalendarDetailScreen />)
    expect(screen.queryByTestId("user-calendar-rename-dialog")).toBeNull()

    await fireEvent.press(screen.getByTestId("user-calendar-rename"))
    expect(screen.getByTestId("user-calendar-rename-dialog")).toBeTruthy()
    expect(screen.getByTestId("user-calendar-rename-input").props.value).toBe(
      "ENSEEIHT",
    )

    await fireEvent.press(screen.getByTestId("user-calendar-rename-cancel"))
    expect(screen.queryByTestId("user-calendar-rename-dialog")).toBeNull()
    expect(renameActions.rename).not.toHaveBeenCalled()
    expect(actions.remove).not.toHaveBeenCalled()
  })

  describe("of a calendar that the server no longer has", () => {
    const missing = () =>
      mockUseUserCalendars.mockReturnValue([
        calendar({ subscriptionId: "sub-1", unavailableSince: new Date() }),
      ])
    afterEach(async () => {
      await act(() => i18n.changeLanguage("en"))
    })

    it.each([
      [
        "en",
        "This calendar is no longer available",
        "Its last classes stay visible, but they are no longer updated.",
        "Add again ENSEEIHT",
        "Delete calendar",
      ],
      [
        "fr",
        "Ce calendrier n’est plus disponible",
        "Ses derniers cours restent affichés, mais ils ne sont plus mis à jour.",
        "Ajouter à nouveau ENSEEIHT",
        "Supprimer le calendrier",
      ],
    ])(
      "in %s, says so to everyone and offers to add it again or delete it",
      async (locale, title, message, addAgain, deletion) => {
        await i18n.changeLanguage(locale)
        const announce = jest.spyOn(
          AccessibilityInfo,
          "announceForAccessibilityWithOptions",
        )
        missing()
        await render(<UserCalendarDetailScreen />)
        expect(screen.getByText(title)).toBeTruthy()
        expect(
          screen.getByTestId("user-calendar-missing-message").props.children,
        ).toBe(message)
        expect(announce).toHaveBeenCalledWith(`${title}. ${message}`, {
          queue: true,
        })
        expect(screen.getByRole("button", { name: addAgain })).toBeTruthy()
        expect(screen.getAllByRole("button", { name: deletion })).toHaveLength(
          1,
        )
      },
    )

    it("does not promise cached classes before the first download", async () => {
      mockUseUserCalendars.mockReturnValue([
        calendar({
          subscriptionId: "sub-1",
          unavailableSince: new Date(),
          awaitingClasses: true,
        }),
      ])
      await render(<UserCalendarDetailScreen />)
      expect(
        screen.getByTestId("user-calendar-missing-message"),
      ).toHaveTextContent("Add this calendar again to download its classes.")
      expect(screen.getByTestId("user-calendar-add-again")).toBeOnTheScreen()
    })

    it("opens the import, which knows the calendar it adds again", async () => {
      missing()
      await render(<UserCalendarDetailScreen />)
      await fireEvent.press(screen.getByTestId("user-calendar-add-again"))
      expect(mockPush).toHaveBeenCalledWith({
        pathname: "/onboarding/school",
        params: {
          source: "calendar-management",
          missingSubscription: "sub-1",
          school: "sch-1",
        },
      })
    })

    it("shows its name without a way to change it", async () => {
      missing()
      await render(<UserCalendarDetailScreen />)
      expect(screen.queryByTestId("user-calendar-rename")).toBeNull()
      const row = screen.getByTestId("user-calendar-name")
      expect(row.props).toMatchObject({
        accessibilityValue: { text: "ENSEEIHT" },
      })
      await fireEvent.press(row)
      expect(screen.queryByTestId("user-calendar-rename-dialog")).toBeNull()
    })

    it("closes the open rename for good, and sends nothing", async () => {
      const view = await render(<UserCalendarDetailScreen />)
      await fireEvent.press(screen.getByTestId("user-calendar-rename"))
      expect(screen.getByTestId("user-calendar-rename-dialog")).toBeTruthy()
      missing()
      await view.rerender(<UserCalendarDetailScreen />)
      expect(screen.queryByTestId("user-calendar-rename-dialog")).toBeNull()
      mockUseUserCalendars.mockReturnValue([calendar()])
      await view.rerender(<UserCalendarDetailScreen />)
      expect(screen.queryByTestId("user-calendar-rename-dialog")).toBeNull()
      expect(renameActions.rename).not.toHaveBeenCalled()
    })

    it("deletes it from this device", async () => {
      missing()
      await render(<UserCalendarDetailScreen />)
      await pressDeleteAndChoose("Delete")
      expect(actions.remove).toHaveBeenCalledWith("cal-1")
    })
  })

  it("says nothing of the kind for a calendar that is there", async () => {
    await render(<UserCalendarDetailScreen />)
    expect(screen.queryByTestId("user-calendar-missing-message")).toBeNull()
    expect(screen.queryByTestId("user-calendar-add-again")).toBeNull()
  })

  describe("of a calendar that can no longer be refreshed", () => {
    /** Two weeks ago, in the middle of the day. */
    const since = new Date(2026, 11, 1, 12)
    const stop = (problem: Partial<RefreshProblem> = {}) => {
      mockUseUserCalendars.mockReturnValue([
        calendar({ subscriptionId: "sub-1" }),
      ])
      saveRefreshProblems(
        new Map([
          [
            "cal-1",
            {
              state: "link_dead",
              since: since.toISOString(),
              isEmpty: false,
              needsNewLink: true,
              ...problem,
            },
          ],
        ]),
      )
    }
    const silent = { state: "school_silent", needsNewLink: false } as const

    beforeEach(() => {
      jest.useFakeTimers({ now: new Date(2026, 11, 15, 12) })
    })
    afterEach(async () => {
      jest.useRealTimers()
      await act(() => i18n.changeLanguage("en"))
    })

    it.each([
      [
        "a dead link",
        {},
        "Ses cours ne sont plus mis à jour depuis le 1er décembre. Récupérez un nouveau lien auprès de votre école.",
        true,
      ],
      [
        "a calendar that is empty now",
        { isEmpty: true },
        "Nous n’y trouvons plus aucun cours depuis le 1er décembre. Si vos cours sont terminés, vous n’avez rien à faire. Sinon, récupérez un nouveau lien auprès de votre école.",
        true,
      ],
      [
        "a silent school",
        silent,
        "Ses cours ne sont plus mis à jour depuis le 1er décembre. Vos derniers cours restent affichés, et ils se mettront à jour dès que votre école répondra. Vous n’avez rien à faire.",
        false,
      ],
      [
        "a school silent for long",
        {
          ...silent,
          since: new Date(2025, 2, 8, 12).toISOString(),
          needsNewLink: true,
        },
        "Ses cours ne sont plus mis à jour depuis le 8 mars 2025. L’adresse a peut-être changé : récupérez un nouveau lien auprès de votre école.",
        true,
      ],
    ])("says what to do for %s", async (_, problem, message, hasNewLink) => {
      await i18n.changeLanguage("fr")
      stop(problem)
      await render(<UserCalendarDetailScreen />)
      expect(
        screen.getByTestId("user-calendar-stopped-message").props.children,
      ).toBe(message)
      expect(screen.queryByTestId("user-calendar-new-link") !== null).toBe(
        hasNewLink,
      )
      expect(screen.getAllByTestId("user-calendar-delete")).toHaveLength(1)
    })

    it("opens the guide of its school, for the same calendar", async () => {
      stop()
      await render(<UserCalendarDetailScreen />)
      await fireEvent.press(
        screen.getByRole("button", { name: "Get a new link for ENSEEIHT" }),
      )
      expect(mockPush).toHaveBeenCalledWith({
        pathname: "/onboarding/school",
        params: {
          source: "calendar-management",
          missingSubscription: "sub-1",
          school: "sch-1",
        },
      })
    })

    it("can still be renamed, and does not interrupt", async () => {
      const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility")
      stop()
      await render(<UserCalendarDetailScreen />)
      expect(announce).not.toHaveBeenCalled()
      await fireEvent.press(screen.getByTestId("user-calendar-rename"))
      expect(screen.getByTestId("user-calendar-rename-dialog")).toBeTruthy()
    })

    it("is read once its page was opened", async () => {
      stop()
      await render(<UserCalendarDetailScreen />)
      expect(readRefreshProblems().get("cal-1")?.isRead).toBe(true)
      expect(screen.getByTestId("user-calendar-stopped-message")).toBeTruthy()
    })

    it("looks old beside a working one of its school, and is only deleted by the student", async () => {
      stop()
      mockUseUserCalendars.mockReturnValue([
        calendar({ subscriptionId: "sub-1" }),
        calendar({ id: "cal-2", name: "L3", lastUpdatedAt: new Date() }),
      ])
      await render(<UserCalendarDetailScreen />)
      expect(screen.getByText("This calendar looks old")).toBeTruthy()
      expect(
        screen.getByTestId("user-calendar-stopped-message").props.children,
      ).toBe(
        "Its classes have not been updated since 1 December, but “L3” works. If you no longer need this one, you can delete it.",
      )
      expect(actions.remove).not.toHaveBeenCalled()
      await pressDeleteAndChoose("Delete")
      expect(actions.remove).toHaveBeenCalledWith("cal-1")
    })

    it("does not call it old beside one that has no new class either", async () => {
      stop()
      mockUseUserCalendars.mockReturnValue([
        calendar({ subscriptionId: "sub-1" }),
        calendar({
          id: "cal-2",
          name: "L3",
          lastUpdatedAt: new Date(Date.now() - 6 * 24 * 60 * 60 * 1000),
        }),
      ])
      await render(<UserCalendarDetailScreen />)
      expect(screen.getByTestId("user-calendar-stopped-message")).toBeTruthy()
      expect(screen.queryByText("This calendar looks old")).toBeNull()
    })

    it.each([
      [true, "To add it again, you will need a new link."],
      [false, "You can add it again later with its link."],
    ])(
      "before a deletion, says how to add it again: new link %s",
      async (needsNewLink, sentence) => {
        stop({ needsNewLink })
        const alertSpy = jest.spyOn(Alert, "alert")
        await render(<UserCalendarDetailScreen />)
        await fireEvent.press(screen.getByTestId("user-calendar-delete"))
        expect(alertSpy.mock.lastCall?.[1]).toBe(
          `“ENSEEIHT” will disappear from this device. ${sentence}`,
        )
      },
    )

    it("says only that it is gone when the server no longer has it", async () => {
      stop()
      mockUseUserCalendars.mockReturnValue([
        calendar({ unavailableSince: new Date("2026-12-14T08:00:00.000Z") }),
      ])
      await render(<UserCalendarDetailScreen />)
      expect(screen.getByTestId("user-calendar-missing-message")).toBeTruthy()
      expect(screen.queryByTestId("user-calendar-stopped-message")).toBeNull()
    })
  })

  it("in French, says that the deletion is for this device only", async () => {
    await i18n.changeLanguage("fr")
    const alertSpy = jest.spyOn(Alert, "alert")
    await render(<UserCalendarDetailScreen />)
    await fireEvent.press(screen.getByTestId("user-calendar-delete"))
    expect(alertSpy.mock.lastCall?.[1]).toBe(
      "« ENSEEIHT » disparaîtra de cet appareil. Vous pourrez l’ajouter à nouveau plus tard avec son lien.",
    )
    await act(() => i18n.changeLanguage("en"))
  })

  describe("on Android", () => {
    usePlatform("android")

    it("keeps the same rows, switch, and destructive action", async () => {
      await render(<UserCalendarDetailScreen />)
      expect(screen.getByTestId("user-calendar-rename")).toBeTruthy()
      await fireEvent(
        screen.getByTestId("user-calendar-visibility-cal-1"),
        "valueChange",
        false,
      )
      expect(actions.setVisible).toHaveBeenCalledWith("cal-1", false)
      await pressDeleteAndChoose("Delete")
      expect(actions.remove).toHaveBeenCalledWith("cal-1")
    })
  })
})
