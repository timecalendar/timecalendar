import { existsSync, mkdirSync, writeFileSync } from "node:fs"
import { parseArgs } from "node:util"
import { findBug, NEW_BUGS, RESEARCH_BUGS } from "../sync/simulator/bugs"
import { EXCEPTIONS, type Exception } from "../sync/simulator/judge"
import {
  type ActionName,
  describeScript,
  drawCalendars,
  drawLines,
  drawOffers,
  drawScript,
  type Script,
  shorten,
} from "../sync/simulator/script"
import { ALL_CASES as CASES } from "../sync/simulator/allCases"
import { runCase } from "../sync/simulator/runCase"
import { drawHeld, drawSeries } from "../sync/simulator/seriesScript"
import { runScript } from "../sync/simulator/world"

// Random scripts of the account sync, or one of them again:
//
//   pnpm simulate                         for two minutes, from a new seed
//   pnpm simulate --seed 1234             this one, shortened, step by step
//   pnpm simulate --from 1 --scripts 500  these ones
//   pnpm simulate --offers                about offers when the account changes
//   pnpm simulate --series                about events that repeat
//   pnpm simulate --held                  about what an app keeps until its update
//   pnpm simulate --calendars             about calendars that are added again
//   pnpm simulate --lines                 about texts that several devices bring back
//   pnpm simulate --case "contract 5"     one written by hand, step by step
//   pnpm simulate --bugs all              the planted bugs, and who finds them
//   pnpm simulate --minutes 60 --failures folder

const { values } = parseArgs({
  options: {
    seed: { type: "string" },
    case: { type: "string" },
    /** "all", or a part of a name. */
    bugs: { type: "string" },
    from: { type: "string" },
    scripts: { type: "string" },
    minutes: { type: "string", default: "2" },
    /** Goes with `--seed` too: the seeds of these scripts are their own. */
    offers: { type: "boolean", default: false },
    series: { type: "boolean", default: false },
    held: { type: "boolean", default: false },
    calendars: { type: "boolean", default: false },
    lines: { type: "boolean", default: false },
    without: { type: "string", default: "" },
    /** Numbers of `KIND_CHOICES`: "0" for scripts with calendars only. */
    kinds: { type: "string" },
    /** A folder: one text for each rule that a script broke, named after it. */
    failures: { type: "string" },
    /** Stops after this number of failures. */
    most: { type: "string", default: "3" },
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
const DRAWN_WITH = `${values.offers ? " --offers" : ""}${values.series ? " --series" : ""}${values.held ? " --held" : ""}${values.calendars ? " --calendars" : ""}${values.lines ? " --lines" : ""}${values.kinds ? ` --kinds ${values.kinds}` : ""}`
/** The first words of a violation name its rule. */
const ruleOf = (error: Error) => error.message.split(":")[0] ?? ""

/** The first script that breaks a rule is enough to look for the reason. */
function keepFailure(folder: string, rule: string, text: string) {
  mkdirSync(folder, { recursive: true })
  const file = `${folder}/${rule.replace(/[^\w ]+/gu, " ").slice(0, 60)}.md`
  if (!existsSync(file))
    writeFileSync(
      file,
      `A random script of the account sync fails.\n\n\`\`\`text\n${text}\n\`\`\`\n`,
    )
}

async function getShortest(seed: number, rule: string) {
  return shorten(drawSeed(seed), async (candidate) => {
    const { failure } = await runScript(candidate)
    return failure !== null && ruleOf(failure) === rule
  })
}

async function replay(seed: number) {
  const drawn = drawSeed(seed)
  const { failure } = await runScript(drawn)
  const script =
    failure && !values.whole ? await getShortest(seed, ruleOf(failure)) : drawn
  const last = await runScript(script, { trace: print })
  print(`\nSeed ${seed}\n${describeScript(script)}`)
  print(last.failure ? `\n${last.failure.stack}` : "\nNothing to say")
  if (last.failure) process.exitCode = 1
}

async function replayCase(name: string) {
  const found = CASES.find((one) => one.name.includes(name))
  if (!found) throw new Error(`No case is named ${name}`)
  print(`${found.name}\n${describeScript(found.script)}\n`)
  const { failure, used } = await runCase(found, { trace: print })
  print(`\n${failure ? failure.stack : "Nothing to say"}`)
  if (used.length > 0) print(`Accepted: ${used.join(", ")}`)
  if (failure) process.exitCode = 1
}

async function plantBugs(part: string) {
  const bugs = [...RESEARCH_BUGS, ...NEW_BUGS]
  for (const bug of bugs) {
    if (part !== "all" && !bug.name.includes(part)) continue
    const found = await findBug(bug, { isAll: true })
    const names = bug.research.length > 0 ? ` (${bug.research.join(", ")})` : ""
    print(`${bug.name}${names}: ${bug.what}`)
    print(`  found by ${found.length}: ${found.slice(0, 3).join(" | ")}`)
    if (found.length === 0) process.exitCode = 1
  }
}

async function runMany() {
  const from = Number(values.from ?? Date.now() % 1_000_000_000)
  const most = Number(values.scripts ?? Number.POSITIVE_INFINITY)
  const start = performance.now()
  const end = start + Number(values.minutes) * 60_000
  const used = new Map<Exception, number>()
  const met = { kept: 0, ended: 0 }
  let failures = 0
  let done = 0
  while (done < most && failures < Number(values.most)) {
    if (values.scripts === undefined && performance.now() > end) break
    const seed = from + done
    const {
      failure,
      used: usedNow,
      offersMet,
    } = await runScript(drawSeed(seed))
    met.kept += offersMet.kept
    met.ended += offersMet.ended
    for (const [name, count] of usedNow)
      used.set(name, (used.get(name) ?? 0) + count)
    done += 1
    if (!failure) continue
    failures += 1
    const shortest = await getShortest(seed, ruleOf(failure))
    const { failure: last } = await runScript(shortest)
    const text = [
      `Seed ${seed}: ${last?.message}`,
      describeScript(shortest),
      `Again: pnpm simulate --seed ${seed}${DRAWN_WITH}`,
    ].join("\n")
    print(`${text}\n`)
    if (values.failures) keepFailure(values.failures, ruleOf(failure), text)
  }
  const seconds = Math.round((performance.now() - start) / 1000)
  print(
    `${done} scripts, seeds ${from} to ${from + done - 1}, in ${seconds} s: ${failures} failed`,
  )
  print(`  offers at a joining: ${met.kept} stayed, ${met.ended} ended`)
  for (const [name, text] of Object.entries(EXCEPTIONS))
    print(`  accepted ${used.get(name as Exception) ?? 0} times. ${text}`)
  if (failures > 0) process.exitCode = 1
}

if (values.case !== undefined) await replayCase(values.case)
else if (values.bugs !== undefined) await plantBugs(values.bugs)
else if (values.seed !== undefined) await replay(Number(values.seed))
else await runMany()
