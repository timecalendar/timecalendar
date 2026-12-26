import type { Fields, LocalRecord } from "../../../src/sync/contract"
import { addDays, keyOfDate, partOfIn } from "./calendar"
import type { Records, Screen } from "./calendarStep"
import { toText } from "./toText"

// What one undo may write, for `calendarJudge.ts`. It takes back what the last edit of the
// device wrote, where it still is, and nothing else: what came meanwhile stays (D03).

type Edit = { readonly before: Screen; readonly after: Screen }

/** A mark is never deleted: to take a deletion back makes it visible. */
const valueIn = (fields: Fields | undefined, name: string) =>
  toText(fields?.[name] ?? (name === "hidden" ? false : null))

/** The names in it can be new ones: an undo gives a deleted event another id. */
const contentOf = ({ kind, fields }: LocalRecord) => {
  const { owner: _, partOf: __, date: ___, ...content } = fields
  return toText([kind, content])
}

/**
 * The edit took this part out of its family, where the next part stopped it. Its own rule
 * says that end since, and the undo leaves it out of the family.
 */
function ruleOfItsOwn({ before, after }: Edit, key: string): Fields {
  const [was, is] = [before.records.get(key), after.records.get(key)]
  const part = before.parts.find(({ record }) => record === was?.record)
  const hasLeft = is && partOfIn(was?.fields ?? {}) && !partOfIn(is.fields)
  if (!hasLeft || !part?.end) return {}
  const until = addDays(part.end, -1)
  const isCut = !part.rule.until || until < part.rule.until
  return isCut ? { repeat: { ...part.rule, until } } : {}
}

/**
 * What the item had before the edit. An event that the edit made for one date stays, and
 * shows what the date showed.
 */
function fieldsBefore(
  { before, after }: Edit,
  key: string,
): Fields | undefined {
  const date = partOfIn(after.records.get(key)?.fields ?? {})
  const old = before.records.get(key)
  if (old) return { ...old.fields, ...ruleOfItsOwn({ before, after }, key) }
  if (!date) return undefined
  const name = keyOfDate({ event: "", date })
  const shown = before.calendar.dates.find((one) => keyOfDate(one) === name)
  if (!shown) return undefined
  const [startsAt, endsAt] = [new Date(shown.startsAt), new Date(shown.endsAt)]
  const time = {
    startsAt: startsAt.toISOString(),
    endsAt: endsAt.toISOString(),
  }
  return { ...shown.fields, time }
}

/** The edit wrote this field, nobody wrote it since, and the undo gives the old value. */
function isTakenBack(
  edit: Edit,
  key: string,
  name: string,
  undo: { readonly before: Records; readonly after: Records },
): boolean {
  const valueOf = (records: Records) => valueIn(records.get(key)?.fields, name)
  const was = valueIn(fieldsBefore(edit, key), name)
  const wrote = valueOf(edit.after.records)
  return (
    was !== wrote &&
    valueOf(undo.before) === wrote &&
    valueOf(undo.after) === was
  )
}

export function checkUndo(
  edit: Edit,
  { before, after }: Edit,
): readonly string[] {
  const undo = { before: before.records, after: after.records }
  // Each deleted item comes back once.
  const deleted = [...edit.before.records]
    .filter(([key]) => !edit.after.records.has(key))
    .map(([, record]) => contentOf(record))
  const isBack = (record: LocalRecord) => {
    const index = deleted.indexOf(contentOf(record))
    if (index >= 0) deleted.splice(index, 1)
    return index >= 0
  }
  const added = [...undo.after]
    .filter(([key, record]) => !undo.before.has(key) && !isBack(record))
    .map(([key]) => `${key} is new`)
  const changed = [...undo.before].flatMap(([key, { fields }]) => {
    const now = undo.after.get(key)?.fields
    if (!now) {
      // Not with what another device wrote on it since.
      const made = edit.after.records.get(key)
      const isAsMade = toText(made?.fields ?? null) === toText(fields)
      const isMade = !edit.before.records.has(key) && isAsMade
      return isMade ? [] : [`${key} is gone`]
    }
    return [...new Set([...Object.keys(fields), ...Object.keys(now)])]
      .filter(
        (name) =>
          valueIn(now, name) !== valueIn(fields, name) &&
          !isTakenBack(edit, key, name, undo),
      )
      .map((name) => `${key} has ${name} ${valueIn(now, name)}`)
  })
  return [...added, ...changed]
}
