import { describe, expect, it } from "vitest"
import {
  dateFormValuesOf,
  planAnswer,
  readRepeatForm,
  type RepeatValues,
  type RuleChange,
  type SeriesAnswer,
  type SeriesContent,
  type SeriesEdit,
  type SeriesRequest,
  type SeriesWrite,
} from "../src/events"
import {
  ask,
  BASKETS,
  changeOn,
  dateOn,
  editElsewhere,
  linesOf,
  mergeOf,
  requestOn,
  STUDENT,
} from "./basketDates"
import { clock, createIds, receiveAll, receiveBoth } from "./seriesEdits"

// Two devices each cut the series on the same day, and one of them changed a date of its
// part. Both parts give the name of that date, and nothing stored says which one it is of:
// it is an event of its own, and what is done to one of the two leaves the other as it is.

type Titles = readonly [handball: string, swimming: string]

/** Another device renames the dates from 29 October on, in a part with this id. */
function cutAs(content: SeriesContent, title: string, id: string) {
  const request = changeOn(content, "2026-10-29", 0, title)
  const given = {
    asked: ask(content, request),
    answer: "following" as const,
    ids: { ...createIds(), newId: () => id },
  }
  return receiveAll(
    content,
    planAnswer(content, request, given, STUDENT)!.plan.writes,
  )
}

function taskOn(content: SeriesContent, day: string, text: string) {
  const request = requestOn(content, day, { do: "own" })
  const owned = editElsewhere(content, request, "this")
  const owner = { personalEvent: dateOn(owned, day).event.id }
  const task = { id: text, owner, text, done: false, position: "1" }
  return { ...owned, tasks: [...owned.tasks, task] }
}

const sharedWith = ([handball, swimming]: Titles) =>
  mergeOf(
    BASKETS,
    taskOn(cutAs(BASKETS, "Handball", handball), "2026-11-05", "Socks"),
    cutAs(BASKETS, "Swimming", swimming),
  )

const ORDERS: [string, Titles][] = [
  ["the id of Handball comes first", ["part 1", "part 2"]],
  ["the id of Swimming comes first", ["part 2", "part 1"]],
]

function planWrites(
  content: SeriesContent,
  request: SeriesRequest,
  answer: SeriesAnswer,
) {
  const given = { asked: ask(content, request), answer, ids: createIds() }
  return planAnswer(content, request, given, STUDENT)?.plan.writes ?? null
}

function write(
  content: SeriesContent,
  request: SeriesRequest,
  answer: SeriesAnswer,
) {
  const writes = planWrites(content, request, answer)
  return writes && receiveAll(content, writes)
}

/** What changed on the screen: the lines that went, and those that came. */
function differenceOf(before: SeriesContent, after: SeriesContent) {
  const [old, now] = [linesOf(before), linesOf(after)]
  return {
    gone: old.filter((line) => !now.includes(line)),
    added: now.filter((line) => !old.includes(line)),
  }
}

const datesOf = (title: string, content: SeriesContent) =>
  linesOf(content).filter((line) => line.includes(`: ${title}`))

/** The date of a part on that day, which the other part shows too. */
function requestOf(content: SeriesContent, title: string, day: string) {
  const other = title === "Handball" ? "Swimming" : "Handball"
  const without = content.events.filter(
    (event) => event.title !== other || !event.repeat,
  )
  return requestOn({ ...content, events: without }, day)
}

const DAILY: RepeatValues = {
  choice: { every: 1, unit: "day", weekdays: null },
  end: { by: "times", times: 3 },
}

const SOCKS =
  "2026-11-05T17:30Z to 2026-11-05T19:00Z: Handball, no place [Socks]"

