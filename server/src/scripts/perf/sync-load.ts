/**
 * The account sync under load, with imports and timetable refreshes meanwhile:
 *
 * 1. Devices that open the app 60 times a second for ten minutes.
 * 2. A thousand that come back over 5 seconds: the shortest spread of the waits
 *    of the engine after a failure. Five times, judged together.
 * 3. A thousand in the same instant, each on a connection of its own.
 *
 * The servers are the ones that are deployed (`dist/main`), in processes of their
 * own, with signed tokens. They use a database that this script makes and removes.
 *
 *   pnpm perf:sync-load
 *   pnpm perf:sync-load --seconds 300 --accounts 2000 --output report.json
 *
 * It fails when one of the `limits` of the report is not met: `sync-load-limits.ts`.
 * Some say that enough was measured: 60 imports on each side, so at least 300
 * seconds, and a connection open for each device that returns.
 *
 * `--memory 768` holds each server to this many MiB, as in production, without swap.
 * It needs Linux with systemd. A server that stops is a limit that is not met.
 *
 * `--return-without-imports` tells what the imports cost the devices that come back.
 * Its limits about these imports are not met, because nobody measured them.
 */

import { type ChildProcess, execFileSync, spawn } from "node:child_process"
import { generateKeyPairSync, randomUUID, sign } from "node:crypto"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { Agent, createServer, request } from "node:http"
import type { AddressInfo } from "node:net"
import { cpus, loadavg, tmpdir } from "node:os"
import { join, relative } from "node:path"
import { performance } from "node:perf_hooks"
import { setTimeout as wait } from "node:timers/promises"
import { parseArgs } from "node:util"
import { Client } from "pg"
import { assertLocalPerfDatabaseUrl } from "./db-fixture-seeder"
import { startIcalFixtureServer } from "./ical-fixture-server"
import {
  assertCanHoldTo,
  holdTo,
  howItEnded,
  readCores,
  readMemoryMiB,
  waitForCalmDisk,
  watchMachine,
} from "./machine-watch"
import {
  describeDurations,
  type Durations,
  joinReturns,
  judgeLoad,
  LEAST_IMPORTS,
  RETURNS,
  summarize,
} from "./sync-load-limits"
import { RECORDS, seedSyncLoad } from "./sync-load-seeder"

const IMPORT_EVERY_MS = 5_000
const REFRESHES_A_SECOND = 10
/** While the devices return. */
const REFRESHES_IN_RETURN = 100
/** As a proxy in front of the server: the requests share its connections. */
const CONNECTIONS = 100
const SERVER_ROOT = join(__dirname, "../../..")

const { values } = parseArgs({
  options: {
    seconds: { type: "string", default: "600" },
    rate: { type: "string", default: "60" },
    /** 60 a second is three times the peak expected of 18,000 accounts. */
    accounts: { type: "string", default: "18000" },
    returning: { type: "string", default: "1000" },
    /** Seconds in which they return, before they all do in the same instant. */
    over: { type: "string", default: "5" },
    servers: { type: "string", default: "3" },
    /** In MiB, for each server. Without it, a server takes what it wants. */
    memory: { type: "string" },
    "return-without-imports": { type: "boolean", default: false },
    output: { type: "string" },
  },
})
const SECONDS = Number(values.seconds)
const RATE = Number(values.rate)
const ACCOUNTS = Number(values.accounts)
const RETURNING = Number(values.returning)
const OVER = Number(values.over)
const SERVERS = Number(values.servers)
const MEMORY = values.memory === undefined ? null : Number(values.memory)
const IMPORTS_IN_RETURN = values["return-without-imports"] ? 0 : 20

interface Device {
  account: string
  subject: string
  epoch: string
  /** What it has read. */
  position: number
}
interface Answer {
  status: number
  text: string
  ms: number
}

const log = (text: string) => process.stderr.write(`[sync-load] ${text}\n`)

