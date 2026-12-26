import type { Bug } from "./bugs"

// What could go wrong with repeating events. Each one is found by a script of
// `seriesCases.ts`, often one with the version from before: its engine has the older
// lists, and the bug too.

const ENGINE = "src/sync/engine"
const SERVER = "test/sync/simulator/server.ts"
const COMPARISON = "src/sync/comparison"
const KINDS = "src/sync/contract/kinds.ts"

/** Of `items.ts`: the mark of a date opens no question. */
const MARKS_NOT_ASKED = `(item.kind !== "dateMark" &&
    (!["subject", "classMark"].includes(item.kind) || hasTyped(item.fields)))`

/** What an older version holds back, at one of the two moments. */
const heldUnless = (when: string): Bug["patches"][number] => [
  `${COMPARISON}/items.ts`,
  "for (const name of [...known, ...getUnknownNames(here)]) {",
  `for (const name of [...known, ...(${when} ? [] : getUnknownNames(here))]) {`,
]

/** An older app is repaired by its update: only the request shows it. */
const leftOut = (field: string, when = "isOlder"): Bug["patches"][number] => [
  `${ENGINE}/request.ts`,
  "    const change = toChange(row, values, link)\n",
  `    const isOlder = !KINDS.personalEvent.fields.includes("repeat")
    const isAgain = row.replaces.length > 0
    if (row.action === "create" && ${when}) delete values.${field}
    const change = toChange(row, values, link)
`,
]

