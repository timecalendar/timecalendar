import {
  act,
  fireEvent,
  type RenderResult,
} from "@testing-library/react-native"
import type { SeriesAnswer } from "@timecalendar/client-core/events"
import { ActionSheetIOS, Alert } from "react-native"

import { NEW_FOR_MS } from "@/features/personal-events/edits"

// The question on an event that repeats, as a student meets it on each system.

export const pass = (ms: number) =>
  act(async () => {
    // Jest marks the timers that it holds.
    if ("clock" in setTimeout) jest.advanceTimersByTime(ms)
    else await new Promise((resolve) => setTimeout(resolve, ms))
  })

/** A question takes no answer at first: a press that comes too soon was not for it. */
export const questionTakesAnswers = () => pass(NEW_FOR_MS + 10)

interface OfSystem {
  text: string
  buttons: { text: string; press: () => void }[]
}

const DIALOG = "personal-event-scope"
/** How each answer begins in English. */
const LABELS: Record<SeriesAnswer, string> = {
  this: "This event",
  following: "This and following events",
  all: "All events",
}
const ANSWERS = ["this", "following", "all"] as const

/** The questions of the system on iPhone. Any press closes them, as on a phone. */
function watchIos() {
  let shown: OfSystem | null = null
  const show = (
    texts: (string | null | undefined)[],
    buttons: OfSystem["buttons"],
  ) => {
    shown = {
      text: [...texts, ...buttons.map((button) => button.text)].join(" "),
      buttons,
    }
  }
  jest
    .spyOn(ActionSheetIOS, "showActionSheetWithOptions")
    .mockImplementation(({ title, message, options }, onPress) =>
      show(
        [title, message],
        options.map((text, index) => ({ text, press: () => onPress(index) })),
      ),
    )
  jest.spyOn(ActionSheetIOS, "dismissActionSheet").mockImplementation(() => {
    shown = null
  })
  jest
    .spyOn(Alert, "alert")
    .mockImplementation((title, message, buttons = []) =>
      show(
        [title, message],
        buttons.map(({ text = "", onPress }) => ({
          text,
          press: () => onPress?.(),
        })),
      ),
    )
  return {
    read: () => shown,
    forget: () => {
      shown = null
    },
    press: (wanted: SeriesAnswer | "cancel" | null) =>
      act(async () => {
        if (!shown) throw new Error("There is no question")
        const { buttons } = shown
        const isWanted = ({ text }: { text: string }) => {
          if (wanted === "cancel") return text === "Cancel"
          return wanted ? text.startsWith(LABELS[wanted]) : text !== "Cancel"
        }
        const button = buttons.find(isWanted)
        if (!button) throw new Error(`Not an answer: ${wanted}`)
        shown = null
        button.press()
      }),
  }
}

export function questionOn(os: "ios" | "android") {
  const ios = os === "ios" ? watchIos() : null
  const dialog = (view: RenderResult) => view.queryByTestId(DIALOG)

  const isAsked = (view: RenderResult) =>
    (ios ? ios.read() : dialog(view)) !== null

  /** Without an answer, the one that is picked already, or the only one. */
  const answerAtOnce = async (
    view: RenderResult,
    answer: SeriesAnswer | "cancel" | null = null,
  ) => {
    if (ios) return ios.press(answer)
    if (answer !== null && answer !== "cancel")
      await fireEvent.press(view.getByTestId(`${DIALOG}-${answer}`))
    const button = answer === "cancel" ? "cancel" : "confirm"
    await fireEvent.press(view.getByTestId(`${DIALOG}-${button}`))
  }

  return {
    isAsked,
    /** For the next test. */
    forget: () => ios?.forget(),
    /** Its texts are on the question, one after the other. */
    asks: (view: RenderResult, ...texts: string[]) => {
      if (!ios) {
        for (const text of texts)
          expect(view.getByTestId(DIALOG)).toHaveTextContent(text, {
            exact: false,
          })
        return
      }
      const shown = ios.read()?.text.replaceAll("\n", " ")
      for (const text of texts) expect(shown).toContain(text)
    },
    offers: (view: RenderResult): SeriesAnswer[] =>
      ANSWERS.filter((answer) =>
        ios
          ? ios
              .read()
              ?.buttons.some(({ text }) => text.startsWith(LABELS[answer]))
          : view.queryByTestId(`${DIALOG}-${answer}`) !== null,
      ),
    answerAtOnce,
    answer: async (...answer: Parameters<typeof answerAtOnce>) => {
      await questionTakesAnswers()
      await answerAtOnce(...answer)
    },
  }
}
