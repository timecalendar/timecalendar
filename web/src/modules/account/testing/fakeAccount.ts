import {
  createStandInClient,
  IDENTITIES,
  type StandInScene,
} from "@timecalendar/client-core/sync/testing"
import type { Left, Rest } from "@/modules/sync/session/accountSession"
import type {
  Account,
  AccountSession,
  KeptAccountQuestion,
  Live,
} from "../data/accountSource"

/** What the page that replaces the calendar has to say. */
export type FakePage = {
  /** How a sign-out of this page ends. */
  end?: Partial<Left>
  /** The page is already empty, or asks. */
  left?: Partial<Left>
  question?: KeptAccountQuestion
}

export type FakeAccount = Account & {
  readonly client: ReturnType<typeof createStandInClient>
  /** Empties the page, as another tab or our server does. */
  readonly leave: (left?: Partial<Left>) => void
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

const signedOut = (left: Partial<Left> = {}): Left => ({
  because: "signedOut",
  lost: 0,
  isCleaned: true,
  ...left,
})

/** There is nothing next to what the client knows of. */
export const NO_REST: Rest = {
  unsent: 0,
  hasOtherTabs: false,
  hasBefore: true,
  comesBack: false,
  aside: 0,
}

/** An account that sends nothing, for the stories and the tests only. */
export const makeAccount = (
  scene: Partial<StandInScene> = {},
  session: Partial<AccountSession> = {},
  page: FakePage = {},
): FakeAccount => {
  const client = createStandInClient(scene)
  const left = makeLive<Left | null>(page.left ? signedOut(page.left) : null)
  const identity = session.identity ?? IDENTITIES.google
  return {
    client,
    leave: (now) => left.set(signedOut(now)),
    // What the session of a student who used Google answers.
    session: {
      identity,
      arrival: null,
      left: {
        ...left,
        clean: () => {
          left.set({ ...left.get()!, isCleaned: true })
          return Promise.resolve()
        },
      },
      question: makeLive(page.question ?? null),
      readRest: () => Promise.resolve(NO_REST),
      endRest: () => Promise.resolve(null),
      signInHref: (method, stay) => `#${method}-${stay ? "stay" : "leave"}`,
      signInAgainHref: (method) => `#${method}-again`,
      appleHref: "#confirm-with-apple",
      choiceHref: "#choice",
      join: () => client.beginJoin(identity),
      isFull: () => true,
      end: () => {
        left.set(signedOut(page.end))
        return Promise.resolve()
      },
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
  cancel: () => Promise.resolve(),
  remove: () => Promise.resolve({ status: "done" }),
  ...question,
})
