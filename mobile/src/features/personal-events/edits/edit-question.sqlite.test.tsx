/** @jest-environment ./jest/node-environment.js */

import { recordError } from "@react-native-firebase/crashlytics"
import { act, fireEvent, render, screen } from "@testing-library/react-native"
import type {
  EventFormValues,
  SeriesEdit,
} from "@timecalendar/client-core/events"
import { useEffect } from "react"
import { AccessibilityInfo, ActionSheetIOS, Alert } from "react-native"

import { addTask, setTaskDone } from "@/features/event-checklists/data"
import {
  GONE_AFTER_MS,
  ofSeenDate,
  tellMoved,
} from "@/features/personal-events/data"
import i18n from "@/i18n"
import {
  clearAppDatabase,
  dump,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { usePlatform } from "@/test-support/platform"
import { pressTogether } from "@/test-support/press-together"
import { questionTakesAnswers } from "@/test-support/question"
import {
  deletion,
  editDates,
  linesShown,
  moveBy,
  moveHours,
  rename,
  requestOn,
  stopHere,
} from "@/test-support/series-requests"
import { readTaskRows, saveEvents } from "@/test-support/task-database"
import { BASKET, DENTIST, otherRule } from "@/test-support/weekly-series"
import { Colors } from "@/theme"

import { runEdit } from "./run-edit"
import { NEW_FOR_MS, usePersonalEventEdit } from "./use-personal-event-edit"

// The question on each system, on the real database: what it says, what it writes, and
// what happens when the events change while it is open.

const mockScreens = new Set<() => void>()
jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => () => void) =>
    jest.requireActual<typeof import("react")>("react").useEffect(() => {
      const leave = effect()
      mockScreens.add(leave)
      return () => {
        mockScreens.delete(leave)
        leave()
      }
    }, [effect]),
}))
/** Another screen comes over this one, or its tab is left. */
const leaveScreen = () =>
  act(async () => mockScreens.forEach((leave) => leave()))
