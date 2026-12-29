import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { parseArgs } from "node:util"
import { findBug, NEW_BUGS, RESEARCH_BUGS } from "../sync/simulator/bugs"
import { EXCEPTIONS, type Exception, Violation } from "../sync/simulator/judge"
import {
  type ActionName,
  describeScript,
  drawCalendars,
  drawLines,
  drawMoves,
  drawOffers,
  drawScript,
  type Script,
  shorten,
} from "../sync/simulator/script"
import { ALL_CASES as CASES } from "../sync/simulator/allCases"
import type { Case } from "../sync/simulator/cases"
import { runCase } from "../sync/simulator/runCase"
import { getServerOptions } from "../sync/simulator/realServer"
import { drawPlanned } from "../sync/simulator/plannedScript"
import {
  describeStory,
  findSmallestStory,
} from "../sync/simulator/smallestStory"
import { findKnown } from "../sync/simulator/knownAlarms"
import { drawHeld, drawSeries } from "../sync/simulator/seriesScript"
import { runScript, type WorldOptions } from "../sync/simulator/world"
import { addFailure, type Failure } from "./failureText"

// Random scripts of the account sync, or one of them again:
//
//   pnpm simulate                         for two minutes, from a new seed
//   pnpm simulate --seed 1234             this one, shortened, step by step
//   pnpm simulate --from 1 --scripts 500  these ones
//   pnpm simulate --offers                about offers when the account changes
//   pnpm simulate --series                about events that repeat
//   pnpm simulate --held                  about what an app keeps until its update
//   pnpm simulate --edits                 about dates that several devices change
//   pnpm simulate --moves                 about tasks that go to another event
//   pnpm simulate --calendars             about calendars that are added again
//   pnpm simulate --lines                 about texts that several devices bring back
//   pnpm simulate --case "contract 5"     one written by hand, step by step
//   pnpm simulate --bugs all              the planted bugs, and who finds them
//   pnpm simulate --cases                 all those written by hand
//   pnpm simulate --minutes 60 --failures folder
//   pnpm simulate --search --minutes 60 --failures folder
//                                         an alarm is written, and fails nothing
//
// On the real server: server/test/simulation/simulation.ts.

const { values } = parseArgs({
  options: {
    seed: { type: "string" },
    case: { type: "string" },
    cases: { type: "boolean", default: false },
    /** "2/4": the second quarter of `--cases`, to run them side by side. */
    part: { type: "string", default: "1/1" },
    /** "all", or a part of a name. */
    bugs: { type: "string" },
    /** The name of a bug that is planted in the real server. */
    planted: { type: "string" },
    from: { type: "string" },
    scripts: { type: "string" },
    minutes: { type: "string", default: "2" },
    /** Goes with `--seed` too: the seeds of these scripts are their own. */
    offers: { type: "boolean", default: false },
    series: { type: "boolean", default: false },
    held: { type: "boolean", default: false },
    edits: { type: "boolean", default: false },
    moves: { type: "boolean", default: false },
    calendars: { type: "boolean", default: false },
    lines: { type: "boolean", default: false },
    without: { type: "string", default: "" },
    /** Numbers of `KIND_CHOICES`: "0" for scripts with calendars only. */
    kinds: { type: "string" },
    /** A folder: one text for each rule that a script broke, named after it. */
    failures: { type: "string" },
    /**
     * New seeds find a story now and then that D02 accepts and that the judge does not
     * know. Somebody sorts it, so it is written in `--failures` and the command ends well.
     * An error that is no rule of the judge still fails it, and so does a search that
     * stops at `--most` or plays nothing.
     */
    search: { type: "boolean", default: false },
    /** Stops after this number of failures. */
    most: { type: "string", default: "3" },
    /** Making one short takes hundreds of scripts: with many failures, no time is left. */
    shortened: { type: "string", default: "3" },
    /** The script as it was drawn. */
    whole: { type: "boolean", default: false },
  },
})
const print = (text: string) => {
  process.stdout.write(`${text}\n`)
}

