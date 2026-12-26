import { act, fireEvent, render, waitFor } from "@testing-library/react-native"
import { setRenderResult } from "@testing-library/react-native/dist/screen"

import type { PersonalEventRow, StoredEvents } from "@/features/personal-events"
import { GONE_AFTER_MS } from "@/features/personal-events/data"
import PersonalEventFormScreen from "@/features/personal-events/ui/personal-event-form-screen"
import { setString, STORAGE_KEYS } from "@/storage"

import { renderHeaderSide } from "./header-actions"
import { pass } from "./question"
import { stackToolbarMock } from "./stack-toolbar"
import { saveEvents, screensToFollow } from "./task-database"
import { BASKET } from "./weekly-series"

// What a student does under "Répéter" in the real form, on both systems. The test file has
// the mocks: the router, and the database of Node.

const LINE = "personal-event-repeat"
const END = `${LINE}-end`

export type FormView = Awaited<ReturnType<typeof openForm>>

export async function openForm() {
  const view = await render(<PersonalEventFormScreen />)
  await waitFor(() => view.getByTestId("personal-event-title-input"))
  return view
}

export const turnSwitch = (
  offered: boolean,
  minimumVersion: string | null = null,
) =>
  setString(
    STORAGE_KEYS.clientConfiguration,
    JSON.stringify({
      sync: { enabled: true, minimumVersion: null },
      signIn: { offered: true, minimumVersion: null },
      newAccounts: { enabled: true },
      repeat: { offered, minimumVersion },
    }),
  )

/** Another device wrote: the events of the student are these ones now. */
export const receive = (
  rows: PersonalEventRow[],
  marks: StoredEvents["marks"] = [],
) =>
  act(async () => {
    saveEvents({ rows, marks })
    await screensToFollow()
  })

/** The date was missing for so long that the form gives it up. */
export const tooLong = () => pass(GONE_AFTER_MS + 50)

export const WITHOUT_THE_29TH = [
  { date: { event: BASKET.uid, day: "2026-10-29" }, hidden: true },
]

export const messageOf = (view: FormView) =>
  view.getByTestId("personal-event-form-error")

export function repeatOn(os: "ios" | "android") {
  const isIos = os === "ios"
  const optionId = (value: string) =>
    isIos ? `${LINE}-${value}` : `${LINE}-choices-${value}`
  /** Without a value, the menu or the dialog itself. */
  const endId = (value: string) =>
    isIos ? `${END}-${value}` : `${END}-choices-${value}`
  const press = (view: FormView, id: string) =>
    fireEvent.press(view.getByTestId(id))
  const openChoices = (view: FormView) => press(view, LINE)
  const openEnd = (view: FormView) => press(view, END)
  const apply = async (view: FormView) => {
    if (!isIos) await press(view, endId("confirm"))
  }
  /** On Android the dialog stays open until `apply`. */
  const pickEnd = async (view: FormView, kind: "never" | "date" | "times") => {
    await openEnd(view)
    await press(view, endId(kind))
  }
  const typeTimes = async (view: FormView, times: number) => {
    const field = view.getByTestId(endId("count"))
    if (!isIos) {
      await fireEvent(field, "focus")
      return fireEvent.changeText(field, String(times))
    }
    const { now } = field.props.accessibilityValue as { now: number }
    const actionName = now < times ? "increment" : "decrement"
    for (let left = Math.abs(now - times); left > 0; left -= 1)
      await fireEvent(view.getByTestId(endId("count")), "accessibilityAction", {
        nativeEvent: { actionName },
      })
  }
  return {
    optionId,
    endId,
    openChoices,
    openEnd,
    apply,
    pickEnd,
    typeTimes,
    async pick(view: FormView, value: string) {
      await openChoices(view)
      await press(view, optionId(value))
    },
    /** The last thing of a test: on Android the bar takes the place of the form. */
    async cancel(view: FormView) {
      if (isIos) return press(view, "toolbar-button-xmark")
      const bar = await renderHeaderSide(stackToolbarMock.screenOptions, "left")
      return fireEvent.press(bar.getByTestId("personal-event-cancel"))
    },
    /** The question of Android is then in the form. */
    async save(view: FormView) {
      if (isIos) return press(view, "toolbar-button-checkmark")
      const bar = await renderHeaderSide(
        stackToolbarMock.screenOptions,
        "right",
      )
      await fireEvent.press(bar.getByTestId("personal-event-save"))
      // An event only goes into the last tree: back to the form.
      setRenderResult(view)
    },
    says: (view: FormView, text: string) =>
      expect(view.getByTestId(LINE)).toHaveTextContent(new RegExp(text, "u")),
    endSays: (view: FormView, text: string) =>
      expect(view.getByTestId(END)).toHaveTextContent(new RegExp(text, "u")),
  }
}
