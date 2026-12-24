import { mkdirSync, mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { copyClass, findClass, indexTimetable } from "../../src/classes"
import { normalizeSubjectKey } from "../../src/subjects"
import { type FeedClass, fetchHistory, readFiles, type Version } from "./feed"
import { HISTORY_GROUPS, type History } from "./histories"

// Puts an edit on every coming class of real timetables, at up to 8 dates per
// file, and looks at the last version saved before the day of that class: did
// the edit follow it? The method and the counts are those of the research X02.

const DATES_PER_FILE = 8

type Tally = {
  edits: number
  /** On a class with the same title and start. */
  same: number
  /** On the same class, moved or renamed. */
  followed: number
  /** Not found, and no class has that title and start any more. */
  gone: number
  /** Not found, although a class has that title and start. */
  lost: number
  /** Why, and how many edits. */
  wrong: Map<string, number>
}

/** Rounds a half to the even number, as the research did. */
function roundHalfToEven(value: number): number {
  const floor = Math.floor(value)
  if (value - floor !== 0.5) return Math.round(value)
  return floor % 2 === 0 ? floor : floor + 1
}

function chooseDates(versions: number): number[] {
  if (versions <= 2) return [0]
  const step = (versions - 2) / (DATES_PER_FILE - 1)
  return [
    ...new Set(
      Array.from({ length: DATES_PER_FILE }, (_, index) =>
        roundHalfToEven(index * step),
      ),
    ),
  ]
}

const contentOf = ({ title, start }: FeedClass) =>
  `${normalizeSubjectKey(title)}\n${start}`

function idsByContent(classes: ReadonlyMap<string, FeedClass>) {
  const ids = new Map<string, string[]>()
  for (const event of classes.values()) {
    const content = contentOf(event)
    ids.set(content, [...(ids.get(content) ?? []), event.uid])
  }
  return ids
}

function describe(classes: ReadonlyMap<string, FeedClass>) {
  const starts = [...classes.values()].map((event) => event.rawStart).sort()
  return {
    timetable: indexTimetable([...classes.values()], []),
    ids: idsByContent(classes),
    first: starts[0] ?? "",
    last: starts.at(-1) ?? "",
  }
}

/** Why an edit counts as wrong, undefined when nothing says it is. */
function explainWrong(
  edited: FeedClass,
  found: FeedClass,
  before: ReadonlyMap<string, string[]>,
  stillThere: readonly string[],
): string | undefined {
  if (stillThere.length > 0) {
    return edited.start === found.start
      ? "the school gave its id to a parallel group with another title"
      : "its id moved, and another class has its title and time"
  }
  const existed = (before.get(contentOf(found)) ?? []).some(
    (uid) => uid !== edited.uid,
  )
  const isSameCourse =
    normalizeSubjectKey(found.title) === normalizeSubjectKey(edited.title)
  return existed && isSameCourse
    ? "the school gave its id to another class of the same course"
    : undefined
}

function replayFile(versions: readonly Version[], tally: Tally, name: string) {
  if (versions.length < 2) return
  for (const index of chooseDates(versions.length)) {
    const now = versions[index]
    if (!now) continue
    const classes = now.classes()
    const { ids: before, timetable } = describe(classes)
    const later = new Map<number, ReturnType<typeof describe>>()
    for (const edited of classes.values()) {
      const day = edited.rawStart.slice(0, 8)
      if (day <= now.day) continue
      const last = versions.findLastIndex((version) => version.day <= day)
      const then = versions[last]
      if (last <= index || !then) continue
      const after = later.get(last) ?? describe(then.classes())
      later.set(last, after)
      // The file no longer covers that date.
      if (edited.rawStart < after.first || edited.rawStart > after.last)
        continue

      tally.edits += 1
      const stillThere = after.ids.get(contentOf(edited)) ?? []
      const match = findClass(copyClass(edited, timetable), after.timetable)
      const found = match?.events[0]
      if (!found) {
        tally[stillThere.length > 0 ? "lost" : "gone"] += 1
      } else if (contentOf(found) === contentOf(edited)) {
        tally.same += 1
      } else {
        const reason = explainWrong(edited, found, before, stillThere)
        if (reason) {
          const line = `${name}: class of ${edited.start}, now ${found.start}: ${reason}`
          tally.wrong.set(line, (tally.wrong.get(line) ?? 0) + 1)
        } else {
          tally.followed += 1
        }
      }
    }
  }
}

const sum = (counts: Iterable<number>) =>
  [...counts].reduce((total, count) => total + count, 0)

/** Runs the groups that hold one of `names`, all of them by default. */
async function replay(names: readonly string[]): Promise<boolean> {
  const folder = mkdtempSync(join(tmpdir(), "class-histories-"))
  try {
    return await replayIn(folder, names)
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}

async function replayIn(root: string, names: readonly string[]) {
  let isComplete = true
  let isAsGood = true
  const rows: Record<string, Record<string, number>> = {}
  const reasons: string[] = []

  const groups = HISTORY_GROUPS.filter(
    ({ histories }) =>
      names.length === 0 || histories.some(({ name }) => names.includes(name)),
  )
  const fetched = new Set<History>()
  await Promise.all(
    groups
      .flatMap(({ histories }) => histories)
      .map(async (history) => {
        console.log(`Fetching ${history.url} at ${history.commit}`)
        const folder = join(root, history.name)
        mkdirSync(folder)
        try {
          await fetchHistory(folder, history)
          fetched.add(history)
        } catch (error) {
          console.error(`Skipped ${history.name}: ${String(error)}`)
          isComplete = false
        }
      }),
  )

  for (const { system, histories, limits } of groups) {
    const tally: Tally = {
      edits: 0,
      same: 0,
      followed: 0,
      gone: 0,
      lost: 0,
      wrong: new Map(),
    }
    for (const history of histories) {
      if (!fetched.has(history)) continue
      for (const versions of readFiles(join(root, history.name), history))
        replayFile(versions, tally, history.name)
    }
    const wrong = sum(tally.wrong.values())
    rows[system] = {
      edits: tally.edits,
      same: tally.same,
      followed: tally.followed,
      gone: tally.gone,
      lost: tally.lost,
      "lost (research)": limits.lost,
      wrong,
      "wrong (research)": limits.wrong,
    }
    if (tally.edits !== limits.edits) {
      console.error(`${system}: expected ${limits.edits} edits`)
      isComplete = false
    }
    if (tally.lost > limits.lost || wrong > limits.wrong) isAsGood = false
    for (const [line, count] of tally.wrong)
      reasons.push(`${String(count).padStart(4)} x ${line}`)
  }

  console.table(rows)
  if (reasons.length > 0) console.log(["Wrong:", ...reasons].join("\n"))
  if (!isComplete) console.error("Some histories are missing or have changed.")
  if (!isAsGood) console.error("Worse than the research.")
  return isComplete && isAsGood
}

process.exitCode = (await replay(process.argv.slice(3))) ? 0 : 1