/** A login server that only publishes its key. */
const startLogin = async () => {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
  })
  const key = { ...publicKey.export({ format: "jwk" }), kid: "load" }
  const server = createServer((_request, response) => {
    response.setHeader("content-type", "application/json")
    response.end(JSON.stringify({ keys: [{ ...key, alg: "RS256" }] }))
  })
  await new Promise<void>((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve()),
  )
  const issuer = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  const encode = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString("base64url")
  const makeToken = (subject: string) => {
    const now = Math.floor(Date.now() / 1000)
    const content = `${encode({ alg: "RS256", kid: "load" })}.${encode({
      iss: issuer,
      sub: subject,
      aud: "app",
      azp: "app",
      typ: "Bearer",
      iat: now,
      exp: now + 7_200,
    })}`
    return `${content}.${sign("RSA-SHA256", Buffer.from(content), privateKey).toString("base64url")}`
  }
  return { issuer, makeToken, close: () => server.close() }
}

/** Node chooses its heap from the memory that it sees: the server says it at its start. */
const SAY_HEAP_LIMIT = `data:text/javascript,import{getHeapStatistics}from"node:v8";import{writeSync}from"node:fs";writeSync(3,String(getHeapStatistics().heap_size_limit))`
const heapLimitsMiB: number[] = []

const startServer = async (
  port: number,
  env: Record<string, string>,
): Promise<ChildProcess> => {
  const [program, ...args] = [
    // It becomes the server, so the number of the process stays the same.
    ...(MEMORY === null ? [] : holdTo(MEMORY)),
    process.execPath,
    "--import",
    SAY_HEAP_LIMIT,
    "dist/main",
  ]
  const child = spawn(program, args, {
    cwd: SERVER_ROOT,
    // `test` is the environment that may import a calendar from this machine.
    env: {
      ...process.env,
      // In a checkout, pnpm keeps Nest away from the packages of the server.
      NODE_PATH: join(SERVER_ROOT, "node_modules"),
      NODE_ENV: "test",
      ...env,
      PORT: String(port),
    },
    stdio: ["ignore", "ignore", "inherit", "pipe"],
  })
  child.stdio[3]?.once("data", (bytes: Buffer) =>
    heapLimitsMiB.push(Math.round(Number(bytes) / 1024 ** 2)),
  )
  for (let second = 0; second < 60; second++) {
    if (howItEnded(child)) break
    const isReady = await fetch(`http://127.0.0.1:${port}/health`).then(
      ({ ok }) => ok,
      () => false,
    )
    if (isReady) return child
    await wait(1_000)
  }
  child.kill()
  throw new Error("The server did not start")
}

const shared = new Agent({ keepAlive: true, maxSockets: CONNECTIONS })
let agent = shared
let sent = 0
let ports: number[] = []

/** The time includes the wait for a connection. */
const post = (path: string, body: object, token?: string) =>
  new Promise<Answer>((resolve, reject) => {
    const start = performance.now()
    const content = JSON.stringify(body)
    const call = request(
      {
        agent,
        host: "127.0.0.1",
        port: ports[sent++ % ports.length],
        path,
        method: "POST",
        headers: {
          "content-type": "application/json",
          "content-length": Buffer.byteLength(content),
          // As the phone does. Its answer is counted, never read.
          ...(!token && { "accept-encoding": "gzip" }),
          ...(token && { authorization: `Bearer ${token}` }),
        },
      },
      (response) => {
        const chunks: Buffer[] = []
        response.on("data", (chunk: Buffer) => chunks.push(chunk))
        response.on("error", reject)
        response.on("end", () =>
          resolve({
            status: response.statusCode ?? 0,
            text: Buffer.concat(chunks).toString(),
            ms: performance.now() - start,
          }),
        )
      },
    )
    call.on("error", reject)
    call.end(content)
  })

const measure = (): Durations => ({ syncs: [], imports: [], refreshes: [] })

const pick = (count: number) => Math.floor(Math.random() * count)