const options = {
  without: values.without.split(",").filter(Boolean) as ActionName[],
}
const drawAny = (seed: number): Script => {
  if (values.series) return drawSeries(seed)
  if (values.held) return drawHeld(seed)
  if (values.edits) return drawPlanned(seed)
  if (values.moves) return drawMoves(seed)
  if (values.calendars) return drawCalendars(seed)
  if (values.lines) return drawLines(seed)
  return values.offers ? drawOffers(seed) : drawScript(seed, options)
}
const drawSeed = (seed: number): Script => {
  const drawn = drawAny(seed)
  return values.kinds === undefined
    ? drawn
    : { ...drawn, kinds: values.kinds.split(",").map(Number) }
}
/** The options that change what a seed draws. */
const DRAWN_WITH = [
  ...(
    [
      "offers",
      "series",
      "held",
      "edits",
      "moves",
      "calendars",
      "lines",
    ] as const
  )
    .filter((name) => values[name])
    .map((name) => ` --${name}`),
  values.kinds ? ` --kinds ${values.kinds}` : "",
].join("")
const server = getServerOptions({ isCompared: values.planted === undefined })
/** In the folder of client-core, or in that of the server. */
const replayWith = (options: string) =>
  server.createServer
    ? `SIMULATE="${options}" pnpm simulate`
    : `pnpm simulate ${options}`
const isAlarm = (error: Error) => error.name === "Violation"
/** The first words of a violation name its rule. Any other error has one name. */
const ruleOf = (error: Error) =>
  isAlarm(error)
    ? (error.message.split(":")[0] ?? "")
    : "an error that is no rule"

/** The file is named after the rule, and the title of an issue after the file. */
function keepFailure(rule: string, failure: Failure) {
  const { failures: folder } = values
  if (!folder) return
  mkdirSync(folder, { recursive: true })
  const name = rule
    .replace(/[^\w]+/gu, " ")
    .trim()
    .slice(0, 60)
    .trim()
  const file = `${folder}/${name || "no name"}.md`
  // Another mode of the same night may have met this rule too.
  const written = existsSync(file) ? readFileSync(file, "utf8") : null
  writeFileSync(file, addFailure(written, failure))
}

async function getShortest(seed: number, rule: string) {
  return shorten(drawSeed(seed), async (candidate) => {
    const { failure } = await runScript(candidate, server)
    return failure !== null && ruleOf(failure) === rule
  })
}

/**
 * Whether the alarm is known, and what it really needs. The model answers much faster
 * than the server, so it plays the stories when it gives the same alarm.
 */
async function explain(shortest: Script, rule: string): Promise<string> {
  const known = findKnown(shortest)
  const lines = known
    ? [`Known alarm, ${known.verdict}: ${known.story} ${known.because}`]
    : []
  const isOnServer = Boolean(server.createServer)
  const { failure } = isOnServer ? await runScript(shortest) : { failure: null }
  const isOfBoth = failure !== null && ruleOf(failure) === rule
  if (isOnServer)
    lines.push(
      isOfBoth
        ? "The model gives the same alarm, and plays this story:"
        : "The model does not give this alarm: only the real server does.",
    )
  const options = isOfBoth ? {} : server
  try {
    const story = await findSmallestStory(shortest, (one) =>
      runScript(one, options),
    )
    if (story) lines.push(describeStory(story))
  } catch (error) {
    // The script is still reported.
    process.exitCode = 1
    lines.push(`No smallest story: ${String(error)}`)
  }
  return lines.join("\n")
}

async function describeShortest(seed: number, failure: Error) {
  const rule = ruleOf(failure)
  const shortest = await getShortest(seed, rule)
  const { failure: last } = await runScript(shortest, server)
  // A failure of the server or of the machine may not come a second time.
  return last
    ? {
        text: `Seed ${seed}: ${last.message}\n${describeScript(shortest)}\n\n${await explain(shortest, rule)}`,
        message: `${findKnown(shortest) ? "known, " : ""}${last.message}`,
      }
    : {
        text: `Seed ${seed}, and it passes when it is played again: ${failure.stack}\n${describeScript(drawSeed(seed))}`,
        message: `it passes when it is played again: ${failure.message}`,
      }
}