jest.mock("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }))
jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")
jest.mock("@/features/settings/prefs", () => ({
  ...jest.requireActual<object>("@/features/settings/prefs"),
  useDisplayZone: () => "Europe/Paris",
}))

/** Thursdays from 17 September to 17 December: 14 dates, and 4 of them are over. */
const PRACTICE = {
  ...BASKET,
  title: "Basket",
  startsAt: "2026-09-17T16:30:00.000Z",
  endsAt: "2026-09-17T18:00:00.000Z",
  repeat: otherRule({ from: "2026-09-17" }),
}
const NOW = new Date("2026-10-14T08:00:00Z")

let database: NodeExpoDatabase
const alert = jest.spyOn(Alert, "alert")
const sheet = jest.spyOn(ActionSheetIOS, "showActionSheetWithOptions")
const dismissSheet = jest.spyOn(ActionSheetIOS, "dismissActionSheet")
const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility")

beforeAll(async () => {
  database = await migrateAppDatabase()
})
beforeEach(async () => {
  jest.useFakeTimers({ now: NOW, doNotFake: ["queueMicrotask", "nextTick"] })
  alert.mockReset()
  sheet.mockReset()
  dismissSheet.mockReset()
  announce.mockReset()
  jest.mocked(recordError).mockClear()
  await i18n.changeLanguage("fr")
  clearAppDatabase(database)
  saveEvents({ rows: [PRACTICE], marks: [] })
})
afterEach(async () => {
  jest.useRealTimers()
  await i18n.changeLanguage("en")
})

type Edit = ReturnType<typeof usePersonalEventEdit>
let edit: Edit
let outcome: string | null

function Harness({ isAway }: { isAway?: boolean }) {
  const current = usePersonalEventEdit({ isAway })
  useEffect(() => {
    edit = current
  })
  return current.question
}

async function ask(
  day: string,
  editOf: (opened: EventFormValues) => SeriesEdit,
  title = "Basket",
) {
  outcome = null
  const { edit: wanted, ...seen } = requestOn(day, editOf)
  await act(async () => {
    void edit
      .start({
        date: ofSeenDate(seen),
        title,
        edit: wanted,
      })
      .then((result) => (outcome = result))
  })
}
async function start(...edit: Parameters<typeof ask>) {
  await ask(...edit)
  await questionTakesAnswers()
}

const TESTID = "personal-event-scope"
const press = async (part: string) => {
  await fireEvent.press(screen.getByTestId(`${TESTID}-${part}`))
}
const rowTexts = (answer: string) => screen.getByTestId(`${TESTID}-${answer}`)
const titleShown = () => screen.getByRole("header")

describe("on Android", () => {
  usePlatform("android")

  it("asks which dates to delete, and tells what each answer is about", async () => {
    await render(<Harness />)
    await start("10-15", deletion)
    expect(titleShown()).toHaveTextContent("Supprimer « Basket » ?")
    expect(rowTexts("this")).toHaveTextContent(
      "Cet événementJeu. 15 octobre 2026",
    )
    expect(rowTexts("following")).toHaveTextContent(
      "Cet événement et les suivantsDu 15 oct. au 17 déc. 202610 événements",
    )
    expect(rowTexts("all")).toHaveTextContent(
      "Tous les événementsDu 17 sept. au 17 déc. 202614 événements, dont 4 passés",
    )
    expect(screen.getAllByRole("radio")[0]).toBeSelected()
    const confirm = screen.getByTestId(`${TESTID}-confirm`)
    expect(confirm).toHaveTextContent("Supprimer")
    expect(confirm.props.colors).toEqual({
      contentColor: Colors.light.destructiveAction,
    })
    await press("following")
    expect(confirm).toHaveTextContent("Supprimer 10 événements")
    expect(outcome).toBeNull()

    await press("confirm")
    expect(outcome).toBe("saved")
    expect(linesShown()).toHaveLength(4)
    expect(screen.queryByTestId(TESTID)).toBeNull()
  })

  it("asks it in English", async () => {
    await i18n.changeLanguage("en")
    await render(<Harness />)
    await start("10-15", rename)
    expect(titleShown()).toHaveTextContent("Change “Basket”?")
    expect(rowTexts("this")).toHaveTextContent("This eventThu, Oct 15, 2026")
    expect(rowTexts("following")).toHaveTextContent(
      "This and following eventsOct 15 to Dec 17, 202610 events",
    )
    expect(rowTexts("all")).toHaveTextContent(
      "All eventsSep 17 to Dec 17, 202614 events, 4 in the past",
    )
    const confirm = screen.getByTestId(`${TESTID}-confirm`)
    expect(confirm).toHaveTextContent("Save")
    expect(confirm.props.colors).toBeUndefined()
    await press("confirm")
    expect(linesShown().filter((line) => line.includes("Handball"))).toEqual([
      "10-15 Handball",
    ])
  })

  it.each(["cancel", "back"])("writes nothing on %s", async (way) => {
    await render(<Harness />)
    const before = dump(database)
    await start("10-15", rename)
    await press("all")
    if (way === "cancel") await press("cancel")
    else await fireEvent(screen.getByTestId(TESTID), "dismissRequest")
    expect(outcome).toBe("cancelled")
    expect(dump(database)).toEqual(before)
    expect(screen.queryByTestId(TESTID)).toBeNull()
  })

  it("does not offer the following ones on the first date", async () => {
    await render(<Harness />)
    await start("09-17", deletion)
    expect(screen.queryByTestId(`${TESTID}-following`)).toBeNull()
    expect(screen.getAllByRole("radio")).toHaveLength(2)
  })

  it.each([
    ["a change", rename],
    ["a deletion", deletion],
  ])(
    "does not offer the following ones on the last date, %s",
    async (_, of) => {
      await render(<Harness />)
      await start("12-17", of)
      expect(rowTexts("this")).toHaveTextContent(/17 décembre 2026/)
      expect(screen.queryByTestId(`${TESTID}-following`)).toBeNull()
      expect(screen.getAllByRole("radio")).toHaveLength(2)
      await press("cancel")

      // The one before it is the last date once this one is removed.
      await start("12-10", of)
      expect(screen.getAllByRole("radio")).toHaveLength(3)
      await press("cancel")
      editDates("12-17", deletion, "this")
      await start("12-10", of)
      expect(screen.queryByTestId(`${TESTID}-following`)).toBeNull()
    },
  )

  it("tells the tasks that go with the answer that is picked, aloud too", async () => {
    editDates("10-15", rename, "this")
    const own = requestOn("10-15", deletion).event
    addTask(own, "Chaussures")
    addTask(own, "Eau")
    await render(<Harness />)
    await start("10-22", deletion)
    expect(screen.queryByText(/tâche/)).toBeNull()
    await press("all")
    expect(
      screen.getByText("2 tâches seront aussi supprimées."),
    ).toBeOnTheScreen()
    expect(announce).toHaveBeenLastCalledWith(
      "2 tâches seront aussi supprimées.",
    )
  })

  it("asks again when the dates changed, and takes no answer at once", async () => {
    await render(<Harness />)
    await start("10-15", deletion)
    await press("all")
    editDates("12-17", deletion, "this")
    await press("confirm")
    expect(linesShown()).toHaveLength(13)
    expect(outcome).toBeNull()
    const changed =
      "Ces événements ont changé entre-temps. Vérifiez votre choix."
    expect(screen.getByTestId(`${TESTID}-notice`)).toHaveTextContent(changed)
    expect(announce).toHaveBeenCalledWith(changed)
    // What the student picked is still picked, and says the new number.
    const confirm = () => screen.getByTestId(`${TESTID}-confirm`)
    expect(confirm()).toHaveTextContent("Supprimer 13 événements")
    expect(confirm()).toBeDisabled()
    await press("confirm")
    expect(linesShown()).toHaveLength(13)
    await act(async () => jest.advanceTimersByTime(NEW_FOR_MS))
    await press("confirm")
    expect(outcome).toBe("saved")
    expect(linesShown()).toEqual([])
  })

  it("does not write the only date that is left without a word", async () => {
    await render(<Harness />)
    await start("10-15", rename)
    editDates("10-22", deletion, "following")
    editDates("10-08", deletion, "this")
    for (const day of ["09-17", "09-24", "10-01"])
      editDates(day, deletion, "this")
    await press("confirm")
    expect(outcome).toBe("changed")
    expect(edit.failure).toEqual({ deed: "change", reason: "changed" })
    expect(linesShown()).toEqual(["10-15 Basket"])
    expect(screen.queryByTestId(TESTID)).toBeNull()
  })

  it("asks to confirm when there is one answer", async () => {
    editDates("11-05", rename, "this")
    await render(<Harness />)
    await start("10-15", stopHere)
    expect(titleShown()).toHaveTextContent("Supprimer les dates suivantes ?")
    expect(screen.queryAllByRole("radio")).toEqual([])
    expect(
      screen.getByText(
        "Les dates que vous avez modifiées ou qui ont des tâches resteront.",
      ),
    ).toBeOnTheScreen()
    expect(screen.getByTestId(`${TESTID}-confirm`)).toHaveTextContent(
      "Supprimer",
    )
    await press("confirm")
    expect(outcome).toBe("saved")
    expect(linesShown().slice(-2)).toEqual(["10-15 Basket", "11-05 Handball"])
  })

  it("has no number and no last date without an end", async () => {
    const repeat = otherRule({ from: "2026-10-01", until: null })
    const first = {
      startsAt: "2026-10-01T16:30:00.000Z",
      endsAt: "2026-10-01T18:00:00.000Z",
    }
    saveEvents({ rows: [{ ...PRACTICE, ...first, repeat }], marks: [] })
    await render(<Harness />)
    await start("10-15", deletion)
    expect(rowTexts("following")).toHaveTextContent(
      "Cet événement et les suivantsÀ partir du 15 octobre 2026",
    )
    expect(rowTexts("all")).toHaveTextContent(
      "Tous les événementsÀ partir du 1er octobre 2026",
    )
    await press("all")
    expect(screen.getByTestId(`${TESTID}-confirm`)).toHaveTextContent(
      "Supprimer",
    )
  })

  it("names both years when there are two", async () => {
    const repeat = otherRule({ from: "2026-09-17", until: "2027-01-07" })
    saveEvents({ rows: [{ ...PRACTICE, repeat }], marks: [] })
    await render(<Harness />)
    await start("10-15", deletion)
    expect(rowTexts("following")).toHaveTextContent(
      /Du 15 oct. 2026 au 7 janv. 2027/,
    )
  })

  const part = (id: string) => screen.getByTestId(`${TESTID}-${id}`)

  it.each([
    ["a change", rename],
    ["a deletion", deletion],
  ])(
    "writes the last answer, confirmed before it is drawn: %s",
    async (_, editOf) => {
      const basket = () =>
        linesShown().filter((line) => line.includes("Basket")).length
      await render(<Harness />)
      await start("10-15", editOf)
      await press("all")
      await pressTogether(part("this"), part("confirm"))
      expect(outcome).toBe("saved")
      expect(basket()).toBe(13)

      await start("10-22", editOf)
      await press("all")
      await pressTogether(part("following"), part("confirm"))
      expect(outcome).toBe("saved")
      expect(basket()).toBe(4)
    },
  )

  it.each([
    ["the first question", false],
    ["a question asked again", true],
  ])("takes an answer picked as %s starts to take one", async (_, isAgain) => {
    await render(<Harness />)
    await ask("10-15", deletion)
    if (isAgain) {
      await act(async () => jest.advanceTimersByTime(NEW_FOR_MS))
      editDates("12-17", deletion, "this")
      await press("confirm")
      expect(part("notice")).toBeOnTheScreen()
    }
    const { onClick } = part("following").props as {
      onClick: (event: object) => void
    }
    await act(async () => {
      jest.advanceTimersByTime(NEW_FOR_MS)
      onClick({})
    })
    expect(part("following")).toBeSelected()
    await press("confirm")
    expect(outcome).toBe("saved")
    expect(linesShown()).toHaveLength(4)
  })

  it("does not come back for an answer picked with Cancel", async () => {
    await render(<Harness />)
    const before = dump(database)
    await start("10-15", deletion)
    const [cancel, all] = ["cancel", "all"].map(
      (id) => (part(id).props as { onClick: (event: object) => void }).onClick,
    )
    await act(async () => {
      cancel?.({})
      // The question ends, and is still on the screen.
      while (outcome === null) await Promise.resolve()
      all?.({})
    })
    expect(outcome).toBe("cancelled")
    expect(screen.queryByTestId(TESTID)).toBeNull()
    expect(dump(database)).toEqual(before)
  })

  it("closes the question with its screen, and writes nothing", async () => {
    const view = await render(<Harness />)
    const before = dump(database)
    await start("10-15", deletion)
    await leaveScreen()
    expect(outcome).toBe("cancelled")
    expect(screen.queryByTestId(TESTID)).toBeNull()

    await start("10-15", deletion)
    expect(screen.getByTestId(TESTID)).toBeOnTheScreen()
    // The date of the screen shows no more.
    await view.rerender(<Harness isAway />)
    expect(outcome).toBe("cancelled")
    expect(screen.queryByTestId(TESTID)).toBeNull()
    expect(dump(database)).toEqual(before)
    expect(edit.failure).toBeNull()
  })

  it("asks one thing at a time", async () => {
    await render(<Harness />)
    await ask("10-15", deletion)
    await ask("10-22", deletion)
    expect(outcome).toBe("cancelled")
    expect(rowTexts("this")).toHaveTextContent(/15 octobre/)
  })
})

describe("on iPhone", () => {
  usePlatform("ios")

  const lastSheet = () => {
    const call = sheet.mock.lastCall
    if (!call) throw new Error("No action sheet")
    const [options, answer] = call
    return {
      options,
      answer: (index: number) => act(async () => answer(index)),
    }
  }

  it("asks with the sheet of the system, where nothing is picked", async () => {
    await render(<Harness />)
    await start("10-15", deletion)
    expect(lastSheet().options).toEqual({
      title: "Supprimer «\u00a0Basket\u00a0»\u00a0?",
      message: "Jeu. 15 octobre 2026\n4 des 14 événements sont passés.",
      options: [
        "Cet événement",
        "Cet événement et les suivants (10)",
        "Tous les événements (14)",
        "Annuler",
      ],
      cancelButtonIndex: 3,
      destructiveButtonIndex: [0, 1, 2],
    })
    await lastSheet().answer(1)
    expect(outcome).toBe("saved")
    expect(linesShown()).toHaveLength(4)
  })

  it("asks it in English, and says that tasks go with their dates", async () => {
    await i18n.changeLanguage("en")
    editDates("10-15", moveBy(1), "this")
    addTask(requestOn("10-16", deletion).event, "Shoes")
    await render(<Harness />)
    await start("10-16", deletion)
    expect(lastSheet().options).toMatchObject({
      title: "Delete “Basket”?",
      message:
        "Fri, Oct 16, 2026\n4 of the 14 events are in the past.\n" +
        "Tasks of the deleted dates will be deleted too.",
      options: [
        "This event",
        "This and following events (10)",
        "All events (14)",
        "Cancel",
      ],
    })
  })

  it("changes in the usual color, and writes nothing on Annuler", async () => {
    await render(<Harness />)
    const before = dump(database)
    await start("10-15", rename)
    expect(lastSheet().options.title).toBe(
      "Modifier «\u00a0Basket\u00a0»\u00a0?",
    )
    expect(lastSheet().options.destructiveButtonIndex).toBeUndefined()
    await lastSheet().answer(3)
    expect(outcome).toBe("cancelled")
    expect(dump(database)).toEqual(before)
  })

  it("asks to confirm when there is one answer", async () => {
    await render(<Harness />)
    await start("10-15", stopHere)
    expect(sheet).not.toHaveBeenCalled()
    expect(alert).toHaveBeenCalledWith(
      "Supprimer les dates suivantes ?",
      "Du 22 oct. au 17 déc. 2026\n9 événements",
      [
        expect.objectContaining({ text: "Annuler", style: "cancel" }),
        expect.objectContaining({ text: "Supprimer", style: "destructive" }),
      ],
    )
    await act(async () => alert.mock.lastCall?.[2]?.[1]?.onPress?.())
    expect(outcome).toBe("saved")
    expect(linesShown().at(-1)).toBe("10-15 Basket")
  })

  it("asks again when the dates changed, and not for a double tap", async () => {
    await render(<Harness />)
    await start("10-15", deletion)
    editDates("12-17", deletion, "this")
    await lastSheet().answer(1)
    expect(lastSheet().options.message).toBe(
      "Ces événements ont changé entre-temps. Vérifiez votre choix.\n" +
        "Jeu. 15 octobre 2026\n4 des 13 événements sont passés.",
    )
    // The second tap was for the question before.
    await lastSheet().answer(1)
    expect(sheet).toHaveBeenCalledTimes(3)
    expect(linesShown()).toHaveLength(13)
    jest.advanceTimersByTime(NEW_FOR_MS)
    await lastSheet().answer(1)
    expect(outcome).toBe("saved")
    expect(linesShown()).toHaveLength(4)
  })

  it.each(["left", "closed"])(
    "does nothing with an answer to a page that is %s",
    async (way) => {
      const view = await render(<Harness />)
      const before = dump(database)
      await start("10-15", deletion)
      const late = lastSheet()
      if (way === "left") await leaveScreen()
      else await view.unmount()
      expect(outcome).toBe("cancelled")
      expect(dismissSheet).toHaveBeenCalledTimes(1)
      await late.answer(2)
      expect(dump(database)).toEqual(before)
      expect(sheet).toHaveBeenCalledTimes(1)
    },
  )

  it("does not ask again for a page that is left", async () => {
    await render(<Harness />)
    await start("10-15", deletion)
    editDates("12-17", deletion, "this")
    await lastSheet().answer(1)
    expect(sheet).toHaveBeenCalledTimes(2)
    const late = lastSheet()
    await leaveScreen()
    await late.answer(1)
    expect(sheet).toHaveBeenCalledTimes(2)
    expect(linesShown()).toHaveLength(13)
  })

  it("asks once for two quick presses", async () => {
    await render(<Harness />)
    await ask("10-15", deletion)
    await ask("10-15", deletion)
    await questionTakesAnswers()
    expect(outcome).toBe("cancelled")
    expect(sheet).toHaveBeenCalledTimes(1)
    await lastSheet().answer(0)
    expect(linesShown()).toHaveLength(13)
    expect(dismissSheet).not.toHaveBeenCalled()
  })
})

describe("an event that shows once", () => {
  beforeEach(() => {
    clearAppDatabase(database)
    saveEvents({ rows: [DENTIST], marks: [] })
  })
  const answer = (index: number) =>
    act(async () => alert.mock.lastCall?.[2]?.[index]?.onPress?.())

  it("is not touched by an edit that comes before the end of the one before", async () => {
    await render(<Harness />)
    const start = ({ edit: wanted, ...seen }: ReturnType<typeof requestOn>) =>
      edit.start({ date: ofSeenDate(seen), title: "Dentist", edit: wanted })
    const [changed, deleted] = [rename, deletion].map((editOf) =>
      requestOn("10-27", editOf),
    )
    const outcomes: string[] = []
    await act(async () => {
      outcomes.push(...(await Promise.all([start(changed!), start(deleted!)])))
    })
    expect(outcomes).toEqual(["saved", "cancelled"])
    expect(alert).not.toHaveBeenCalled()
    expect(linesShown()).toEqual(["10-27 Handball"])
  })

  it("is changed without a word", async () => {
    await render(<Harness />)
    await start("10-27", rename, "Dentist")
    expect(outcome).toBe("saved")
    expect(alert).not.toHaveBeenCalled()
    expect(sheet).not.toHaveBeenCalled()
    expect(linesShown()).toEqual(["10-27 Handball"])
  })

  it("is deleted after the usual confirmation", async () => {
    await render(<Harness />)
    await start("10-27", deletion, "Dentist")
    expect(alert).toHaveBeenCalledWith(
      "Supprimer l’événement ?",
      "Cet événement sera supprimé définitivement.",
      expect.any(Array),
      undefined,
    )
    await answer(0)
    expect(outcome).toBe("cancelled")
    await start("10-27", deletion, "Dentist")
    await answer(1)
    expect(outcome).toBe("saved")
    expect(linesShown()).toEqual([])
  })

  it("can be asked again after a confirmation that closed without a word", async () => {
    // The escape gesture of VoiceOver.
    await render(<Harness />)
    await start("10-27", deletion, "Dentist")
    const closed = alert.mock.lastCall
    jest.advanceTimersByTime(NEW_FOR_MS)
    await start("10-27", deletion, "Dentist")
    expect(alert).toHaveBeenCalledTimes(2)
    await act(async () => closed?.[2]?.[1]?.onPress?.())
    expect(linesShown()).toEqual(["10-27 Dentist"])
    await answer(1)
    expect(linesShown()).toEqual([])
  })

  it.each([
    ["fr", 1, "1 tâche sera aussi supprimée."],
    ["fr", 2, "2 tâches seront aussi supprimées."],
    ["en", 2, "2 tasks will also be deleted."],
  ])(
    "says in the confirmation that its tasks go too (%s, %i)",
    async (language, count, words) => {
      await i18n.changeLanguage(language)
      const tasks = ["Card", "X-ray"].slice(0, count)
      // One that is done goes too.
      for (const text of tasks) setTaskDone(addTask(DENTIST.uid, text), true)
      await render(<Harness />)
      await start("10-27", deletion, "Dentist")
      const [, message] = alert.mock.lastCall!
      expect(message).toBe(
        `${i18n.t("personalEvents.form.deleteConfirmation.message")}\n${words}`,
      )
      expect(readTaskRows().size).toBe(count)
      await answer(1)
      expect(linesShown()).toEqual([])
      expect(readTaskRows().size).toBe(0)
    },
  )

  it("is not deleted by an answer to a page that is left", async () => {
    // An app cannot close an alert of the system.
    await render(<Harness />)
    await start("10-27", deletion, "Dentist")
    await leaveScreen()
    await answer(1)
    expect(outcome).toBe("cancelled")
    expect(linesShown()).toEqual(["10-27 Dentist"])
  })

  describe("on Android", () => {
    usePlatform("android")

    it("stays when the confirmation is left with the back button", async () => {
      await render(<Harness />)
      await start("10-27", deletion, "Dentist")
      const options = alert.mock.lastCall?.[3]
      expect(options?.cancelable).toBe(true)
      await act(async () => options?.onDismiss?.())
      expect(outcome).toBe("cancelled")
      expect(linesShown()).toEqual(["10-27 Dentist"])
      await start("10-27", deletion, "Dentist")
      expect(alert).toHaveBeenCalledTimes(2)
    })
  })

  it("stays when it left the day of the screen", async () => {
    await render(<Harness />)
    await start("10-27", deletion, "Dentist")
    editDates("10-27", moveBy(2), "this")
    await answer(1)
    expect(outcome).toBe("changed")
    expect(edit.failure).toEqual({ deed: "remove", reason: "changed" })
    expect(linesShown()).toEqual(["10-29 Dentist"])
  })

  it.each([
    ["deleted elsewhere is deleted", deletion, "saved"],
    ["deleted elsewhere is not made again by a change", rename, "failed"],
  ])("%s", async (_, editOf, wanted) => {
    const { edit: values, ...seen } = requestOn("10-27", editOf)
    editDates("10-27", deletion, "this")
    await render(<Harness />)
    await act(async () => {
      const date = ofSeenDate(seen)
      outcome = await edit.start({ date, title: "Dentist", edit: values })
    })
    expect(outcome).toBe(wanted)
    expect(linesShown()).toEqual([])
  })

  it("reports a phone that cannot write, and says so", async () => {
    await render(<Harness />)
    await start("10-27", deletion, "Dentist")
    database.onExecute = (source) => {
      if (/^delete from /iu.test(source)) throw new Error("disk full")
    }
    await answer(1)
    database.onExecute = undefined
    expect(outcome).toBe("failed")
    expect(edit.failure).toEqual({ deed: "remove", reason: "failed" })
    expect(recordError).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ message: expect.stringMatching(/disk full/) }),
    )
    // The next one that is written takes the message away.
    await start("10-27", deletion, "Dentist")
    await answer(1)
    expect(edit.failure).toBeNull()
  })
})

