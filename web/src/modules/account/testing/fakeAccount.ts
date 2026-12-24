import type { SyncState } from "@timecalendar/client-core/sync"
import {
  createStandInClient,
  IDENTITIES,
  type StandInScene,
} from "@timecalendar/client-core/sync/testing"
import type { Left } from "@/modules/sync/session/accountSession"
import { isSignedIn } from "../business/accountState"
import type {
  Account,
  AccountSession,
  KeptAccountQuestion,
  Live,
} from "../data/accountSource"

/** What the page that replaces the calendar has to say. */
export type FakePage = {
  /** Once the account has left. */
  lost?: number
  isCleaned?: boolean
  /** Whether `close` can bring the calendar back. */
  canClose?: boolean
  question?: KeptAccountQuestion | null
}

export type FakeAccount = Account & {
  readonly client: ReturnType<typeof createStandInClient>
  readonly ask: (question: KeptAccountQuestion | null) => void
}

function makeLive<T>(value: T): Live<T> & { set: (value: T) => void } {
  const listeners = new Set<() => void>()
  return {
    get: () => value,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    set: (next) => {
      value = next
      for (const listener of listeners) listener()
    },
  }
}

/** Empties the page when the account leaves it, from here or from another tab. */
function followAccount(
  client: FakeAccount["client"],
  { lost = 0, isCleaned = true, canClose = true }: FakePage,
): AccountSession["left"] {
  const live = makeLive<Left | null>(null)
  const signedOut = { because: "signedOut", lost, isCleaned } as const
  const next = (state: SyncState, before?: SyncState): Left | null => {
    if (state.status === "otherAccount")
      return { because: "otherAccount", lost }
    if (isSignedIn(state)) return null
    return before && isSignedIn(before) ? signedOut : live.get()
  }
  let before: SyncState | undefined
  const follow = () => {
    const state = client.getState()
    live.set(next(state, before))
    before = state
  }
  follow()
  client.subscribe(follow)
  const change = (left: Left | null) => {
    live.set(left)
    return Promise.resolve()
  }
  return {
    ...live,
    clean: () => change({ ...signedOut, isCleaned: true }),
    close: () => change(canClose ? null : live.get()),
  }
}

/** An account that sends nothing, for the stories and the tests only. */
export const makeAccount = (
  scene: Partial<StandInScene> = {},
  session: Partial<AccountSession> = {},
  page: FakePage = {},
): FakeAccount => {
  const client = createStandInClient(scene)
  const question = makeLive(page.question ?? null)
  return {
    client,
    ask: question.set,
    // What the session of a student who used Google answers.
    session: {
      id: "session-of-lea",
      identity: IDENTITIES.google,
      arrival: null,
      left: followAccount(client, page),
      question,
      hasOtherTabs: () => Promise.resolve(false),
      signInHref: (method, stay) => `#${method}-${stay ? "stay" : "leave"}`,
      appleHref: "#confirm-with-apple",
      end: () => Promise.resolve(),
      signOutOthers: () => Promise.resolve(),
      deleteAccount: () => Promise.resolve({ apple: "skipped" }),
      ...session,
    },
  }
}

/** Somebody else signs in, in the browser that keeps the account of a student. */
export const makeQuestion = (
  question: Partial<KeptAccountQuestion> = {},
): KeptAccountQuestion => ({
  identity: {
    ...IDENTITIES.google,
    person: "noe",
    address: "noe.b@example.fr",
  },
  unsent: 0,
  cancel: () => Promise.resolve({ status: "done" }),
  remove: () => Promise.resolve({ status: "done" }),
  ...question,
})