async function replay(seed: number) {
  const drawn = drawSeed(seed)
  const { failure } = await runScript(drawn, server)
  const script =
    failure && !values.whole ? await getShortest(seed, ruleOf(failure)) : drawn
  const last = await runScript(script, { ...server, trace: print })
  print(`\nSeed ${seed}\n${describeScript(script)}`)
  print(last.failure ? `\n${last.failure.stack}` : "\nNothing to say")
  if (!last.failure) return
  process.exitCode = 1
  if (!values.whole) print(`\n${await explain(script, ruleOf(last.failure))}`)
}

async function replayCase(name: string) {
  const found = CASES.find((one) => one.name.includes(name))
  if (!found) throw new Error(`No case is named ${name}`)
  print(`${found.name}\n${describeScript(found.script)}\n`)
  const { failure, used } = await runCaseAtEachCut(found, {
    ...server,
    trace: print,
  })
  print(`\n${failure ? failure.stack : "Nothing to say"}`)
  if (used.length > 0) print(`Accepted: ${used.join(", ")}`)
  if (failure) process.exitCode = 1
}

/**
 * The real server cuts by bytes, so a page of one item may have room for a second
 * one that is short, or none for a longer one, which then comes a request later.
 * Such a script may miss its own end there and break no rule: it has to reach it
 * with one of these sizes, and a broken rule is a failure with each of them.
 */
const SIZES_OF_ONE = [1, 0, 0.4, 0.5, 2]

/** Also when it needs other exceptions than those it is written for. */
async function runWritten(
  one: Case,
  options: WorldOptions,
): ReturnType<typeof runCase> {
  const { failure, used } = await runCase(one, options)
  const accepts =
    (server.createServer ? one.acceptsOnServer : undefined) ?? one.accepts
  const [found, expected] = [used, accepts.toSorted()].map((names) =>
    names.join(", "),
  )
  if (failure || found === expected) return { failure, used }
  const wrong = new Violation(
    "CASE",
    `it accepts ${expected || "nothing"}, and it needed ${found || "nothing"}`,
  )
  return { failure: wrong, used }
}

async function runCaseAtEachCut(one: Case, options: WorldOptions = server) {
  const isOnServer = Boolean(server.createServer) && one.script.page === 1
  let outcome = await runWritten(one, options)
  const tries = SIZES_OF_ONE.map((page) => ({
    ...one,
    script: { ...one.script, page },
  }))
  for (const next of isOnServer ? tries.slice(1) : []) {
    if (!outcome.failure || ruleOf(outcome.failure) !== "CASE") break
    outcome = await runWritten(next, options)
  }
  return outcome
}

async function runCases() {
  const [part = 1, parts = 1] = values.part.split("/").map(Number)
  const cases = CASES.filter((_, i) => i % parts === part - 1)
  let failures = 0
  for (const one of cases) {
    const { failure } = await runCaseAtEachCut(one)
    if (!failure) continue
    failures += 1
    const text = `${one.name}\n  ${failure.message}`
    print(text)
    keepFailure("a script written by hand", {
      text: `${text}\n${describeScript(one.script)}`,
      message: failure.message,
      again: replayWith(`--case '${one.name.replaceAll("'", "")}'`),
    })
  }
  print(`${cases.length} scripts written by hand: ${failures} failed`)
  if (failures > 0 || cases.length === 0) process.exitCode = 1
}

async function plantBugs(part: string) {
  const bugs = [...RESEARCH_BUGS, ...NEW_BUGS].filter(
    ({ name }) => part === "all" || name.includes(part),
  )
  if (bugs.length === 0) throw new Error(`No bug is named ${part}`)
  for (const bug of bugs) {
    const found = await findBug(bug, { isAll: true })
    const names = bug.research.length > 0 ? ` (${bug.research.join(", ")})` : ""
    print(`${bug.name}${names}: ${bug.what}`)
    print(`  found by ${found.length}: ${found.slice(0, 3).join(" | ")}`)
    if (found.length === 0) process.exitCode = 1
  }
}