describe("asked from a list, which follows no date", () => {
  const hidden = (day: string) => [
    { date: { event: PRACTICE.uid, day }, hidden: true },
  ]
  /** The date goes, for longer than a screen waits, and all is as before. */
  const goAndComeBack = async (ms: number, isAsleep = false) => {
    const stored = { rows: [PRACTICE, DENTIST], marks: [] }
    for (const [content, wait] of [
      [{ rows: [PRACTICE], marks: hidden("2026-10-15") }, ms],
      [stored, 0],
    ] as const) {
      await act(async () => {
        saveEvents(content)
        jest.advanceTimersByTime(0)
      })
      // An app that sleeps runs no timer.
      if (isAsleep) jest.setSystemTime(Date.now() + wait)
      else await act(async () => jest.advanceTimersByTime(wait))
    }
  }
  const answers = {
    "10-15": () => act(async () => sheet.mock.lastCall?.[1](0)),
    "10-27": () => act(async () => alert.mock.lastCall?.[2]?.[1]?.onPress?.()),
  }
  beforeEach(() => saveEvents({ rows: [PRACTICE, DENTIST], marks: [] }))

  it.each([
    ["10-15", "is awake"],
    ["10-27", "is awake"],
    ["10-15", "sleeps"],
    ["10-27", "sleeps"],
  ] as const)(
    "writes nothing once the date of %s was missing for too long, while the app %s",
    async (day, app) => {
      await render(<Harness />)
      await start(day, deletion)
      await act(async () => jest.advanceTimersByTime(0))
      await goAndComeBack(GONE_AFTER_MS, app === "sleeps")
      const before = dump(database)
      await answers[day]()
      expect(outcome).toBe("changed")
      expect(edit.failure).toEqual({ deed: "remove", reason: "changed" })
      expect(dump(database)).toEqual(before)

      // Asked again, it is another question.
      await start(day, deletion)
      await answers[day]()
      expect(outcome).toBe("saved")
    },
  )

  /** The student writes on that date, on the screen under the question. */
  const writeHere = async (editOf: typeof rename) => {
    const request = requestOn("10-15", editOf)
    const written = await runEdit(request, "Europe/Paris", {
      confirmDeletion: async () => true,
      askWhich: async () => "this",
      onMoved: (shown) => tellMoved(ofSeenDate(request), ofSeenDate(shown)),
    })
    expect(written).toBe("saved")
  }
  it.each<[string, () => unknown]>([
    ["renames it", () => writeHere(rename)],
    ["gives it another hour", () => writeHere(moveHours(1))],
    ["moves it by a day", () => writeHere(moveBy(1))],
    ["marks it", () => writeHere(() => ({ do: "own", exam: "yes" }))],
    [
      "adds a task to it",
      () => {
        const date = ofSeenDate(requestOn("10-15", deletion))
        addTask({ ...date, zone: "Europe/Paris" }, "Whistle")
      },
    ],
  ])(
    "writes nothing when the date came back too late and the student %s at once",
    async (_, change) => {
      await render(<Harness />)
      await start("10-15", deletion)
      await act(async () => {
        saveEvents({ rows: [DENTIST], marks: [] })
        jest.advanceTimersByTime(0)
      })
      // The app sleeps: the time goes by, and no timer runs.
      jest.setSystemTime(Date.now() + 2 * GONE_AFTER_MS)
      await act(async () => {
        saveEvents({ rows: [PRACTICE, DENTIST], marks: [] })
        await change()
        jest.advanceTimersByTime(0)
      })
      const before = dump(database)
      await answers["10-15"]()
      expect(outcome).toBe("changed")
      expect(sheet).toHaveBeenCalledTimes(1)
      expect(dump(database)).toEqual(before)
    },
  )

  it.each(["10-15", "10-27"] as const)(
    "is answered when the date of %s was missing for a moment",
    async (day) => {
      await render(<Harness />)
      await start(day, deletion)
      await act(async () => jest.advanceTimersByTime(0))
      await goAndComeBack(GONE_AFTER_MS - 1)
      await answers[day]()
      expect(outcome).toBe("saved")
    },
  )

  describe.each(["ios", "android"] as const)("on %s", (system) => {
    usePlatform(system)

    it.each([
      [rename, 0],
      [stopHere, 0],
      [deletion, 0],
      [deletion, GONE_AFTER_MS],
    ])(
      "writes nothing on all when the date came back at another hour: %p, after %d ms",
      async (editOf, ms) => {
        await render(<Harness />)
        await start("10-15", editOf)
        const elsewhere = async (...one: Parameters<typeof editDates>) =>
          act(async () => {
            expect(editDates(...one).status).toBe("saved")
            jest.advanceTimersByTime(0)
          })
        await elsewhere("10-22", moveBy(1), "all")
        await elsewhere("10-23", moveHours(-23), "all")
        const before = dump(database)
        expect(linesShown()).toContain("10-15 Basket")
        await act(async () => jest.advanceTimersByTime(ms))
        if (system === "android") {
          const all = screen.queryByTestId(`${TESTID}-all`)
          if (all) await press("all")
          await press("confirm")
        } else if (editOf === stopHere) {
          await act(async () => alert.mock.lastCall?.[2]?.[1]?.onPress?.())
        } else {
          const [shown, onAnswer] = sheet.mock.lastCall ?? []
          await act(async () => onAnswer?.((shown?.options.length ?? 0) - 2))
        }
        expect(outcome).toBe("changed")
        expect(dump(database)).toEqual(before)
      },
    )
  })
})
