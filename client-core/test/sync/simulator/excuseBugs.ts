import type { Bug } from "./bugs"

// What the judge let pass because something else in the same script was accepted. Each one
// is found by a script of `excuseCases.ts`.

const CLIENT = "src/sync/engine/client.ts"
const COMPARE = "src/sync/comparison/compare.ts"
const SERVER = "test/sync/simulator/server.ts"
const APP = "test/sync/simulator/plannedEdits.ts"
const DATES = "src/events/dates.ts"
const ITEMS = "src/sync/comparison/items.ts"
const FAMILIES = "src/sync/comparison/families.ts"

const PLANNED = "  const edits = writes.map(toEdit)\n"
const WRITTEN = "      const value = fields[name] ?? null\n"
const UNDONE =
  "      edits.push({ ...edit, fields: Object.fromEntries(kept) })\n  }\n"
const TASK_MADE =
  '    edits: [...edits, { do: "create", kind, record, fields }],\n'
const ITEMS_OF_BOTH =
  "const items = [...plan.records.values(), ...live.values()]"
/** The account says that it took these values, and has those of before. */
const keepIf = (isKept: string) =>
  `      const old = ${isKept} ? record.fields[name] : undefined
      const value = (old ? old.value : fields[name]) ?? null
`

type Patch = Bug["patches"][number]
const bug = (name: string, what: string, ...patches: Patch[]): Bug => ({
  name,
  what,
  research: [],
  patches,
})

