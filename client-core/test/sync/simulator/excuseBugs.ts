import type { Bug } from "./bugs"

// What the judge let pass because something else in the same script was accepted. Each one
// is found by a script of `excuseCases.ts`.

const SERVER = "test/sync/simulator/server.ts"
const APP = "test/sync/simulator/plannedEdits.ts"
const DATES = "src/events/dates.ts"

const PLANNED = "  const edits = writes.map(toEdit)\n"
const WRITTEN = "      const value = fields[name] ?? null\n"
const UNDONE =
  "      edits.push({ ...edit, fields: Object.fromEntries(kept) })\n  }\n"
const TASK_MADE =
  '    edits: [...edits, { do: "create", kind, record, fields }],\n'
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
      DATES,
      "  if (day === undefined || day === null) return named && firstOf(named)\n",
      `  if (day === undefined || day === null) return named && firstOf(named)
  if (day === "2026-10-22") day = "2026-10-15"
`,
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
      "src/sync/comparison/families.ts",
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
    "      dates.push(date)\n",
    `      dates.push(
        date.day === "2026-10-22" ? { ...date, day: "2026-10-15" } : date,
      )
`,
  ]),
]
