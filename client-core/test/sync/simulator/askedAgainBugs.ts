import type { Bug } from "./bugs"

// What could go wrong when a deletion comes for a line that waits for the account. Each
// one is found by a script of `askedAgainCases.ts`.

const EARLIER = "src/sync/engine/earlierOffers.ts"

export const ASKED_AGAIN_BUGS: readonly Bug[] = [
  {
    name: "closesWhatWasAsked",
    what: "a line that waits for the account counts as closed by the student, when a deletion adds to it",
    research: [],
    patches: [
      [EARLIER, "isNew || isAsked\n", "isNew\n"],
      [EARLIER, "olds.every(isShut)", "olds.every(({ closed }) => closed)"],
    ],
  },
  {
    name: "movesWhatWasAskedClosed",
    what: "a line that waits for the account counts as closed by the student, when another text takes its place",
    research: [],
    patches: [
      [EARLIER, "isShut(present) && closed\n", "present.closed && closed\n"],
    ],
  },
  {
    name: "opensWhatWaits",
    what: "two lines that wait for the account become one, and it opens while its text is on the screen",
    research: [],
    patches: [
      [EARLIER, "there?.restored\n      ? present.closed\n      : ", ""],
    ],
  },
  {
    name: "opensWithOldDate",
    what: "a line that was asked for opens again with its old date, and does not have 30 new days",
    research: [],
    patches: [[EARLIER, "isNew || isAsked\n", "isNew\n"]],
  },
]