describe.each(ORDERS)("a changed date of two series, %s", (_, titles) => {
  const shared = sharedWith(titles)
  // Its mark comes in another message, which can stop before it.
  const unmarked = {
    ...shared,
    marks: shared.marks.filter(({ date }) => date.day !== "2026-11-05"),
  }
  const on5 = (edit?: SeriesEdit) => requestOn(shared, "2026-11-05", edit)
  const renamed = (title: string) => changeOn(shared, "2026-11-05", 0, title)

  it("shows alone on its day, with the name of no series", () => {
    expect(shared.marks).not.toEqual(unmarked.marks)
    for (const content of [shared, unmarked]) {
      const lines = linesOf(content).filter((line) => line.includes("-11-05T"))
      expect(lines).toEqual([SOCKS])
      expect(dateOn(content, "2026-11-05").day).toBeNull()
    }
  })

  it.each([
    ["with its mark", shared],
    ["without its mark", unmarked],
  ])("is deleted alone with its task, %s", (__, content) => {
    expect(ask(content, on5()).question).toEqual({
      ask: "nothing",
      answer: "this",
      dates: 1,
      tasks: 1,
      sentence: null,
    })
    const after = write(content, on5(), "this")!
    expect(differenceOf(content, after)).toEqual({ gone: [SOCKS], added: [] })
  })

  // "Jamais" on another device can have kept a second event for the same date.
  it("is deleted beside another event of its day, and stays hidden in both series", () => {
    const { event } = dateOn(shared, "2026-11-05")
    const kept = { ...event, id: "kept", title: "Kept" }
    const beside = { ...shared, events: [...shared.events, kept] }
    const after = write(beside, on5(), "this")!
    expect(after.events.map(({ id }) => id)).not.toContain(event.id)
    expect(after.marks).toEqual(beside.marks)
  })

  it("is changed alone, without a word about it", () => {
    expect(ask(shared, renamed("Match")).question).toMatchObject({
      ask: "nothing",
      answer: "this",
      sentence: null,
    })
    const after = write(shared, renamed("Match"), "this")!
    const added = [SOCKS.replace("Handball", "Match")]
    expect(differenceOf(shared, after)).toEqual({ gone: [SOCKS], added })
  })

  it.each(["following", "all"] as const)("takes no answer for %s", (answer) => {
    expect(write(shared, on5(), answer)).toBeNull()
    expect(write(shared, renamed("Match"), answer)).toBeNull()
  })

  it.each([
    ["with its mark", shared],
    ["without its mark", unmarked],
  ])(
    'says "Jamais", and a rule makes a series of its own, %s',
    (__, content) => {
      const form = {
        opened: dateFormValuesOf(dateOn(content, "2026-11-05")),
        saved: dateFormValuesOf(dateOn(content, "2026-11-05")),
        zone: "Europe/Paris",
      }
      const { event, day } = dateOn(content, "2026-11-05")
      const read = (repeat: Partial<RepeatValues>) =>
        readRepeatForm({
          content,
          open: { event: event.id, day },
          form,
          repeat,
          zone: "Europe/Paris",
          clock,
        })
      expect(read({})).toMatchObject({ choice: null, rule: null })
      const { error, edit: repeat } = read(DAILY)
      expect(error).toBeNull()
      const edit = { do: "change" as const, form, ...(repeat && { repeat }) }
      const request = on5(edit)
      expect(ask(content, request).question).toMatchObject({ ask: "nothing" })
      const after = write(content, request, "this")!
      expect(differenceOf(content, after)).toEqual({
        gone: [],
        added: [
          "2026-11-06T17:30Z to 2026-11-06T19:00Z: Handball, no place",
          "2026-11-07T17:30Z to 2026-11-07T19:00Z: Handball, no place",
        ],
      })
    },
  )

  it.each([
    ["Handball", "2026-10-29"],
    ["Handball", "2026-11-12"],
    ["Swimming", "2026-10-29"],
    ["Swimming", "2026-11-12"],
  ])("stays as it is when all of %s goes from %s", (title, day) => {
    for (const content of [shared, unmarked]) {
      const request = requestOf(content, title, day)
      expect(ask(content, request).question).toMatchObject({ ask: "choose" })
      const after = write(content, request, "all")!
      const gone = datesOf(title, content).filter((line) => line !== SOCKS)
      expect(gone).toHaveLength(2)
      expect(differenceOf(content, after)).toEqual({ gone, added: [] })
    }
  })

  // The two other ways that lost Swimming.
  it.each([
    ["an exam mark", { do: "own", exam: "yes" } as const, { exam: "yes" }],
    ["another title", null, { title: "Match" }],
  ])("is still of neither after %s", (__, edit, written) => {
    const request = edit ? on5(edit) : renamed("Match")
    const edited = write(shared, request, "this")!
    expect(dateOn(shared, "2026-11-05").event).not.toMatchObject(written)
    expect(dateOn(edited, "2026-11-05").event).toMatchObject(written)
    const swimming = datesOf("Swimming", edited)
    expect(swimming).toHaveLength(2)
    const again = requestOn(edited, "2026-11-05")
    expect(ask(edited, again).question).toMatchObject({
      ask: "nothing",
      answer: "this",
    })
    const after = write(edited, again, "this")!
    expect(datesOf("Swimming", after)).toEqual(swimming)
    expect(datesOf("Handball", after)).toHaveLength(2)
  })

  it.each(["Handball", "Swimming"])(
    "is of neither once %s is gone",
    (title) => {
      const other = title === "Handball" ? "Swimming" : "Handball"
      const request = requestOf(shared, title, "2026-11-12")
      const left = write(shared, request, "all")!
      const again = requestOn(left, "2026-11-05")
      expect(ask(left, again).question).toMatchObject({
        ask: "nothing",
        answer: "this",
      })
      const after = write(left, again, "this")!
      expect(differenceOf(left, after)).toEqual({ gone: [SOCKS], added: [] })
      expect(datesOf(other, after)).toHaveLength(2)
    },
  )
})

