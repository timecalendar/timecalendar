import { type ChildProcess, execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { setTimeout as wait } from "node:timers/promises"

/**
 * What the machine does while the load is played. Linux says it in `/proc`. On
 * another system each number is "not known", and nothing fails.
 */

const NOT_KNOWN = "not known"
type Known<T> = T | typeof NOT_KNOWN

/** What every processor did since the machine started, in the unit of Linux. */
export interface ProcessorTimes {
  all: number
  idle: number
  /** Idle, with something that waits for the disk. */
  disk: number
}

const readProc = (path: string) => {
  try {
    return readFileSync(`/proc/${path}`, "utf8")
  } catch {
    return null
  }
}

/** From the first line of `/proc/stat`. */
export const parseProcessorTimes = (
  text: string | null,
): ProcessorTimes | null => {
  const times = /^cpu +(.+)$/m
    .exec(text ?? "")?.[1]
    .trim()
    .split(/\s+/)
  // The last two are the time of virtual machines, which is in the first ones too.
  const numbers = (times ?? []).slice(0, 8).map(Number)
  if (numbers.length < 5 || numbers.some(Number.isNaN)) return null
  return {
    all: numbers.reduce((sum, one) => sum + one, 0),
    idle: numbers[3],
    disk: numbers[4],
  }
}

export const readProcessorTimes = () => parseProcessorTimes(readProc("stat"))

export interface MachineUse {
  diskWaitPercent: Known<number>
  idlePercent: Known<number>
}

export const compareTimes = (
  before: ProcessorTimes | null,
  after: ProcessorTimes | null,
): MachineUse => {
  if (!before || !after || after.all <= before.all)
    return { diskWaitPercent: NOT_KNOWN, idlePercent: NOT_KNOWN }
  const percent = (kind: "idle" | "disk") =>
    Number(
      ((100 * (after[kind] - before[kind])) / (after.all - before.all)).toFixed(
        1,
      ),
    )
  return { diskWaitPercent: percent("disk"), idlePercent: percent("idle") }
}

/** In `/proc`, Linux counts a second as 100 on every machine. */
const TICKS_A_SECOND = 100

/** From `/proc/<process>/stat`: how long processors worked for it, since its start. */
export const parseProcessorSeconds = (text: string | null): Known<number> => {
  // The name of the program comes before, in brackets, and may hold anything.
  const fields = text?.slice(text.lastIndexOf(")") + 2).split(" ") ?? []
  const ticks = Number(fields[11]) + Number(fields[12])
  return Number.isNaN(ticks) ? NOT_KNOWN : ticks / TICKS_A_SECOND
}

/** Of these processes together, or not known when one of them does not say it. */
const sumProcessorSeconds = (pids: readonly (number | undefined)[]) =>
  pids
    .map((pid) =>
      parseProcessorSeconds(pid === undefined ? null : readProc(`${pid}/stat`)),
    )
    .reduce<Known<number>>(
      (sum, one) =>
        sum === NOT_KNOWN || one === NOT_KNOWN ? NOT_KNOWN : sum + one,
      0,
    )

/** Runs it, and says what the machine and these processes did meanwhile. */
export const watchMachine = async <T>(
  servers: readonly (number | undefined)[],
  run: () => Promise<T>,
) => {
  const before = {
    times: readProcessorTimes(),
    own: sumProcessorSeconds(servers),
  }
  const result = await run()
  const own = sumProcessorSeconds(servers)
  const machine = {
    ...compareTimes(before.times, readProcessorTimes()),
    serversProcessorSeconds:
      own === NOT_KNOWN || before.own === NOT_KNOWN
        ? NOT_KNOWN
        : Number((own - before.own).toFixed(2)),
  }
  return { result, machine }
}

/** From `lscpu`. A core that counts as two processors does not do the work of two. */
export const parseCores = (text: string | null) => {
  const read = (name: string) => {
    const line = text?.split("\n").find((one) => one.trim().startsWith(name))
    return line?.slice(line.indexOf(":") + 1).trim() || NOT_KNOWN
  }
  const processors = Number(read("CPU(s):"))
  const threads = Number(read("Thread(s) per core:"))
  const isKnown = processors > 0 && threads > 0
  return {
    model: read("Model name:"),
    cores: isKnown ? processors / threads : NOT_KNOWN,
    threadsPerCore: isKnown ? threads : NOT_KNOWN,
  }
}

export const readCores = () => {
  try {
    return parseCores(
      execFileSync("lscpu", {
        encoding: "utf8",
        env: { ...process.env, LC_ALL: "C" },
        stdio: ["ignore", "pipe", "ignore"],
      }),
    )
  } catch {
    return parseCores(null)
  }
}

/** From `/proc/<process>/status`, in MiB: what it holds, or the most that it ever held. */
export const parseMemory = (
  text: string | null,
  what: "VmRSS" | "VmHWM",
): Known<number> => {
  const line = text?.split("\n").find((one) => one.startsWith(`${what}:`))
  const kilobytes = /(\d+) kB$/.exec(line ?? "")?.[1]
  return kilobytes ? Math.round(Number(kilobytes) / 1024) : NOT_KNOWN
}

export const readMemoryMiB = (
  pid: number | undefined,
  what: "VmRSS" | "VmHWM",
) => parseMemory(pid === undefined ? null : readProc(`${pid}/status`), what)

/** What systemd needs before a program, to hold it to this memory without swap. */
export const holdTo = (mebibytes: number) =>
  `systemd-run --user --scope -q -p MemoryMax=${mebibytes}M -p MemorySwapMax=0`.split(
    " ",
  )

/** Asks the system what it applies: systemd accepts a limit that nobody holds. */
const readOwnLimit = ([program, ...args]: string[]) => {
  const say = "cat /sys/fs/cgroup$(cut -d: -f3- /proc/self/cgroup)/memory.max"
  return execFileSync(program, [...args, "sh", "-c", say], { encoding: "utf8" })
}

export const assertCanHoldTo = (mebibytes: number, read = readOwnLimit) => {
  let answer: string
  try {
    answer = read(holdTo(mebibytes)).trim()
  } catch (error) {
    answer = (error as Error).message
  }
  if (Number(answer) !== mebibytes * 1024 ** 2)
    throw new Error(
      `This computer cannot hold a server to ${mebibytes} MiB. It needs Linux with systemd and cgroup v2, and a user session (loginctl enable-linger). It said: ${answer}`,
    )
}

/**
 * How it ended, or null. "SIGKILL" is the system, when it held too much: its group and
 * the `oom_kill` of it are gone with it. "SIGABRT" is Node, when its heap was full.
 */
export const howItEnded = ({
  exitCode,
  signalCode,
}: Pick<ChildProcess, "exitCode" | "signalCode">) =>
  signalCode ?? (exitCode === null ? null : `exit ${exitCode}`)

/** Less than this share of the time waiting for the disk. */
const CALM_PERCENT = 1
const CALM_SECONDS = 5
const LONGEST_WAIT_SECONDS = 180

/**
 * Waits until the disk was calm for some seconds in a row, and answers how many
 * seconds that took. Throws when it never is: the numbers would be about the disk.
 */
export const waitForCalmDisk = async (
  read: () => ProcessorTimes | null = readProcessorTimes,
  waitASecond: () => Promise<unknown> = () => wait(1_000),
): Promise<Known<number>> => {
  let before = read()
  let calm = 0
  let last: MachineUse["diskWaitPercent"] = NOT_KNOWN
  for (let second = 1; second <= LONGEST_WAIT_SECONDS; second++) {
    await waitASecond()
    const after = read()
    last = compareTimes(before, after).diskWaitPercent
    if (last === NOT_KNOWN) return NOT_KNOWN
    calm = last < CALM_PERCENT ? calm + 1 : 0
    if (calm === CALM_SECONDS) return second
    before = after
  }
  throw new Error(
    `The disk is not calm after ${LONGEST_WAIT_SECONDS} seconds: the machine still waits for it ${last}% of the time. Something else writes on this computer. Try again when it is calm.`,
  )
}