/** What a student does: finish a task, rename an event, add a task. */
const makeChange = (seen: number) => {
  const edit = { id: randomUUID(), at: new Date().toISOString(), seen }
  const event = `event-${pick(RECORDS.personalEvent)}`
  switch (pick(3)) {
    case 0:
      return {
        ...edit,
        kind: "task",
        record: `task-${pick(RECORDS.task)}`,
        set: { done: pick(2) === 1 },
      }
    case 1:
      return {
        ...edit,
        kind: "personalEvent",
        record: event,
        set: { title: `Renamed ${pick(1_000)}` },
      }
    default:
      return {
        ...edit,
        kind: "task",
        record: randomUUID(),
        set: {
          owner: { personalEvent: event },
          text: "Read the next chapter and bring the summary",
          done: false,
          position: "V",
        },
      }
  }
}

const main = async () => {
  const base = process.env.DATABASE_URL ?? "postgres://postgres@localhost:37291"
  assertLocalPerfDatabaseUrl(base)
  if (MEMORY !== null) assertCanHoldTo(MEMORY)
  const name = `timecalendar_sync_load_${process.pid}`
  const databaseUrl = new URL(base)
  const admin = new Client({ connectionString: base })
  await admin.connect()
  await admin.query(`CREATE DATABASE "${name}"`)
  databaseUrl.pathname = name

  const folder = mkdtempSync(join(tmpdir(), "sync-load-"))
  const login = await startLogin()
  const icals = await startIcalFixtureServer(5)
  const servers: ChildProcess[] = []
  let databaseConnections = 0
  const countingDatabase = setInterval(() => {
    void admin
      .query<{ count: number }>(
        `SELECT count(*)::int AS "count" FROM pg_stat_activity WHERE "datname" = $1`,
        [name],
      )
      .then(({ rows: [row] }) => {
        databaseConnections = Math.max(databaseConnections, row?.count ?? 0)
      })
      .catch(() => undefined)
  }, 500)
  const errors = new Map<string, number>()
  const fail = (reason: string) =>
    errors.set(reason, (errors.get(reason) ?? 0) + 1)

  try {
    const keyPath = join(folder, "serviceAccountKey.json")
    execFileSync(
      join(SERVER_ROOT, "../ci/generate-dummy-firebase-key.sh"),
      [keyPath],
      { stdio: "ignore" },
    )
    const drawn = new Set<number>()
    // Below the ports that the system gives to connections.
    while (drawn.size < SERVERS) drawn.add(20_000 + pick(12_000))
    ports = [...drawn]
    for (const port of ports) {
      servers.push(
        await startServer(port, {
          DATABASE_URL: databaseUrl.href,
          REDIS_QUEUE: name,
          RUN_MIGRATIONS: "true",
          // The server reads it from its own folder.
          SERVICE_ACCOUNT_KEY_PATH: relative(SERVER_ROOT, keyPath),
          OIDC_ISSUER: login.issuer,
          OIDC_AUDIENCE: "app",
          OIDC_CLIENTS: "app",
          ACCOUNT_SWITCHES_DEFAULT: "true",
        }),
      )
    }

    log(`writing ${ACCOUNTS} accounts...`)
    const version = await seedSyncLoad(databaseUrl.href, login.issuer, ACCOUNTS)
    log("waiting for a calm disk...")
    const calmDiskAfterSeconds = await waitForCalmDisk()
    const db = new Client({ connectionString: databaseUrl.href })
    await db.connect()
    const { rows } = await db.query<Omit<Device, "position">>(
      `SELECT "id" AS "account", "subject", "epoch" FROM "account"`,
    )
    await db.end()
    /** Two devices for each account, up to 20 items behind. */
    const devices = rows.flatMap((row) =>
      [0, 1].map(() => ({ ...row, position: version - pick(20) })),
    )
    const tokens = new Map<string, string>()
    const tokenOf = (subject: string) => {
      const token = tokens.get(subject) ?? login.makeToken(subject)
      tokens.set(subject, token)
      return token
    }

    const sync = async (device: Device, count: number, into: number[]) => {
      const { account, epoch, position, subject } = device
      const changes = Array.from({ length: count }, () => makeChange(position))
      const request = {
        account,
        epoch: position === 0 ? null : epoch,
        position,
        sentAt: new Date().toISOString(),
        format: 1,
        changes,
      }
      const answer = await post("/v1/sync", request, tokenOf(subject))
      into.push(answer.ms)
      if (answer.status !== 200)
        return fail(`sync ${answer.status} ${answer.text.slice(0, 200)}`)
      const page = JSON.parse(answer.text) as {
        position: number
        results: { status: string }[]
      }
      device.position = page.position
      if (page.results.length !== count) fail("a change has no result")
      for (const { status } of page.results)
        if (status !== "ok" && status !== "older") fail(`a change is ${status}`)
    }

    /** The tokens of the imported ones. */
    const calendars: string[] = []
    const importCalendar = async (n: number, into: number[]) => {
      const answer = await post("/calendars", {
        url: icals.feedUrl(n % 5, "v1"),
        name: "Load",
        schoolName: "Load",
        customData: null,
      })
      into.push(answer.ms)
      if (answer.status !== 201)
        return fail(`import ${answer.status} ${answer.text.slice(0, 200)}`)
      calendars.push((JSON.parse(answer.text) as { token: string }).token)
    }

    /** The timetable of a student without an account. */
    const refresh = async (into: number[]) => {
      const answer = await post("/v1/calendars/sync", {
        tokens: [calendars[pick(calendars.length)]],
      })
      into.push(answer.ms)
      if (answer.status !== 200) fail(`refresh ${answer.status}`)
    }

    const watch = (promise: Promise<unknown>) =>
      promise.catch((error: Error) => fail(error.message))
    const startLoad = loadavg()[0]

    log("importing calendars alone...")
    const alone = { imports: [] as number[], refreshes: [] as number[] }
    const pids = servers.map(({ pid }) => pid)
    const { machine: aloneMachine } = await watchMachine(pids, async () => {
      for (let n = -5; n < LEAST_IMPORTS; n++)
        await watch(importCalendar(n + 5, n < 0 ? [] : alone.imports))
      for (let n = 0; n < REFRESHES_IN_RETURN; n++)
        await watch(refresh(alone.refreshes))
    })

    // Signed before, or signing would be what is measured.
    const opening = Array.from(
      { length: SECONDS * RATE },
      () => devices[pick(devices.length)],
    )
    const comeBack = (from: number) =>
      Array.from({ length: RETURNING }, (_, n) => ({
        ...rows[(from + n) % rows.length],
        position: version - 50,
      }))
    const spreads = Array.from({ length: RETURNS }, (_, n) =>
      comeBack(n * RETURNING),
    )
    const together = comeBack(RETURNS * RETURNING)
    for (const { subject } of [...opening, ...spreads.flat(), ...together])
      tokenOf(subject)

    /** Runs this many times in these seconds, evenly. */
    const repeat = async (
      count: number,
      seconds: number,
      run: (n: number) => Promise<unknown>,
    ) => {
      const start = performance.now()
      const running: Promise<unknown>[] = []
      for (let n = 0; n < count; n++) {
        const early = start + (n * seconds * 1000) / count - performance.now()
        if (early > 0) await wait(early)
        running.push(watch(run(n)))
      }
      await Promise.all(running)
      return (performance.now() - start) / 1000
    }

    log(`${RATE} a second for ${SECONDS} seconds...`)
    const steady = measure()
    const {
      result: [seconds],
      machine: steadyMachine,
    } = await watchMachine(pids, () =>
      Promise.all([
        repeat(opening.length, SECONDS, async (n) => {
          const device = opening[n]
          // One in fifty is a new phone. A third of the others send edits.
          if (pick(50) === 0) device.position = 0
          const count = pick(3) === 0 && device.position > 0 ? 1 + pick(3) : 0
          await sync(device, count, steady.syncs)
        }),
        repeat((SECONDS * 1000) / IMPORT_EVERY_MS, SECONDS, (n) =>
          importCalendar(n, steady.imports),
        ),
        repeat(SECONDS * REFRESHES_A_SECOND, SECONDS, () =>
          refresh(steady.refreshes),
        ),
      ]),
    )

    const comeInto = async (
      into: Durations,
      returning: Device[],
      over: number,
    ) => {
      const start = performance.now()
      const { machine } = await watchMachine(pids, () =>
        Promise.all([
          repeat(returning.length, over, (n) =>
            sync(returning[n], 3, into.syncs),
          ),
          repeat(IMPORTS_IN_RETURN, over, (n) =>
            importCalendar(n, into.imports),
          ),
          repeat(REFRESHES_IN_RETURN, over, () => refresh(into.refreshes)),
        ]),
      )
      return { tookMs: Math.round(performance.now() - start), ...machine }
    }

    const memoryBeforeReturnsMiB = pids.map((pid) =>
      readMemoryMiB(pid, "VmRSS"),
    )
    const returns: Durations[] = []
    const eachReturn: object[] = []
    for (const [n, spread] of spreads.entries()) {
      // They find a server that rests.
      await wait(2_000)
      log(
        `${RETURNING} devices return over ${OVER} seconds (${n + 1} of ${RETURNS})...`,
      )
      const into = measure()
      const took = await comeInto(into, spread, OVER)
      returns.push(into)
      eachReturn.push({ ...took, ...describeDurations(into) })
    }
    await wait(2_000)

    log(`${RETURNING} devices return in the same instant...`)
    const own = new Agent({ keepAlive: true, maxSockets: Infinity })
    agent = own
    const atOnce = measure()
    let connections = 0
    const counting = setInterval(() => {
      const open = Object.values(own.sockets).reduce(
        (sum, list) => sum + (list?.length ?? 0),
        0,
      )
      connections = Math.max(connections, open)
    }, 20)
    const atOnceTook = await comeInto(atOnce, together, 0)
    clearInterval(counting)
    clearInterval(countingDatabase)
    own.destroy()

    const ended = servers.map(howItEnded)
    const wrong = [...errors.values()].reduce((sum, one) => sum + one, 0)
    const report = {
      machine: `${cpus().length} CPUs, load ${startLoad.toFixed(1)} before, ${loadavg()[0].toFixed(1)} after`,
      processor: readCores(),
      accounts: ACCOUNTS,
      servers: SERVERS,
      databaseConnections: `${databaseConnections} at most, all servers together`,
      calmDiskAfterSeconds,
      serversEnded: ended,
      memoryLimitMiB: MEMORY ?? "none",
      heapLimitsMiB,
      memoryBeforeReturnsMiB,
      peakMemoryMiB: pids.map((pid) => readMemoryMiB(pid, "VmHWM")),
      alone: {
        ...aloneMachine,
        imports: summarize(alone.imports),
        refreshes: summarize(alone.refreshes),
      },
      steady: {
        seconds: Math.round(seconds),
        syncsASecond: Number((steady.syncs.length / seconds).toFixed(1)),
        ...steadyMachine,
        ...describeDurations(steady),
      },
      returnsOverSeconds: {
        over: OVER,
        times: returns.length,
        ...describeDurations(joinReturns(returns)),
        each: eachReturn,
      },
      returnInOneInstant: {
        connections,
        ...atOnceTook,
        ...describeDurations(atOnce),
      },
      errors: Object.fromEntries(errors),
    }
    const limits = judgeLoad({
      importsAlone: alone.imports,
      steady,
      returns,
      atOnce,
      connections,
      returning: RETURNING,
      errors: wrong,
      stopped: ended.filter(Boolean).length,
    })
    const result = JSON.stringify({ ...report, limits }, null, 2)
    process.stdout.write(`${result}\n`)
    if (values.output) writeFileSync(values.output, `${result}\n`)
    if (limits.some(({ isMet }) => !isMet)) process.exitCode = 1
  } finally {
    for (const server of servers) server.kill()
    shared.destroy()
    clearInterval(countingDatabase)
    login.close()
    await icals.close()
    await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`)
    await admin.end()
    rmSync(folder, { recursive: true })
  }
}

if (require.main === module)
  void main().catch((error: Error) => {
    log(error.stack ?? String(error))
    process.exitCode = 1
  })