describe("a changed date of more than two series", () => {
  const two = sharedWith(["part 1", "part 3"])
  const three = mergeOf(BASKETS, two, cutAs(BASKETS, "Chess", "part 2"))

  it.each(["Handball", "Swimming", "Chess"])(
    "stays as it is when %s goes, then another one",
    (title) => {
      const onlyOne = (content: SeriesContent, name: string) =>
        requestOn(
          {
            ...content,
            events: content.events.filter(
              (event) => event.title === name || !event.repeat,
            ),
          },
          "2026-11-12",
        )
      const others = ["Handball", "Swimming", "Chess"].filter(
        (one) => one !== title,
      )
      let content = write(three, onlyOne(three, title), "all")!
      expect(linesOf(content)).toContain(SOCKS)
      expect(
        datesOf(others[1]!, content).filter((line) => line !== SOCKS),
      ).toHaveLength(2)
      content = write(content, onlyOne(content, others[0]!), "all")!
      expect(linesOf(content)).toContain(SOCKS)
      expect(
        datesOf(others[1]!, content).filter((line) => line !== SOCKS),
      ).toHaveLength(2)
    },
  )
})

describe("a changed date of the first series and of one that starts with it", () => {
  const [basket] = BASKETS.events
  const partOf = { event: "basket", day: "2026-10-15" }
  const part = { ...basket!, id: "part", title: "Swimming", partOf }
  // The first series names the family, so the other one leaves whatever is edited.
  const owned = taskOn(BASKETS, "2026-10-22", "Socks")
  const shared = { ...owned, events: [...owned.events, part] }
  const line =
    "2026-10-22T16:30Z to 2026-10-22T18:00Z: Basket, no place [Socks]"

  it.each(["Basket", "Swimming"])("stays as it is when %s goes", (title) => {
    const events = shared.events.filter(
      (event) => event.title === title || !event.repeat,
    )
    const request = requestOn({ ...shared, events }, "2026-10-29")
    const after = write(shared, request, "all")!
    const gone = datesOf(title, shared).filter((one) => one !== line)
    expect(gone).toHaveLength(4)
    expect(differenceOf(shared, after)).toEqual({ gone, added: [] })
    const again = requestOn(after, "2026-10-22")
    const left = write(after, again, "this")!
    expect(differenceOf(after, left)).toEqual({ gone: [line], added: [] })
  })
})

