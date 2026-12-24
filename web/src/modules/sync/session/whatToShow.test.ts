import { describe, expect, it } from "vitest"
import { type Kept, type Session, type Shown, whatToShow } from "./whatToShow"

const KEPT = {
  "no account": null,
  "an account not joined": { person: "first", isJoined: false },
  "a joined account": { person: "first", isJoined: true },
} satisfies Record<string, Kept | null>

const signedIn = (person: string): Session => ({
  status: "signedIn",
  person,
  keep: true,
})
const SESSIONS = {
  "not known yet": { status: "returning" },
  "nobody signed in": { status: "none" },
  "our server not reached": { status: "unknown" },
  "the same person": signedIn("first"),
  "somebody else": signedIn("second"),
} satisfies Record<string, Session>

type Row = [keyof typeof KEPT, keyof typeof SESSIONS, Shown]

describe("whatToShow", () => {
  it.each<Row>([
    ["no account", "not known yet", "loading"],
    ["no account", "nobody signed in", "local"],
    ["no account", "our server not reached", "local"],
    ["no account", "the same person", "new"],
    ["no account", "somebody else", "new"],
    ["an account not joined", "not known yet", "loading"],
    ["an account not joined", "nobody signed in", "local"],
    ["an account not joined", "our server not reached", "kept"],
    ["an account not joined", "the same person", "kept"],
    ["an account not joined", "somebody else", "new"],
    ["a joined account", "not known yet", "loading"],
    ["a joined account", "nobody signed in", "kept"],
    ["a joined account", "our server not reached", "kept"],
    ["a joined account", "the same person", "kept"],
    ["a joined account", "somebody else", "question"],
  ])("with %s and %s: %s", (kept, session, shown) => {
    expect(whatToShow(KEPT[kept], SESSIONS[session])).toBe(shown)
  })
})