/** The scripts that find a bug of the model find it in the real server too. */
async function findPlanted(name: string) {
  const bug = [...RESEARCH_BUGS, ...NEW_BUGS].find((one) => one.name === name)
  if (!bug) throw new Error(`No bug is named ${name}`)
  const finders = await findBug(bug, { isAll: true })
  let missed = 0
  for (const one of CASES.filter((each) => finders.includes(each.name))) {
    const { failure } = await runCaseAtEachCut(one)
    if (failure && failure.name !== "Violation") throw failure
    // A script that misses its own end says nothing about the bug.
    if (failure && ruleOf(failure) !== "CASE") {
      print(`${name}: ${bug.what}\n  found by ${one.name}: ${failure.message}`)
      return
    }
    missed += 1
  }
  print(`${name}: NOT found, by ${missed} scripts`)
  process.exitCode = 1
}

async function runMany() {
  const minutes = Number(values.minutes)
  if (!(minutes > 0 && Number.isFinite(minutes)))
    throw new Error(`--minutes is a number above 0, not ${values.minutes}`)
  const from = Number(values.from ?? Date.now() % 1_000_000_000)
  const most = Number(values.scripts ?? Number.POSITIVE_INFINITY)
  const start = performance.now()
  const end = start + minutes * 60_000
  const used = new Map<Exception, number>()
  const met = { kept: 0, ended: 0 }
  const left = new Map<string, number>()
  const failed = new Map<string, number>()
  let failures = 0
  let errors = 0
  let done = 0
  while (done < most && failures < Number(values.most)) {
    if (values.scripts === undefined && performance.now() > end) break
    const seed = from + done
    const {
      failure,
      used: usedNow,
      offersMet,
      calendarMet,
    } = await runScript(drawSeed(seed), server)
    met.kept += offersMet.kept
    met.ended += offersMet.ended
    for (const [name, count] of usedNow)
      used.set(name, (used.get(name) ?? 0) + count)
    for (const [name, count] of calendarMet)
      left.set(name, (left.get(name) ?? 0) + count)
    done += 1
    if (!failure) continue
    failures += 1
    if (!isAlarm(failure)) errors += 1
    const rule = ruleOf(failure)
    const before = failed.get(rule) ?? 0
    failed.set(rule, before + 1)
    const { text, message } =
      before < Number(values.shortened)
        ? await describeShortest(seed, failure)
        : { text: null, message: failure.message }
    const again = replayWith(`--seed ${seed}${DRAWN_WITH}`)
    print(`${text ?? `Seed ${seed}: ${message}`}\nAgain: ${again}\n`)
    keepFailure(rule, { text, message, again })
  }
  const seconds = Math.round((performance.now() - start) / 1000)
  print(
    `${done} scripts, seeds ${from} to ${from + done - 1}, in ${seconds} s: ${failures} failed`,
  )
  print(`  offers at a joining: ${met.kept} stayed, ${met.ended} ended`)
  for (const [name, text] of Object.entries(EXCEPTIONS))
    print(`  accepted ${used.get(name as Exception) ?? 0} times. ${text}`)
  for (const [name, count] of left)
    print(`  left ${count} times in a calendar: ${name}`)
  const isStopped = failures >= Number(values.most)
  const fails = values.search ? errors > 0 || isStopped : failures > 0
  // Nothing was played, so nothing is proven.
  if (fails || done === 0) process.exitCode = 1
}

if (values.case !== undefined) await replayCase(values.case)
else if (values.cases) await runCases()
else if (values.planted !== undefined) await findPlanted(values.planted)
else if (values.bugs !== undefined) await plantBugs(values.bugs)
else if (values.seed !== undefined) await replay(Number(values.seed))
else await runMany()
