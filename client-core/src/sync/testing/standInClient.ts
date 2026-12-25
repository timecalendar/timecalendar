import type {
  JoinResult,
  JoinStep,
  NamedOffer,
  NotInAccount,
  RecordRef,
  RefusedItem,
  SignOutList,
  SignOutStep,
  SyncClient,
  SyncState,
} from "../contract"
import { later } from "./later"

/** What the stand-in shows and answers. A screen gets exactly this. */
export type StandInScene = {
  state: SyncState
  joinStep: JoinStep
  joinResult: JoinResult
  notInAccount: NotInAccount
  refused: readonly RefusedItem[]
  offers: readonly NamedOffer[]
}

export type StandInClient = SyncClient & {
  /** Changes a part of the scene, and tells the screens. */
  show: (scene: Partial<StandInScene>) => void
  /** The calls received, for a test: `["signOut", "keep"]`. */
  readonly calls: readonly (readonly [name: string, ...unknown[]])[]
}

const EMPTY = { calendars: [], personalEvents: 0, tasks: 0 }
const NOTHING = { ...EMPTY, subjects: 0, classMarks: 0 }

const SIGNED_OUT = {
  status: "signedOut",
  keeps: "device",
  setAside: null,
} as const satisfies SyncState

const isSame = (a: RecordRef, b: RecordRef) =>
  a.kind === b.kind && a.record === b.record

/**
 * A sync client that sends nothing and stores nothing, for the screens. It does
 * what it is told with `show`. By itself it only follows a button to its result:
 * a sign-out ends signed out, a closed line closes, a restored text goes away.
 * After `prepareSignOut`, showing another `notInAccount` or other `offers` makes
 * `remove` ask again.
 */
export function createStandInClient(
  initial: Partial<StandInScene> = {},
): StandInClient {
  let scene: StandInScene = {
    state: SIGNED_OUT,
    joinResult: { contents: NOTHING, differences: [] },
    joinStep: {
      step: "done",
      result: { contents: NOTHING, differences: [] },
    },
    notInAccount: { waiting: [], refused: [], count: 0 },
    refused: [],
    offers: [],
    ...initial,
  }
  let revision = 0
  const listeners = new Set<() => void>()
  const calls: [name: string, ...unknown[]][] = []

  const show = (change: Partial<StandInScene>) => {
    scene = { ...scene, ...change }
    if (change.notInAccount || change.offers) revision += 1
    for (const listener of listeners) listener()
  }
  const call = (name: string, ...args: unknown[]) => {
    calls.push([name, ...args])
  }
  /** An offer of an item that is listed already counts once, as in the engine. */
  const getLeft = (): SignOutList => {
    const { notInAccount, offers } = scene
    const listed = [...notInAccount.waiting, ...notInAccount.refused]
    const others = offers.filter(
      (offer) => !listed.some((ref) => isSame(ref, offer)),
    )
    return {
      ...notInAccount,
      offered: offers,
      count: notInAccount.count + others.length,
      revision,
    }
  }
  /** The copy stays when the student signs out or the account is deleted. */
  const getSetAside = () =>
    "setAside" in scene.state ? scene.state.setAside : null
  /** The new list, when what was shown before erasing is no longer true. */
  const askAgain = (shown?: SignOutList["revision"]): SignOutStep | null => {
    const list = getLeft()
    return shown === revision || list.count === 0 ? null : { step: "ask", list }
  }

  return {
    calls,
    show,
    getState: () => scene.state,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    start: later(() => call("start")),
    syncNow: later(() => {
      call("syncNow")
      return { state: scene.state, retryAfterMs: null }
    }),
    beginJoin: later((identity) => {
      call("beginJoin", identity)
      return scene.joinStep
    }),
    answerJoin: later((choice) => {
      call("answerJoin", choice)
      return { step: "done", result: scene.joinResult }
    }),
    cancelJoin: later(() => {
      call("cancelJoin")
      show({ state: SIGNED_OUT })
    }),
    prepareSignOut: later(() => {
      call("prepareSignOut")
      return getLeft()
    }),
    signOut: later(
      (
        choice: "keep" | "remove",
        shown?: SignOutList["revision"],
      ): SignOutStep => {
        call("signOut", choice)
        const again = choice === "remove" ? askAgain(shown) : null
        if (again) return again
        const setAside = choice === "keep" ? getSetAside() : null
        show({ state: { ...SIGNED_OUT, setAside } })
        return { step: "done" }
      },
    ),
    putBack: later((shown): SignOutStep => {
      call("putBack")
      const again = askAgain(shown)
      if (again) return again
      show({ state: SIGNED_OUT })
      return { step: "done" }
    }),
    listRefused: later(() => scene.refused),
    listOffers: later(() => scene.offers),
    restoreOffer: later((offer) => {
      call("restoreOffer", offer)
      show({ offers: scene.offers.filter((other) => !isSame(other, offer)) })
    }),
    closeOffer: later((offer) => {
      call("closeOffer", offer)
      show({
        offers: scene.offers.map((other) =>
          isSame(other, offer) ? { ...other, closed: true } : other,
        ),
      })
    }),
    sessionEnded: later(() => call("sessionEnded")),
    accountDeleted: later(() => {
      call("accountDeleted")
      const setAside = getSetAside()
      show({ state: { status: "accountDeleted", isDataKept: true, setAside } })
    }),
    closeAccountDeleted: later(() => {
      call("closeAccountDeleted")
      show({ state: { ...SIGNED_OUT, setAside: getSetAside() } })
    }),
  }
}