describe.each(ORDERS)("an edit that arrives late, %s", (_, titles) => {
  const [first, second] = titles
  // This device never saw Swimming. The other one has both parts, and changes one of them.
  const known = cutAs(BASKETS, "Handball", first)
  const both = mergeOf(BASKETS, known, cutAs(BASKETS, "Swimming", second))
  const writesOf = (
    content: SeriesContent,
    request: SeriesRequest,
    answer: SeriesAnswer,
  ): SeriesWrite[] => {
    const ids = { ...createIds(), newId: () => "late" }
    const given = { asked: ask(content, request), answer, ids }
    return planAnswer(content, request, given, STUDENT)!.plan.writes
  }
  const day = "2026-11-05"
  const own = writesOf(known, requestOn(known, day, { do: "own" }), "this")
  /** The late date, as the device that wrote it shows it. */
  const seen = receiveAll(known, own)
  const { event } = dateOn(seen, day)
  const task: SeriesWrite = {
    do: "create",
    kind: "task",
    record: "socks",
    by: "student",
    fields: {
      owner: { personalEvent: event.id },
      text: "Socks",
      done: false,
      position: "1",
    },
  }
  const late = {
    "a task": [...own, task],
    "a deletion": writesOf(known, requestOn(known, day), "this"),
    "a cut": writesOf(known, changeOn(known, day, 0, "Chess"), "following"),
  }
  const swimming = datesOf("Swimming", both)

  describe.each(["Handball", "Swimming"])("once %s has a new room", (title) => {
    const events = both.events.filter((one) => one.title === title)
    const date = dateOn({ ...both, events }, "2026-11-12")
    const opened = dateFormValuesOf(date)
    const saved = { ...opened, location: "Room 2" }
    const change: SeriesRequest = {
      ...requestOf(both, title, "2026-11-12"),
      edit: { do: "change", form: { opened, saved, zone: "Europe/Paris" } },
    }
    const edited = writesOf(both, change, "all")
    const withRoom = (lines: string[]) =>
      title === "Swimming"
        ? lines.map((line) => line.replace("no place", "Room 2"))
        : lines

    it.each(Object.entries(late))(
      "%s takes no date of Swimming",
      (__, writes) => {
        for (const order of [
          [edited, writes],
          [writes, edited],
        ] as const) {
          const merged = receiveBoth(both, order)
          expect(datesOf("Swimming", merged)).toEqual(withRoom(swimming))
        }
      },
    )

    it("nor does a deletion of all of them from the late date", () => {
      const merged = receiveBoth(both, [edited, late["a task"]])
      const request = requestOn(seen, day)
      const { question } = ask(merged, request)
      const answer = question.ask === "choose" ? "all" : question.answer
      const after = write(merged, request, answer)!
      expect(datesOf("Swimming", after)).toEqual(withRoom(swimming))
      expect(linesOf(after).join()).not.toContain("Socks")
    })
  })
})

// Chess goes on Saturdays from a day where other parts start before the next Saturday.
// Its rule then has no day of its own, and cannot end before they start: it shows only
// the date that its form had.
const [basket] = BASKETS.events
const repeat = { ...basket!.repeat!, unit: "day", until: "2026-10-24" }
const daily: SeriesContent = { ...BASKETS, events: [{ ...basket!, repeat }] }
const SATURDAYS: RuleChange = { unit: "week", weekdays: [6] }
const PARTS = ["Swimming", "Handball", "Volley"]
type Edit = [
  day: string,
  answer: SeriesAnswer,
  title?: string,
  rule?: RuleChange | undefined,
]

/** What one device writes, which saw only its own edits. Without a title, it deletes. */
const writesOf = (edits: Edit[], name = "") => {
  let content = daily
  return edits.flatMap(([day, answer, title, rule]) => {
    const { edit, ...open } = title
      ? changeOn(content, day, 0, title)
      : requestOn(content, day)
    const request = {
      ...open,
      edit: edit.do === "change" && rule ? { ...edit, repeat: rule } : edit,
    }
    const ids = { ...createIds(), newId: () => name }
    const given = { asked: ask(content, request), answer, ids }
    const { writes } = planAnswer(content, request, given, STUDENT)!.plan
    content = receiveAll(content, writes)
    return writes
  })
}
const partFrom = (day: string, title: string, rule?: RuleChange) =>
  writesOf([[day, "following", title, rule]], title)
const partsFrom = (day: string, titles: readonly string[]) =>
  titles.flatMap((title) => partFrom(day, title))

/** What this part gives on that day, beside the others. */
const requestIn = (
  content: SeriesContent,
  title: string,
  day: string,
  edit?: SeriesEdit,
) => {
  const events = content.events.filter((event) => event.title === title)
  return requestOn({ ...content, events }, day, edit)
}
const renameIn = (content: SeriesContent, title: string, day: string) => {
  const events = content.events.filter((event) => event.title === title)
  return changeOn({ ...content, events }, day, 0, "Match")
}
/** Only these lines of this part go, and its other lines come when it is renamed. */
const expectOnly = (
  before: SeriesContent,
  after: SeriesContent,
  lines: string[],
  title: string,
  isRenamed: boolean,
) =>
  expect(differenceOf(before, after)).toEqual({
    gone: lines,
    added: isRenamed ? lines.map((line) => line.replace(title, "Match")) : [],
  })