export const EXCUSE_BUGS: readonly Bug[] = [
  bug(
    "deletesElsewhere",
    "the deletion of an event takes the tasks of others",
    [
      SERVER,
      "              ownerEventOf(valuesOf(task)) === record,",
      "              Boolean(record),",
    ],
  ),
  bug(
    "repairedTextIgnored",
    "the account takes the owner that a device gives back, and not the text",
    [SERVER, WRITTEN, keepIf('change.at === null && name === "text"')],
  ),
  bug("moveIgnored", "the account accepts a move, and keeps the old event", [
    SERVER,
    WRITTEN,
    keepIf('name === "owner"'),
  ]),
  bug(
    "clearingIgnored",
    "the account says that it cleared a field, and keeps the value",
    [SERVER, WRITTEN, keepIf("fields[name] === null")],
  ),
  bug(
    "seriesTitleIgnored",
    "the account accepts a title for a series, and keeps the old one",
    [
      SERVER,
      WRITTEN,
      keepIf('name === "title" && Boolean(record.fields.repeat?.value)'),
    ],
  ),
  bug(
    "seriesHourIgnored",
    "the account accepts an hour for a series, and keeps the old one",
    [
      SERVER,
      WRITTEN,
      keepIf('name === "time" && Boolean(record.fields.repeat?.value)'),
    ],
  ),
  bug(
    "partForgetsRule",
    "the account accepts a rule for a part that left its family, and keeps the old one",
    [
      SERVER,
      WRITTEN,
      keepIf(`name === "repeat" && !record.fields.partOf?.value &&
        Number(record.fields.partOf?.version) > Number(record.fields.repeat?.version)`),
    ],
  ),
  bug(
    "refusedStays",
    "what waits behind a refused creation is not sent when another device made the item",
    [
      "src/sync/engine/rows.ts",
      "  if (!creation) return null\n",
      "  if (!creation || creation.refused.length > 0) return null\n",
    ],
  ),
  bug(
    "dateNotDiscarded",
    "the account does not say what was typed on a deleted date",
    [
      SERVER,
      "...(discarded && hasUnseen && { discarded }),",
      "...(discarded && hasUnseen && !discarded.partOf && { discarded }),",
    ],
  ),
  bug(
    "weekBefore",
    "a date that the student opens is the one of a week before",
    [
      "src/events/seenDate.ts",
      "  event: event.id,\n  day,\n})",
      `  event: event.id,
  day: day === "2026-10-22" ? "2026-10-15" : day,
})`,
    ],
  ),
  bug(
    "weekBeforeFound",
    "the date that the student opened is looked for a week before",
    [
      "src/events/seenDate.ts",
      "  return own.hidden.has(day) ? null : date\n",
      `  if (own.hidden.has(day)) return null
  return day === "2026-10-22" ? dateOn(own, number - 7) : date
`,
    ],
  ),
  bug(
    "changedNotFound",
    "an edit of a date that was changed alone writes nothing",
    [
      "src/events/seenDate.ts",
      "    return isIt ? once : null\n",
      "    return isIt && !once.event.partOf ? once : null\n",
    ],
  ),
  bug("datesTwice", "each event of one date shows twice", [
    DATES,
    "  const dates = [...alone]\n",
    "  const dates = [...alone, ...alone]\n",
  ]),
  bug("taskTwice", "one tap writes a task twice", [
    APP,
    TASK_MADE,
    `    edits: [
      ...edits,
      { do: "create", kind, record, fields },
      { do: "create", kind, record: newId(), fields },
    ],
`,
  ]),
  bug(
    "placeTakesTask",
    "a new place for all the dates takes a task of one of them to the first",
    [
      APP,
      PLANNED,
      `${PLANNED}  const isPlace =
    edit.do === "change" && edit.form.saved.location !== edit.form.opened.location
  const alone = new Set(
    content.events.flatMap(({ id, repeat }) => (repeat ? [] : [id])),
  )
  if (isPlace)
    for (const { kind, record, fields } of records)
      if (kind === "task" && alone.has(ownerIn(fields) ?? ""))
        edits.push({
          do: "change",
          kind,
          record,
          fields: { owner: { personalEvent: input.open.event } },
        })
`,
    ],
  ),
  bug(
    "familyOfAnother",
    "a series that comes back names the family of another one",
    [
      FAMILIES,
      "{ ...fields, partOf: { event: record, day } }",
      '{ ...fields, partOf: { event: record.replace(/.$/, "f"), day } }',
    ],
  ),
  bug(
    "undoneStaysHidden",
    "a new rule writes again that the hidden dates are hidden",
    [
      APP,
      PLANNED,
      `${PLANNED}  if (edit.do === "change" && edit.repeat !== undefined)
    for (const { kind, record, fields } of records)
      if (kind === "dateMark" && fields.hidden === true)
        edits.push({ do: "change", kind, record, fields: { hidden: true } })
`,
    ],
  ),
  bug("partTakesEnd", "a part ends in the account before its own first date", [
    SERVER,
    WRITTEN,
    `      const isPart = name === "repeat" && fields.repeat && fields.partOf
      const end = isPart && { ...(fields.repeat as object), until: "2026-10-22" }
      const value = end || (fields[name] ?? null)
`,
  ]),
  bug(
    "otherPartGoes",
    "to delete a series deletes the one of the same day too",
    [
      APP,
      PLANNED,
      `${PLANNED}  const partIn = ({ fields: { partOf } }: LocalRecord) =>
    (partOf as { day?: string } | null | undefined)?.day
  const isWhole = edit.do === "delete" && asked.answer === "all"
  const mine = records.find(({ record }) => record === input.open.event)
  for (const one of records)
    if (isWhole && mine?.fields.partOf && partIn(one) === partIn(mine))
      if (one.fields.repeat && one !== mine)
        edits.push({ do: "delete", kind: "personalEvent", record: one.record })
`,
    ],
  ),
  bug(
    "earlierDatesFreed",
    "the deletion of a date and the next ones shows the hidden dates before it again",
    [
      APP,
      PLANNED,
      `${PLANNED}  if (edit.do === "delete" && asked.answer === "following")
    for (const { kind, record, fields } of records)
      if (kind === "dateMark" && fields.hidden === true)
        edits.push({ do: "change", kind, record, fields: { hidden: false } })
`,
    ],
  ),
  bug("undoDeletesTask", "an undo deletes every task of the device", [
    APP,
    UNDONE,
    `${UNDONE}  for (const { kind, record } of records)
    if (kind === "task") edits.push({ do: "delete", kind, record })
`,
  ]),
  bug("undoClearsNote", "an undo clears every note of the device", [
    APP,
    UNDONE,
    `${UNDONE}  for (const { kind, record, fields } of records)
    if (kind === "personalEvent" && fields.description)
      edits.push({ do: "change", kind, record, fields: { description: null } })
`,
  ]),
  bug(
    "restoredTitleLost",
    "after a restore, a changed date that a device gives back has the title of its series",
    [
      SERVER,
      WRITTEN,
      `      const isBack = change.at === null && name === "title" && fields.partOf
      const isRestored = this.#account.restores.length > 0
      const value = isBack && isRestored ? "Club" : (fields[name] ?? null)
`,
    ],
  ),
  bug(
    "undoDeletesPart",
    "an undo deletes the part that it made, with what another device wrote on it",
    [
      APP,
      "if (!isAsLeft || hasOthers) return null",
      "if (hasOthers) return null",
    ],
  ),
  bug("undoMovesTask", "an undo puts every task on another date", [
    APP,
    UNDONE,
    `${UNDONE}  const changed = records.findLast(({ fields }) => fields.partOf)
  const owner = { personalEvent: changed?.record ?? family }
  for (const { kind, record, fields } of records)
    if (kind === "task" && ownerIn(fields) !== owner.personalEvent)
      edits.push({ do: "change", kind, record, fields: { owner } })
`,
  ]),
  bug(
    "taskOnFirstToo",
    "one tap on a date writes the task on the first date of the series too",
    [
      APP,
      TASK_MADE,
      `    edits: [
      ...edits,
      { do: "create", kind, record, fields },
      {
        do: "create",
        kind,
        record: newId(),
        fields: { ...fields, owner: { personalEvent: input.open.event } },
      },
    ],
`,
    ],
  ),
  bug("dateNamedAsAnother", "a date has the name of the one of a week before", [
    DATES,
    "    day: nameOf(repeat, number),\n",
    `    day:
      nameOf(repeat, number) === "2026-10-22"
        ? "2026-10-15"
        : nameOf(repeat, number),
`,
  ]),
  bug(
    "lateEditLost",
    "the server refuses each later edit once it was restored",
    [
      SERVER,
      "(change.at === null || present.typed > typed)",
      "(change.at === null || present.typed > typed || this.#account.restores.length > 0)",
    ],
  ),
  bug("titleNotRepaired", "a title is not given back after a restore", [
    ITEMS,
    "known.includes(name) && !isWrittenOnce(name)",
    'known.includes(name) && !isWrittenOnce(name) && name !== "title"',
  ]),
  bug(
    "dateTitleKept",
    "after a restore, a device does not say the title of a changed date",
    [
      ITEMS,
      "    if (!isDecided && isSentBack) {\n",
      `    if (!isDecided && isSentBack) {
      if (name === "title" && here.fields.partOf) continue
`,
    ],
  ),
  bug(
    "lostMarkGoes",
    "a hidden date goes to an account that knows nothing of its series",
    [COMPARE, "  dropLostMarks(plan, account)\n", ""],
  ),
  bug(
    "markOfDeviceLost",
    "a hidden date goes away when only the device has its series",
    [FAMILIES, ITEMS_OF_BOTH, "const items = [...live.values()]"],
  ),
  bug(
    "markOfAccountLost",
    "a hidden date goes away when only the account has its series",
    [FAMILIES, ITEMS_OF_BOTH, "const items = [...plan.records.values()]"],
  ),
  bug("backLosesRule", "a series that comes back shows once", [
    FAMILIES,
    "{ ...fields, partOf: { event: record, day } }",
    "{ ...fields, repeat: null, partOf: { event: record, day } }",
  ]),
  bug("jamaisLeavesFamily", '"Jamais" takes the event out of its family', [
    APP,
    PLANNED,
    `${PLANNED}  if (edit.do === "change" && edit.repeat === null)
    for (const one of [...edits])
      if (one.do === "change" && one.fields.repeat === null)
        edits.push({ ...one, fields: { partOf: null } })
`,
  ]),
  bug(
    "ruleTakesNotes",
    "the account clears the notes of an event that starts to repeat",
    [
      SERVER,
      "      fields: { ...record.fields, ...Object.fromEntries(written) },\n",
      `      fields: {
        ...record.fields,
        ...Object.fromEntries(written),
        ...(fields.repeat &&
          record.fields.description && {
            description: { ...record.fields.description, value: null, version },
          }),
      },
`,
    ],
  ),
  bug(
    "undoneInPart",
    "an undo brings a series back when one of its hidden dates is gone",
    [APP, "  if (isAboutDates && !isInPlace) return null\n", ""],
  ),
  bug("linkUnsaid", "a sign-out says nothing of a calendar that waits", [
    CLIENT,
    "  const { waiting, refused } = getUnsent(snapshot)\n",
    `  const { waiting: all, refused } = getUnsent(snapshot)
  const waiting = all.filter(({ kind }) => kind !== "calendar")
`,
  ]),
  bug(
    "lostCounted",
    "a joining says that it adds a calendar that the server lost",
    [
      COMPARE,
      "...lacked.filter(({ isSent }) => isSent).map(",
      "...lacked.map(",
    ],
  ),
  bug(
    "completedUnsaid",
    "a joining does not say which calendars get a value from the device",
    [
      COMPARE,
      "    ...completed,\n  ]",
      '    ...completed.filter(({ kind }) => kind !== "calendar"),\n  ]',
    ],
  ),
]
