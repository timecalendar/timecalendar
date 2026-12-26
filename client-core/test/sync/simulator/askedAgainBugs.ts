import type { Bug } from "./bugs"

// What could go wrong when the student asks for a text again, and a deletion takes it
// once more. Each one is found by a script of `askedAgainCases.ts`.

const OFFERS = "src/sync/engine/offers.ts"

export const ASKED_AGAIN_BUGS: readonly Bug[] = [
  {
    name: "staysClosed",
    what: "a text asked for again stays in the line that the student had closed before",
    research: [],
    patches: [[OFFERS, "  openAsked(draft, before, getGoneOf)\n", ""]],
  },
  {
    name: "opensForNoTime",
    what: "a line that opens again keeps its old date, and ends at the next start",
    research: [],
    patches: [
      [
        OFFERS,
        "draft.offer({ ...line, offeredAt: now, closed: false,",
        "draft.offer({ ...line, closed: false,",
      ],
    ],
  },
  {
    name: "opensWholeLines",
    what: "a part that could come back opens no line, because another part could not",
    research: [],
    patches: [
      [
        OFFERS,
        "line.closed && (line.restored || !getItems(line).every(wasShown))",
        "line.restored",
      ],
    ],
  },
]
