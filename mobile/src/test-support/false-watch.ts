import type { WatchDocumentV1 } from "@/features/watch/data/document"
import type {
  WatchSendResult,
  WatchState,
} from "@/features/watch/data/native-bridge"

// A watch and the way to it, in memory. A test file gives it in place of the native edge:
//
//     jest.mock("./native-bridge", () =>
//       jest.requireActual("@/test-support/false-watch").nativeBridge)

type State = WatchState & { faceUpdatesLeft: number }

const READY: State = {
  isSettled: true,
  isPaired: true,
  isAppInstalled: true,
  isWidgetOnFace: true,
  isReachable: true,
  keptRevision: null,
  faceUpdatesLeft: 50,
}

export const NO_APP = { isAppInstalled: false, isWidgetOnFace: false }

const stateListeners = new Set<(state: WatchState) => void>()
const failureListeners = new Set<
  (failure: { step: "context"; code: string }) => void
>()

export const falseWatch = {
  state: { ...READY },
  /** How many times someone asked iOS about the watch. */
  questions: 0,
  /** What left the phone, in order. */
  sent: [] as { document: WatchDocumentV1; wakesFace: boolean }[],
  /** A watch with a full disk receives, and stores nothing. */
  isStoring: true,
  /** The answers to the next sends. After them, everything leaves. */
  answers: [] as Partial<WatchSendResult>[],
  /** Runs while a document is on its way. */
  onSend: undefined as (() => void | Promise<void>) | undefined,

  reset() {
    this.state = { ...READY }
    this.questions = 0
    this.sent = []
    this.isStoring = true
    this.answers = []
    this.onSend = undefined
    stateListeners.clear()
    failureListeners.clear()
  },
  /** iOS says that something changed. */
  tell(change: Partial<State>) {
    this.state = { ...this.state, ...change }
    for (const listener of stateListeners) listener(this.state)
  },
  failLater(code: string) {
    for (const listener of failureListeners) listener({ step: "context", code })
  },
  listeners: () => stateListeners.size + failureListeners.size,
}

const subscribe = <T>(listeners: Set<T>, listener: T) => {
  listeners.add(listener)
  return { remove: () => void listeners.delete(listener) }
}

export const nativeBridge = {
  getWatchState: () => {
    falseWatch.questions += 1
    return Promise.resolve(falseWatch.state)
  },
  sendToWatch: async (
    json: string,
    { wakesFace }: { wakesFace: boolean },
  ): Promise<WatchSendResult> => {
    const document = JSON.parse(json) as WatchDocumentV1
    const answer: WatchSendResult = {
      status: "sent",
      bytes: 1000,
      sentBy: ["context"],
      failures: [],
      ...falseWatch.answers.shift(),
    }
    falseWatch.sent.push({ document, wakesFace })
    await falseWatch.onSend?.()
    const isHigher = document.revision > (falseWatch.state.keptRevision ?? 0)
    if (answer.status === "sent" && falseWatch.isStoring && isHigher)
      falseWatch.state.keptRevision = document.revision
    return answer
  },
  addWatchStateListener: (listener: (state: WatchState) => void) =>
    subscribe(stateListeners, listener),
  addWatchSendFailureListener: (
    listener: (failure: { step: "context"; code: string }) => void,
  ) => subscribe(failureListeners, listener),
}