describe("a part that others cover", () => {
  describe("beside the first series", () => {
    // The first two dates of Basket are removed, then it goes on every other day.
    const first = writesOf([
      ["2026-10-15", "this"],
      ["2026-10-16", "this"],
      ["2026-10-17", "all", "Basket", { every: 2, unit: "day" }],
    ])
    const shared = (titles: readonly string[]) =>
      receiveBoth(daily, [
        first,
        [
          ...partFrom("2026-10-16", "Chess", SATURDAYS),
          ...partsFrom("2026-10-17", titles),
        ],
      ])

    describe.each([[["Swimming"]], [["Swimming", "Handball"]]])(
      "and %j",
      (titles) => {
        const content = shared(titles)

        it("shows only the date of its form", () => {
          expect(datesOf("Chess", content)).toHaveLength(1)
          expect(datesOf("Basket", content)).toHaveLength(4)
          for (const title of titles)
            expect(datesOf(title, content)).toHaveLength(8)
        })

        describe.each(["Basket", ...titles])("when %s is open", (title) => {
          const lines = datesOf(title, content)
          const from19 = lines.filter((line) => line >= "2026-10-19")
          const on19 = from19.slice(0, 1)

          it.each<[SeriesAnswer, string[]]>([
            ["this", on19],
            ["following", from19],
            ["all", lines],
          ])("a new title for %s changes no other date", (answer, changed) => {
            const request = renameIn(content, title, "2026-10-19")
            const after = write(content, request, answer)!
            expectOnly(content, after, changed, title, true)
          })

          it.each<[SeriesAnswer, string[]]>([
            ["this", on19],
            ["following", from19],
          ])("a deletion of %s takes no other date", (answer, changed) => {
            const request = requestIn(content, title, "2026-10-19")
            const after = write(content, request, answer)!
            expectOnly(content, after, changed, title, false)
          })
        })

        // As without the other parts: what covers it goes.
        it("shows its dates once all those of Basket are deleted", () => {
          const request = requestIn(content, "Basket", "2026-10-19")
          const after = write(content, request, "all")!
          const { gone, added } = differenceOf(content, after)
          expect(gone).toEqual(datesOf("Basket", content))
          expect(added).toEqual([
            expect.stringMatching(/^2026-10-17T.*: Chess/),
            expect.stringMatching(/^2026-10-24T.*: Chess/),
          ])
        })
      },
    )
  })

  describe("before two parts of one day", () => {
    const content = receiveAll(daily, [
      ...partFrom("2026-10-16", "Chess", SATURDAYS),
      ...partsFrom("2026-10-17", ["Swimming", "Handball"]),
    ])

    it.each(["Swimming", "Handball"])(
      "stays covered by the other one when %s is changed or deleted",
      (title) => {
        const lines = datesOf(title, content)
        expect(lines).toHaveLength(8)
        const rename = renameIn(content, title, "2026-10-19")
        expectOnly(content, write(content, rename, "all")!, lines, title, true)
        const remove = requestIn(content, title, "2026-10-19")
        expectOnly(content, write(content, remove, "all")!, lines, title, false)
      },
    )
  })

  describe("beside three parts of its day", () => {
    // The date of its form has the name of theirs on the 19th: it shows there instead.
    const content = receiveAll(daily, [
      ...partFrom("2026-10-19", "Chess", SATURDAYS),
      ...partsFrom("2026-10-19", PARTS),
      ...partFrom("2026-10-22", "Judo"),
    ])

    it.each(PARTS)(
      "stays as it is when %s is edited, and they leave",
      (title) => {
        const lines = datesOf(title, content)
        expect(lines).toHaveLength(2)
        const request = renameIn(content, title, "2026-10-20")
        const after = write(content, request, "all")!
        expectOnly(content, after, lines, title, true)

        // A device that knew only Basket removed a date there: no part loses its own.
        const late = receiveBoth(content, [
          planWrites(content, request, "all")!,
          writesOf([["2026-10-20", "this"]]),
        ])
        expect(linesOf(late)).toEqual(linesOf(after))

        // Judo covers it, and not the three parts.
        const judo = requestIn(after, "Judo", "2026-10-22")
        expect(differenceOf(after, write(after, judo, "all")!)).toEqual({
          gone: datesOf("Judo", after),
          added: [expect.stringMatching(/^2026-10-24T.*: Chess/)],
        })
      },
    )
  })
})