export const SERIES_BUGS: readonly Bug[] = [
  {
    name: "nameNotStored",
    what: "the server says ok to an event of a series, and forgets which date it replaces",
    research: [],
    patches: [
      [
        SERVER,
        "Object.entries(change.set ?? {}).map(([name, one]) => [name, clean(one)]),",
        `Object.entries(change.set ?? {})
        .filter(([name]) => name !== "partOf")
        .map(([name, one]) => [name, clean(one)]),`,
      ],
    ],
  },
  {
    name: "halfRule",
    what: "the server keeps a part of the earlier rule in the new one",
    research: [],
    patches: [
      [
        SERVER,
        "const value = fields[name] ?? null\n",
        `const value =
        name === "repeat" && fields[name] && record.fields[name]?.value
          ? { ...fields[name], until: record.fields[name].value.until }
          : (fields[name] ?? null)
`,
      ],
    ],
  },
  {
    name: "datesGoWithSeries",
    what: "the deletion of a series takes the events along that replace its dates",
    research: [],
    patches: [
      [
        SERVER,
        `              task.kind === "task" &&
              ownerEventOf(valuesOf(task)) === record,`,
        `              ((task.kind === "task" &&
                ownerEventOf(valuesOf(task)) === record) ||
                valuesOf(task).partOf?.event === record),`,
      ],
    ],
  },
  {
    name: "marksGoWithSeries",
    what: "the deletion of a series takes the marks of its dates along",
    research: [],
    patches: [
      [
        SERVER,
        `              task.kind === "task" &&
              ownerEventOf(valuesOf(task)) === record,`,
        `              ((task.kind === "task" &&
                ownerEventOf(valuesOf(task)) === record) ||
                valuesOf(task).date?.event === record),`,
      ],
    ],
  },
  {
    name: "wrongDate",
    what: "the server answers a mark with the date of another one",
    research: [],
    patches: [
      [
        SERVER,
        "        fields: valuesOf(stored),\n",
        `        fields:
          kind === "dateMark"
            ? {
                ...valuesOf(stored),
                date: valuesOf(
                  [...this.#account.records.values()].find(
                    (one) => one.kind === kind,
                  ),
                ).date,
              }
            : valuesOf(stored),
`,
      ],
    ],
  },
  {
    name: "ruleNotOffered",
    what: "the rule of a deleted series is not offered back",
    research: [],
    patches: [
      [
        KINDS,
        'offeredBack: ["title", "time", "location", "description", "repeat"]',
        'offeredBack: ["title", "time", "location", "description"]',
      ],
    ],
  },
  {
    name: "backAsOrdinary",
    what: "a changed date that is brought back no longer says which date it replaces",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "      { ...keepFamily(item), ...getOwner(item) },\n",
        `      Object.fromEntries(
        Object.entries({ ...keepFamily(item), ...getOwner(item) }).filter(
          ([name]) => name !== "partOf",
        ),
      ),
`,
      ],
    ],
  },
  {
    name: "ruleTypedAgain",
    what: "a new title says the rule again, as if it was typed too",
    research: [],
    patches: [
      [
        `${ENGINE}/queueEdit.ts`,
        "return Object.keys(fields).flatMap((field) => {",
        `const names = Object.keys(fields)
  if (kind === "personalEvent" && names.includes("title")) names.push("repeat")
  return names.flatMap((field) => {`,
      ],
    ],
  },
  {
    name: "unknownBlocks",
    what: "a change that an older version does not know stops all the others",
    research: [],
    patches: [
      [
        `${ENGINE}/request.ts`,
        "      isKnown(row) &&\n",
        "      queue.every(isKnown) &&\n",
      ],
    ],
  },
  {
    name: "unknownSaid",
    what: "an older version sends a change that it does not know",
    research: [],
    patches: [[`${ENGINE}/request.ts`, "      isKnown(row) &&\n", ""]],
  },
  {
    name: "unknownMarkSaid",
    what: "taken back, an older version sends the mark that waited to be given back",
    research: [],
    patches: [
      [
        `${ENGINE}/request.ts`,
        "if (!isKnownKind(kind)) return false",
        'if (!isKnownKind(kind)) return action === "set"',
      ],
    ],
  },
  {
    name: "unknownInCreation",
    what: "an older version gives an event back with a rule that it does not know",
    research: [],
    patches: [
      [
        `${COMPARISON}/items.ts`,
        "const own = known.filter((name) => has(item.fields, name))",
        "const own = Object.keys(item.fields)",
      ],
    ],
  },
  {
    name: "restoreForgetsUnknown",
    what: "after a restore, an older version does not say that the account lacks a rule",
    research: [],
    patches: [heldUnless("rule.isValueSentBack")],
  },
  {
    name: "joiningForgetsUnknown",
    what: "an older version joins an account that lacks a rule, and does not say so",
    research: [],
    patches: [heldUnless("rule.isDifferenceSaid")],
  },
  {
    name: "creationForgetsUnknown",
    what: "an older version gives an event back, and does not say what it left out",
    research: [],
    patches: [
      [
        `${COMPARISON}/items.ts`,
        '      if (!held.has(name)) plan.addRow(plan.makeRepair(item, "set", [name]))\n    return\n',
        '      if (held.has(name)) plan.addRow(plan.makeRepair(item, "set", [name]))\n    return\n',
      ],
    ],
  },
  {
    name: "markForgotten",
    what: "an older version does not say that the account lacks a mark",
    research: [],
    patches: [
      [
        `${COMPARISON}/items.ts`,
        "if (isSent || names.length === 0) return",
        "if (isSent || names.length > 0) return",
      ],
    ],
  },
  {
    name: "unknownNotAsked",
    what: "a rule that waits for an update joins an account without a question",
    research: [],
    patches: [
      [
        `${COMPARISON}/items.ts`,
        "isTyped(name, own) || isUnknownValue(kind, name, own)",
        "known.includes(name) && isTyped(name, own)",
      ],
    ],
  },
  {
    name: "unknownHidesRefusal",
    what: "a change that waits for an update hides a text that the student can correct",
    research: [],
    patches: [
      [
        `${ENGINE}/state.ts`,
        "if (canSend) return",
        "if (canSend || waiting > 0) return",
      ],
    ],
  },
  {
    name: "unknownNotOffered",
    what: "a deletion throws a rule away on an older version, which does not say so",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "hasTextBeside(kind, own, {})",
        "hasTextBeside(kind, { ...own, repeat: null, until: null }, {})",
      ],
    ],
  },
  {
    name: "unknownNotInLine",
    what: "a line hides a rule on an older version, or shows another rule instead",
    research: [],
    patches: [
      [
        `${ENGINE}/earlierOffers.ts`,
        "return [...texts, ...unknown].flatMap(",
        "return [...texts].flatMap(",
      ],
    ],
  },
  {
    name: "idOfVersion",
    what: "the line of a text that came back beside another one is not found after an update",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "moved.set(keyOf(item), earlier)",
        "void earlier",
      ],
    ],
  },
  {
    name: "clearedOffered",
    what: "an event is offered back because a cleared rule waited for an update",
    research: [],
    patches: [
      [
        `${COMPARISON}/deletions.ts`,
        ".filter((row) => !isClearedOnly(row, item))",
        "",
      ],
    ],
  },
  {
    name: "missingRuleNotSentBack",
    what: "after a restore, an event that is there stays without its rule",
    research: [],
    patches: [
      [
        `${COMPARISON}/items.ts`,
        "has(inAccount, name) || held.has(name)) continue\n",
        `has(inAccount, name) || held.has(name)) continue
    if (rule.isValueSentBack && name === "repeat" && known.includes(name))
      continue\n`,
      ],
    ],
  },
  {
    name: "ruleNotSaid",
    what: "an older version creates a series again without its rule, and does not say so",
    research: [],
    patches: [leftOut("repeat")],
  },
  {
    name: "nameNotSaid",
    what: "an older version creates a changed date again, and does not say which date it replaces",
    research: [],
    patches: [leftOut("partOf")],
  },
  {
    name: "ruleNotSaidAgain",
    what: "an older version leaves the rule out of a creation that was refused and goes again",
    research: [],
    patches: [leftOut("repeat", "isOlder && isAgain")],
  },
  {
    name: "newRuleNotSaidAgain",
    what: "a new version leaves the rule out of a creation that was refused and goes again",
    research: [],
    patches: [leftOut("repeat", "!isOlder && isAgain")],
  },
  {
    name: "ruleNotSaidTwice",
    what: "a creation whose answer was lost goes again without its rule, once the title is typed again",
    research: [],
    patches: [
      leftOut(
        "repeat",
        'queue.some((one) => one.action === "set" && keyOf(one) === keyOf(row))',
      ),
    ],
  },
  {
    name: "copyTyped",
    what: "what a changed date copies from its series says that a student typed it",
    research: [],
    patches: [
      [
        `${ENGINE}/queueEdit.ts`,
        "        ...(edit.isRepair && { at: null }),\n",
        "",
      ],
    ],
  },
  {
    name: "typedInCopy",
    what: "what a student types in a new changed date goes with its copy of the series",
    research: [],
    patches: [
      [
        `${ENGINE}/queueEdit.ts`,
        "      : []),\n    ...setFields(edit, context),",
        "      : []),\n    ...(creation?.at === null ? [] : setFields(edit, context)),",
      ],
    ],
  },
  {
    name: "followTyped",
    what: "a changed date that follows its series says that a student typed the new value there",
    research: [],
    patches: [
      [
        `${ENGINE}/queueEdit.ts`,
        "at: isRepair ? getRepairTime(before) : now,",
        "at: now,",
      ],
    ],
  },
  {
    name: "followTypedAfterCopy",
    what: "a changed date that follows its series while its copy waits says that a student typed the new value there",
    research: [],
    patches: [
      [
        `${ENGINE}/queueEdit.ts`,
        "at: isRepair ? getRepairTime(before) : now,",
        "at: isRepair && !getOwnCreation(own) ? getRepairTime(before) : now,",
      ],
    ],
  },
  {
    name: "sentDayBefore",
    what: "a request says that it was sent a day before, so its edits look typed just now",
    research: [],
    patches: [
      [
        `${ENGINE}/client.ts`,
        "sentAt: this.#now(),",
        "sentAt: new Date(Date.parse(this.#now()) - 864e5).toISOString(),",
      ],
    ],
  },
  {
    name: "followHides",
    what: "a changed date that follows its series says that it saw a value which was hidden there",
    research: [],
    patches: [
      [
        `${ENGINE}/queueEdit.ts`,
        "Math.min(getSeen(position, own), ",
        "Math.min(isRepair ? position : getSeen(position, own), ",
      ],
    ],
  },
  {
    name: "followForgets",
    what: "a changed date that follows its series twice says nothing of the first time",
    research: [],
    patches: [
      [
        `${ENGINE}/queueEdit.ts`,
        "          getOwnVersion(own, field),\n        ),",
        "          isRepair ? 0 : getOwnVersion(own, field),\n        ),",
      ],
    ],
  },
  {
    name: "followLeftOut",
    what: "a changed date that follows its series forgets a title that its accepted copy hid",
    research: [],
    patches: [
      [`${ENGINE}/queueEdit.ts`, "...leftOut.map(({ seen }) => seen)", ""],
    ],
  },
  {
    name: "followLeavesOut",
    what: "a changed date that another device saw and deleted is offered back, because it followed its series",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        '(row.action === "create" || row.fields.length === 0) &&',
        "",
      ],
    ],
  },
  {
    name: "followTakesHeld",
    what: "a changed date that follows its series takes the place of what an older version could not send",
    research: [],
    patches: [
      [
        `${ENGINE}/queueEdit.ts`,
        '(row) => !(row.action === "create" && isOnlyHere(row)),\n    )',
        '(row) => !(row.action === "create" && isOnlyHere(row)),\n    ).concat(rows.filter((row) => isRepair && row.action === "set" && row.at === null && !own.includes(row)))',
      ],
    ],
  },
  {
    name: "followLosesTime",
    what: "a changed date that follows its series forgets when the title that waits there was typed",
    research: [],
    patches: [
      [
        `${ENGINE}/queueEdit.ts`,
        "at: isRepair ? getRepairTime(before) : now,",
        "at: isRepair ? null : now,",
      ],
    ],
  },
  {
    name: "unknownKindDropped",
    // In a page alone it is repaired: the number of items no longer matches the one
    // of the account, so everything is downloaded again.
    what: "an older version keeps no item of a kind it does not know",
    research: [],
    patches: [
      [
        `${ENGINE}/answer.ts`,
        'import { mergeCalendar } from "./calendars"\n',
        `import { mergeCalendar } from "./calendars"
import { isKnownKind } from "../contract"
`,
      ],
      [
        `${ENGINE}/answer.ts`,
        "for (const record of live) receive(context, record)",
        "for (const record of live) if (isKnownKind(record.kind)) receive(context, record)",
      ],
      [
        `${COMPARISON}/plan.ts`,
        "  for (const item of downloaded) {\n",
        "  for (const item of downloaded) {\n    if (!isKnownKind(item.kind)) continue\n",
      ],
    ],
  },
  {
    name: "unknownFieldDropped",
    what: "an older version does not keep a field it does not know",
    research: [],
    patches: [
      [
        `${ENGINE}/answer.ts`,
        'import { mergeCalendar } from "./calendars"\n',
        `import { mergeCalendar } from "./calendars"
import { KINDS } from "../contract"
`,
      ],
      [
        `${ENGINE}/answer.ts`,
        "fields: withoutFieldsOf(later, fields),",
        `fields: Object.fromEntries(
      Object.entries(withoutFieldsOf(later, fields)).filter(
        ([name]) => KINDS[kind]?.fields.includes(name) ?? true,
      ),
    ),`,
      ],
    ],
  },
  {
    name: "marksNotGivenBack",
    what: "after a restore of the server, a device gives back no mark",
    research: [],
    patches: [
      [
        `${COMPARISON}/items.ts`,
        "if (own.length === 0) return",
        'if (own.length === 0 || item.kind === "dateMark") return',
      ],
    ],
  },
  {
    name: "ruleLeftBehind",
    what: "a device gives a series to an account without its rule, and does not say so",
    research: [],
    patches: [
      [
        `${COMPARISON}/items.ts`,
        "const own = known.filter((name) => has(item.fields, name))",
        'const own = known.filter((name) => has(item.fields, name) && name !== "repeat")',
      ],
    ],
  },
  {
    name: "markAsked",
    what: "all that the account lacks is a hidden date, and a question opens",
    research: [],
    patches: [
      [
        `${COMPARISON}/items.ts`,
        MARKS_NOT_ASKED,
        `!["subject", "classMark", "dateMark"].includes(item.kind) ||
  hasTyped(item.fields)`,
      ],
    ],
  },
  {
    name: "shownDateAsked",
    what: "a date that was hidden and shown again brings a question about nothing",
    research: [],
    patches: [
      [
        `${COMPARISON}/items.ts`,
        MARKS_NOT_ASKED,
        `!["subject", "classMark"].includes(item.kind) ||
  hasTyped(item.fields)`,
      ],
    ],
  },
  {
    name: "datesCounted",
    what: "the sheet of a joining counts each changed date as an event",
    research: [],
    patches: [
      [
        `${COMPARISON}/contents.ts`,
        "const isInSeries = dates ?? findDatesOfSeries(list)",
        "const isInSeries = new Set<string>()",
      ],
    ],
  },
  {
    name: "followTakesCreation",
    what: "a new title of the series takes the time when the student created the date",
    research: [],
    patches: [
      [
        `${ENGINE}/queueEdit.ts`,
        "at: isRepair ? getRepairTime(before) : now,",
        "at: isRepair ? getRepairTime(own) : now,",
      ],
    ],
  },
  {
    name: "splitLosesTime",
    what: "a typed value of a refused creation is sent without its time, once the date follows its series",
    research: [],
    patches: [
      [
        `${ENGINE}/rows.ts`,
        "...since.filter((row) => isTyped(row) || speaksFor(row, creation)),",
        "...since,",
      ],
    ],
  },
  {
    name: "earlierDateNotCounted",
    what: "the sheet of a joining leaves out a changed date from before the day of its series",
    research: [],
    patches: [
      [
        "src/events/families.ts",
        "    first: numberOfDay(from) + repeat.shift,",
        "    first: Number.NEGATIVE_INFINITY,",
      ],
    ],
  },
  {
    name: "lastDateNotCounted",
    what: "all that a joining adds is a changed date, and the sheet says nothing of it",
    research: [],
    patches: [
      [
        `${COMPARISON}/contents.ts`,
        "return isNothing\n",
        "return isNothing && added.length === 0\n",
      ],
    ],
  },
  {
    name: "backWithoutFamily",
    what: "a series that comes back does not say which family it began",
    research: [],
    patches: [
      [
        `${COMPARISON}/families.ts`,
        "return day === null ? fields : { ...fields, partOf: { event: record, day } }",
        "return fields",
      ],
    ],
  },
  {
    name: "nameNotShown",
    what: "a joining erases which date an event replaces, and does not say so",
    research: [],
    patches: [
      [
        `${COMPARISON}/values.ts`,
        'isTypedField(field) || field === "partOf"',
        "isTypedField(field)",
      ],
    ],
  },
  ...["repeat", "hidden"].map((field): Bug => ({
    name: `${field}NotOnSheet`,
    what: `the sheet does not show that ${field} of a series is kept nowhere`,
    research: [],
    patches: [
      [
        `${COMPARISON}/compare.ts`,
        "const notKept = device.setAside ? plan.differences : []",
        `const notKept = device.setAside
    ? plan.differences.filter((one) => one.field !== "${field}")
    : []`,
      ],
    ],
  })),
]
