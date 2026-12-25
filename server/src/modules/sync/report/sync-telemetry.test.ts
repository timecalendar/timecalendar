import { fork } from "node:child_process"
import { join } from "node:path"
import { calendarFactory } from "modules/calendar/factories/calendar.factory"
import type {
  FixtureRequest,
  Left,
} from "modules/sync/report/sync-telemetry.fixture"
import { SyncModule } from "modules/sync/sync.module"
import { setAccountSwitches } from "test-utils/account/account-switches"
import createTestModule from "test-utils/create-test-module"
import {
  calendarChange,
  createAccount,
  eventChange,
  requestOf,
  type TestAccount,
} from "test-utils/sync/sync-state"
import { DataSource } from "typeorm"

// The fixture compiles a part of the server in a process of its own.
jest.setTimeout(90_000)

/** No other text of the server looks like it. */
const MARK = "Zanzibar"
const BROKEN = `${MARK} breaks Postgres`
/** Of a calendar whose address may be personal. */
const TOKEN = `${MARK}-token`
const OTHER = `${MARK}-other`
const ADDRESS = `${MARK}-address`

const runFixture = (database: string, requests: FixtureRequest[]) =>
  new Promise<Left & { output: string }>((resolve, reject) => {
    const child = fork(join(__dirname, "sync-telemetry.fixture.ts"), [], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        SYNC_FIXTURE_DATABASE: database,
        SYNC_FIXTURE_REQUESTS: JSON.stringify(requests),
        TS_NODE_TRANSPILE_ONLY: "true",
        OTEL_ENABLED: "false",
      },
      execArgv: [
        "--require",
        "ts-node/register",
        "--require",
        "tsconfig-paths/register",
      ],
      silent: true,
    })
    let output = ""
    let left: Left | undefined
    for (const stream of [child.stdout, child.stderr])
      stream?.on("data", (chunk: Buffer) => {
        output += chunk.toString()
      })
    child.once("message", (message: Left) => {
      left = message
    })
    child.once("error", reject)
    child.once("exit", (code) => {
      if (!left || left.error)
        return reject(new Error(`${left?.error ?? code}\n${output}`))
      resolve({ ...left, output })
    })
  })

/** Every place of a request where a student or a school may have written. */
const requestsWithMark = (account: TestAccount): FixtureRequest[] => {
  const event = eventChange("one", "event", {
    title: MARK,
    description: `${MARK} description`,
    location: `${MARK} ${"x".repeat(500)}`,
    [`new_${MARK}`]: MARK,
  })
  const subject = {
    ...event,
    id: "subject",
    kind: "subject",
    // The id of a subject is the title that the school gave.
    record: `${MARK} subject`,
    set: { rawTitle: MARK, note: MARK, color: MARK },
  }
  const good = requestOf(account, [event, subject])
  const send = (body: unknown) => ({
    subject: account.subject,
    body: typeof body === "string" ? body : JSON.stringify(body),
  })
  return [
    send(good),
    // The same again, from memory.
    send(good),
    send(requestOf(account, [{ ...event, id: "kind", kind: MARK }])),
    send(requestOf(account, [{ ...event, id: "form", record: { MARK } }])),
    send(requestOf(account, [eventChange("broken", "e", { title: BROKEN })])),
    // Cut just after the mark, then with something wrong before it.
    send(`{"account": "${account.id}", "changes": "${MARK}`),
    send(`{"account": ${MARK}}`),
    send({ ...good, sentAt: MARK }),
    { ...send(good), subject: "somebody-else" },
    send(
      requestOf(account, [
        calendarChange("add", `${MARK} calendar`, TOKEN, { name: MARK }),
        calendarChange("again", "again", TOKEN),
        calendarChange("wrong", "wrong", `${MARK} wrong token`),
      ]),
    ),
    send(requestOf(account, [calendarChange("broken-link", BROKEN, OTHER)])),
    ...[[TOKEN, `${MARK} wrong token`], [{ MARK }]].map((tokens) => ({
      ...send({ account: account.id, tokens }),
      path: "/v1/account/calendar-matches",
    })),
  ]
}

describe("a text of a student, the address and the token of a calendar", () => {
  it("stay out of the logs, the traces, the metrics, the queues and the errors", async () => {
    const module = await createTestModule({ imports: [SyncModule] })
    const dataSource = module.get(DataSource)
    const account = await createAccount(dataSource)
    await setAccountSwitches()
    for (const token of [TOKEN, OTHER])
      await calendarFactory().create({
        token,
        url: `https://ade.example.test/${ADDRESS}?token=${token}`,
      })
    // Postgres then repeats the whole row in its error.
    await dataSource.query(
      `ALTER TABLE "sync_record" ADD CONSTRAINT "CHK_fixture"
       CHECK ("fields" ->> 'title' IS DISTINCT FROM '${BROKEN}')`,
    )
    await dataSource.query(
      `ALTER TABLE "account_calendar" ADD CONSTRAINT "CHK_fixture"
       CHECK ("subscriptionId" <> '${BROKEN}')`,
    )
    const [{ database }] = await dataSource.query(
      `SELECT current_database() AS "database"`,
    )
    const url = new URL(process.env.DATABASE_URL!)
    url.pathname = `/${database}`

    let left: Awaited<ReturnType<typeof runFixture>>
    try {
      left = await runFixture(url.href, requestsWithMark(account))
    } finally {
      for (const table of ["sync_record", "account_calendar"])
        await dataSource.query(
          `ALTER TABLE "${table}" DROP CONSTRAINT "CHK_fixture"`,
        )
    }

    expect(left.statuses).toEqual([
      200, 200, 200, 200, 500, 400, 400, 400, 409, 200, 500, 200, 400,
    ])
    // The test sees what it looks for: the student gets the text back.
    expect(left.answers[0]).toContain(MARK)
    const results = JSON.parse(left.answers[9]).results as { status: string }[]
    expect(results.map(({ status }) => status)).toEqual([
      "ok",
      "merged",
      "refused",
    ])
    expect(JSON.parse(left.answers[11])).toEqual({
      matches: [{ token: TOKEN, subscription: `${MARK} calendar` }],
    })
    // Not even the student receives the address.
    expect(left.answers.join()).not.toContain(ADDRESS)

    const { traces, metrics, logs, redis, output } = left
    // Each place holds what the server says of these requests.
    expect(output).toContain("Postgres refused a query (23514)")
    expect(output).toContain("ok (200)")
    expect(traces).toContain("/v1/sync")
    expect(traces).toContain("sync_record")
    expect(traces).toContain("/v1/account/calendar-matches")
    expect(traces).toContain("account_calendar")
    expect(metrics).toContain("sync")
    // The alert on slow syncs starts at 2 seconds: it needs an edge there.
    const [, edges] =
      /name: 'sync_duration_seconds'[\s\S]*?boundaries: \[([\d.,\s]+)\]/.exec(
        metrics,
      ) ?? []
    expect(edges?.split(",").map(Number)).toEqual([
      0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10,
    ])
    expect(redis).toContain("rl:sync:")

    for (const [place, text] of Object.entries({
      traces,
      metrics,
      logs,
      redis,
      output,
    })) {
      expect([place, text.includes(MARK)]).toEqual([place, false])
      // Nor who the student is.
      expect([place, text.includes(account.id)]).toEqual([place, false])
    }
    for (const answer of [left.answers[4], left.answers[10]])
      expect(answer).toBe(
        '{"statusCode":500,"message":"Internal server error"}',
      )
  })
})
