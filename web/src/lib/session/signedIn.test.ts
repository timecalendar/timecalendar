import { describe, expect, it } from "vitest"
import { PERSON_COOKIE, findSignedIn, writeSignedIn } from "./signedIn"

const ALICE = {
  person: "a".repeat(32),
  signIn: "s".repeat(43),
  isLong: true,
}

describe("the cookie that the page reads", () => {
  it("gives back who signed in", () => {
    for (const isLong of [true, false]) {
      const value = writeSignedIn({ ...ALICE, isLong })
      expect(
        findSignedIn(`other=1; ${PERSON_COOKIE}=${value}; last=2`),
      ).toEqual({ ...ALICE, isLong })
    }
  })

  it.each([
    "",
    `${PERSON_COOKIE}=`,
    `${PERSON_COOKIE}=${ALICE.person}`,
    `${PERSON_COOKIE}=${ALICE.person}.${ALICE.signIn}`,
    `${PERSON_COOKIE}=${ALICE.person}.${ALICE.signIn}.2`,
    `${PERSON_COOKIE}=${ALICE.person}.${ALICE.signIn}.1.more`,
    `${PERSON_COOKIE}=${ALICE.person.toUpperCase()}.${ALICE.signIn}.1`,
    `${PERSON_COOKIE}=${ALICE.person}.short.1`,
    `${PERSON_COOKIE}="${writeSignedIn(ALICE)}"`,
    `x${PERSON_COOKIE}=${writeSignedIn(ALICE)}`,
  ])("is nobody when it reads %s", (cookies) => {
    expect(findSignedIn(cookies)).toBeNull()
  })
})
