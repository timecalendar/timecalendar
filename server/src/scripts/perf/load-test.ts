/**
 * Full-stack HTTP load-test & critical pipeline benchmark suite for TimeCalendar.
 *
 * Boots the real NestJS HTTP server against local Postgres + Redis + in-memory
 * monster iCal fixture server, exercises every mobile/web endpoint and every
 * critical data pipeline under massive brutal datasets, and emits exact latency
 * distributions (p50, p95, p99, mean, max), throughput, event-loop delay, and
 * optional before/after comparison against a saved baseline JSON report.
 *
 * Usage:
 *   npm run perf:load-test
 *   npm run perf:load-test -- --output /tmp/baseline.json
 *   npm run perf:load-test -- --compare /tmp/baseline.json --output /tmp/after.json
 */

import { readFileSync, writeFileSync } from "node:fs"
import { monitorEventLoopDelay, performance } from "node:perf_hooks"
import { Client } from "pg"
import { NestFactory } from "@nestjs/core"
import { NestExpressApplication } from "@nestjs/platform-express"
import { AppModule } from "app.module"
import configureMainApp from "config/configure-main-app"
import { parseIcal } from "modules/fetch/parsers/parse-ical"
import { findEventChanges } from "modules/calendar-log/models/change-detection/find-event-changes"
import { CalendarEventHelper } from "modules/calendar/helpers/calendar-event.helper"
import { CalendarHelper } from "modules/calendar/helpers/calendar.helper"
import { Calendar } from "modules/calendar/models/calendar.entity"
import { SubjectService } from "modules/subject/services/subject.service"
import { CalendarSubjectRepository } from "modules/subject/repositories/calendar-subject.repository"
import { projectCalendarLogV1 } from "modules/calendar-log/models/calendar-log-v1-projection"
import { CalendarLogMapper } from "modules/calendar-log/mappers/calendar-log.mapper"
import { CalendarLog } from "modules/calendar-log/models/calendar-log.entity"
import {
  filterByDaysAhead,
  mergeCalendarChanges,
  SerializedCalendarChange,
} from "modules/notification-pipeline/models/merge-calendar-changes"
import { slugify } from "modules/shared/utils/slugify"
import { buildMonsterIcalFixture } from "./ical-fixture-generator"
import { startIcalFixtureServer } from "./ical-fixture-server"
import {
  assertLocalPerfDatabaseUrl,
  PerfFixtureManifest,
  seedPerfFixtures,
} from "./db-fixture-seeder"

export type LatencyStats = {
  samples: number
  concurrency: number
  errors: number
  p50Ms: number
  p95Ms: number
  p99Ms: number
  meanMs: number
  maxMs: number
  rps: number
  maxEventLoopDelayMs: number
  payloadBytes?: number
}

export type PerfReport = {
  timestamp: string
  nodeVersion: string
  eventsPerMonsterCalendar: number
  pipelines: Record<string, LatencyStats>
  endpoints: Record<string, LatencyStats>
}

const round = (v: number, digits = 2) => Number(v.toFixed(digits))

const percentile = (sorted: number[], fraction: number) => {
  if (sorted.length === 0) return 0
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil(sorted.length * fraction) - 1),
  )
  return sorted[idx]
}

const summarize = (
  durations: number[],
  wallMs: number,
  concurrency: number,
  errors: number,
  maxLoopDelayMs: number,
  payloadBytes?: number,
): LatencyStats => {
  const sorted = [...durations].sort((a, b) => a - b)
  const sum = sorted.reduce((acc, v) => acc + v, 0)
  return {
    samples: durations.length,
    concurrency,
    errors,
    p50Ms: round(percentile(sorted, 0.5)),
    p95Ms: round(percentile(sorted, 0.95)),
    p99Ms: round(percentile(sorted, 0.99)),
    meanMs: round(durations.length > 0 ? sum / durations.length : 0),
    maxMs: round(sorted.length > 0 ? sorted[sorted.length - 1] : 0),
    rps: round(wallMs > 0 ? (durations.length / wallMs) * 1000 : 0, 1),
    maxEventLoopDelayMs: round(maxLoopDelayMs),
    ...(payloadBytes !== undefined ? { payloadBytes } : {}),
  }
}

const measureSyncOrAsyncPipeline = async (
  name: string,
  warmups: number,
  samples: number,
  fn: () => void | Promise<void>,
): Promise<LatencyStats> => {
  for (let i = 0; i < warmups; i++) {
    await fn()
  }
  const loopDelay = monitorEventLoopDelay({ resolution: 1 })
  loopDelay.enable()
  const durations: number[] = []
  const wallStart = performance.now()
  for (let i = 0; i < samples; i++) {
    const t0 = performance.now()
    await fn()
    durations.push(performance.now() - t0)
  }
  const wallMs = performance.now() - wallStart
  loopDelay.disable()
  const stats = summarize(durations, wallMs, 1, 0, loopDelay.max / 1_000_000)
  process.stderr.write(
    `[pipeline] ${name}: p50=${stats.p50Ms}ms p95=${stats.p95Ms}ms mean=${stats.meanMs}ms\n`,
  )
  return stats
}

type HttpReqSpec = {
  method: "GET" | "POST" | "PUT" | "PATCH"
  path: string
  body?: unknown
  headers?: Record<string, string>
  expectedStatuses?: number[]
}

const measureHttpEndpoint = async (
  baseUrl: string,
  name: string,
  opts: {
    warmups: number
    requests: number
    concurrency: number
    beforeRequest?: (idx: number) => Promise<void> | void
    buildRequest: (idx: number) => HttpReqSpec
  },
): Promise<LatencyStats> => {
  const sendOne = async (idx: number) => {
    if (opts.beforeRequest) await opts.beforeRequest(idx)
    const spec = opts.buildRequest(idx)
    const headers: Record<string, string> = {
      ...(spec.body !== undefined
        ? { "content-type": "application/json" }
        : {}),
      ...spec.headers,
    }
    const t0 = performance.now()
    const res = await fetch(`${baseUrl}${spec.path}`, {
      method: spec.method,
      headers,
      body: spec.body !== undefined ? JSON.stringify(spec.body) : undefined,
    })
    const buf = await res.arrayBuffer()
    const elapsed = performance.now() - t0
    const allowed = spec.expectedStatuses ?? [200, 201, 204]
    if (!allowed.includes(res.status)) {
      const text = Buffer.from(buf).toString("utf8").slice(0, 250)
      throw new Error(
        `HTTP ${res.status} on ${spec.method} ${spec.path}: ${text}`,
      )
    }
    return { elapsed, bytes: buf.byteLength }
  }

  for (let i = 0; i < opts.warmups; i++) {
    await sendOne(-1 - i)
  }

  const loopDelay = monitorEventLoopDelay({ resolution: 1 })
  loopDelay.enable()
  const durations: number[] = []
  let errors = 0
  let lastBytes = 0
  let nextIdx = 0

  const wallStart = performance.now()
  const worker = async () => {
    while (true) {
      const idx = nextIdx++
      if (idx >= opts.requests) return
      try {
        const result = await sendOne(idx)
        durations.push(result.elapsed)
        lastBytes = result.bytes
      } catch (err) {
        errors++
        process.stderr.write(
          `[endpoint-error] ${name} #${idx}: ${
            err instanceof Error ? err.message : String(err)
          }\n`,
        )
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(opts.concurrency, opts.requests) }, worker),
  )
  const wallMs = performance.now() - wallStart
  loopDelay.disable()

  const stats = summarize(
    durations,
    wallMs,
    opts.concurrency,
    errors,
    loopDelay.max / 1_000_000,
    lastBytes,
  )
  process.stderr.write(
    `[endpoint] ${name}: p50=${stats.p50Ms}ms p95=${stats.p95Ms}ms p99=${stats.p99Ms}ms rps=${stats.rps} errors=${stats.errors}\n`,
  )
  return stats
}

const runPipelineBenchmarks = async (): Promise<
  Record<string, LatencyStats>
> => {
  const results: Record<string, LatencyStats> = {}
  const referenceDate = new Date("2027-01-01T00:00:00.000Z")

  const monsterV1 = buildMonsterIcalFixture({ calendarIndex: 0, variant: "v1" })
  const monsterV2 = buildMonsterIcalFixture({ calendarIndex: 0, variant: "v2" })
  const monsterUnstable = buildMonsterIcalFixture({
    calendarIndex: 0,
    variant: "unstable-uids",
  })

  const eventHelper = new CalendarEventHelper()
  const calHelper = new CalendarHelper(eventHelper)

  results["parseIcal.monster_4000_vevents"] = await measureSyncOrAsyncPipeline(
    "parseIcal.monster_4000_vevents",
    1,
    5,
    () => {
      parseIcal(monsterV1)
    },
  )

  const eventsV1 = parseIcal(monsterV1).map((e) =>
    eventHelper.fromFetcherCalendarEvent(e),
  )
  const eventsV2 = parseIcal(monsterV2).map((e) =>
    eventHelper.fromFetcherCalendarEvent(e),
  )
  const eventsUnstable = parseIcal(monsterUnstable).map((e) =>
    eventHelper.fromFetcherCalendarEvent(e),
  )

  results["diff.huge_2000_changes"] = await measureSyncOrAsyncPipeline(
    "diff.huge_2000_changes",
    2,
    15,
    () => {
      findEventChanges(referenceDate, eventsV1, eventsV2)
    },
  )

  results["diff.unstable_uids_fallback"] = await measureSyncOrAsyncPipeline(
    "diff.unstable_uids_fallback",
    2,
    15,
    () => {
      findEventChanges(referenceDate, eventsV1, eventsUnstable)
    },
  )

  // Subjects sync benchmark (isolated from DB I/O to measure pure CPU!)
  const initialSubjects = Array.from(
    new Set(eventsV1.map((e) => slugify(e.title))),
  ).map((name) => ({ name, color: "#336699" }))
  const stubSubjectRepo = {
    findSubjects: () => Promise.resolve(initialSubjects.map((s) => ({ ...s }))),
    updateSubjects: () => Promise.resolve(undefined),
  } as unknown as CalendarSubjectRepository
  const subjectService = new SubjectService(stubSubjectRepo)

  results["subjects.sync_3500_events_200_subjects"] =
    await measureSyncOrAsyncPipeline(
      "subjects.sync_3500_events_200_subjects",
      1,
      5,
      async () => {
        await subjectService.syncEventSubjects("perf-cal", eventsV2)
      },
    )

  const fakeCalendar = {
    id: "00000000-0000-0000-0000-000000000001",
    token: "perf_token",
    name: "Perf Monster",
    schoolName: "Perf University",
    schoolId: undefined,
    lastUpdatedAt: referenceDate,
    createdAt: referenceDate,
    content: { events: eventsV1 },
  } as unknown as Calendar

  results["calendarHelper.withContentForPublic_3500_events"] =
    await measureSyncOrAsyncPipeline(
      "calendarHelper.withContentForPublic_3500_events",
      2,
      15,
      () => {
        calHelper.withContentForPublic({
          calendar: fakeCalendar,
          subjects: initialSubjects,
        })
      },
    )

  const hugeDiff = findEventChanges(referenceDate, eventsV1, eventsV2)
  const logMapper = new CalendarLogMapper()
  const fakeLog = Object.assign(new CalendarLog(), {
    id: "00000000-0000-0000-0000-000000000099",
    calendar: fakeCalendar,
    calendarChange: hugeDiff,
    createdAt: referenceDate,
    updatedAt: referenceDate,
  })

  results["calendarLog.projectV1_huge_diff"] = await measureSyncOrAsyncPipeline(
    "calendarLog.projectV1_huge_diff",
    2,
    10,
    () => {
      projectCalendarLogV1(logMapper.toCalendarLogV1(fakeLog))
    },
  )

  const serializedChange = JSON.parse(
    JSON.stringify(hugeDiff),
  ) as SerializedCalendarChange
  results["notification.mergeAndFilter_huge_diff"] =
    await measureSyncOrAsyncPipeline(
      "notification.mergeAndFilter_huge_diff",
      2,
      15,
      () => {
        const merged = mergeCalendarChanges([
          serializedChange,
          serializedChange,
        ])
        filterByDaysAhead(merged, 365, referenceDate)
      },
    )

  return results
}

const resetDueCalendars = async (
  pg: Client,
  dueCalendarIds: string[],
  v1EventsJson: string,
) => {
  await pg.query(
    `UPDATE "calendar"
     SET "syncPlannedAt" = now() - interval '2 hours'
     WHERE "id" = ANY($1::uuid[])`,
    [dueCalendarIds],
  )
  await pg.query(
    `UPDATE "calendar_content"
     SET "events" = $2::json
     WHERE "calendarId" = ANY($1::uuid[])`,
    [dueCalendarIds, v1EventsJson],
  )
}

const runHttpLoadTests = async (
  baseUrl: string,
  manifest: PerfFixtureManifest,
  pg: Client,
  icalFeedUrl: (idx: number, variant: "v1" | "v2" | "unstable-uids") => string,
): Promise<Record<string, LatencyStats>> => {
  const results: Record<string, LatencyStats> = {}

  // Pre-serialize v1 events once so cold-sync benchmark resets each due calendar cleanly
  const eventHelper = new CalendarEventHelper()
  const v1Parsed = parseIcal(
    buildMonsterIcalFixture({ calendarIndex: 0, variant: "v1" }),
  ).map((e) => eventHelper.fromFetcherCalendarEvent(e))
  const v1EventsJson = JSON.stringify(v1Parsed)

  results["POST /calendars/sync (warm, 5 monster cals = 17.5k events)"] =
    await measureHttpEndpoint(baseUrl, "POST /calendars/sync (warm)", {
      warmups: 2,
      requests: 16,
      concurrency: 4,
      buildRequest: () => ({
        method: "POST",
        path: "/calendars/sync",
        body: { tokens: manifest.warmTokens },
      }),
    })

  // Cold sync: 3 due monster calendars, each fetching monster v2 feed & diffing ~2,000 changes!
  const coldDueIds = manifest.dueCalendarIds.slice(0, 3)
  const coldDueTokens = manifest.dueTokens.slice(0, 3)
  results["POST /calendars/sync (cold due + huge diff, 3 monster cals)"] =
    await measureHttpEndpoint(baseUrl, "POST /calendars/sync (cold due)", {
      warmups: 1,
      requests: 4,
      concurrency: 1,
      beforeRequest: async () => {
        await resetDueCalendars(pg, coldDueIds, v1EventsJson)
      },
      buildRequest: () => ({
        method: "POST",
        path: "/calendars/sync",
        body: { tokens: coldDueTokens },
      }),
    })

  results["POST /calendars (create from monster ICS)"] =
    await measureHttpEndpoint(baseUrl, "POST /calendars (create)", {
      warmups: 1,
      requests: 5,
      concurrency: 1,
      buildRequest: (idx) => ({
        method: "POST",
        path: "/calendars",
        body: {
          url: icalFeedUrl(Math.abs(idx) % 5, "v1"),
          schoolId: manifest.schoolIds[0],
          name: `Perf Created ${idx}`,
        },
      }),
    })

  results["GET /calendars/by-token/:token"] = await measureHttpEndpoint(
    baseUrl,
    "GET /calendars/by-token/:token",
    {
      warmups: 5,
      requests: 64,
      concurrency: 16,
      buildRequest: (idx) => ({
        method: "GET",
        path: `/calendars/by-token/${
          manifest.warmTokens[Math.abs(idx) % manifest.warmTokens.length]
        }`,
      }),
    },
  )

  results["PATCH /v1/calendars/:token"] = await measureHttpEndpoint(
    baseUrl,
    "PATCH /v1/calendars/:token",
    {
      warmups: 3,
      requests: 32,
      concurrency: 8,
      buildRequest: (idx) => ({
        method: "PATCH",
        path: `/v1/calendars/${
          manifest.warmTokens[Math.abs(idx) % manifest.warmTokens.length]
        }`,
        body: { name: `Renamed Perf Calendar ${Math.abs(idx) % 5}` },
      }),
    },
  )

  const unreadSince = new Date(Date.now() - 30 * 86_400_000).toISOString()
  results["POST /v1/calendar-logs/search (first page + unreadCount)"] =
    await measureHttpEndpoint(
      baseUrl,
      "POST /v1/calendar-logs/search (page 1)",
      {
        warmups: 5,
        requests: 64,
        concurrency: 16,
        buildRequest: () => ({
          method: "POST",
          path: "/v1/calendar-logs/search",
          body: {
            tokens: manifest.warmTokens.slice(1), // 4 calendars with normal logs
            limit: 50,
            unreadSince,
          },
        }),
      },
    )

  results["POST /v1/calendar-logs/search (huge-diff fragmented log)"] =
    await measureHttpEndpoint(
      baseUrl,
      "POST /v1/calendar-logs/search (huge diff)",
      {
        warmups: 3,
        requests: 24,
        concurrency: 6,
        buildRequest: () => ({
          method: "POST",
          path: "/v1/calendar-logs/search",
          body: {
            tokens: [manifest.hugeDiffToken],
            limit: 20,
            unreadSince,
          },
        }),
      },
    )

  results["POST /calendar-logs/search (legacy)"] = await measureHttpEndpoint(
    baseUrl,
    "POST /calendar-logs/search (legacy)",
    {
      warmups: 3,
      requests: 24,
      concurrency: 6,
      buildRequest: () => ({
        method: "POST",
        path: "/calendar-logs/search",
        body: { tokens: manifest.warmTokens.slice(1, 3) },
      }),
    },
  )

  results["PUT /notification-subscription (5 monster calendars)"] =
    await measureHttpEndpoint(baseUrl, "PUT /notification-subscription", {
      warmups: 3,
      requests: 32,
      concurrency: 8,
      buildRequest: () => ({
        method: "PUT",
        path: "/notification-subscription",
        body: {
          calendarIds: manifest.warmCalendarIds,
          fcmToken: manifest.fcmToken,
          frequency: "immediately",
          nbDaysAhead: 7,
          isActive: true,
          locale: "fr",
          timezone: "Europe/Paris",
        },
        expectedStatuses: [204],
      }),
    })

  results["GET /schools (100 schools)"] = await measureHttpEndpoint(
    baseUrl,
    "GET /schools",
    {
      warmups: 5,
      requests: 64,
      concurrency: 16,
      buildRequest: () => ({ method: "GET", path: "/schools" }),
    },
  )

  results["GET /schools/:schoolId"] = await measureHttpEndpoint(
    baseUrl,
    "GET /schools/:schoolId",
    {
      warmups: 5,
      requests: 64,
      concurrency: 16,
      buildRequest: (idx) => ({
        method: "GET",
        path: `/schools/${
          manifest.schoolIds[Math.abs(idx) % manifest.schoolIds.length]
        }`,
      }),
    },
  )

  results["POST /schools/search"] = await measureHttpEndpoint(
    baseUrl,
    "POST /schools/search",
    {
      warmups: 5,
      requests: 64,
      concurrency: 16,
      buildRequest: () => ({
        method: "POST",
        path: "/schools/search",
        body: { seoUrl: manifest.schoolSeoUrl },
        expectedStatuses: [200, 201],
      }),
    },
  )

  results["GET /schools/:schoolId/school-group (500 nodes)"] =
    await measureHttpEndpoint(baseUrl, "GET /schools/:schoolId/school-group", {
      warmups: 5,
      requests: 64,
      concurrency: 16,
      buildRequest: () => ({
        method: "GET",
        path: `/schools/${manifest.schoolGroupSchoolId}/school-group`,
      }),
    })

  results["POST /schools/:schoolId/school-group/ical"] =
    await measureHttpEndpoint(
      baseUrl,
      "POST /schools/:schoolId/school-group/ical",
      {
        warmups: 5,
        requests: 64,
        concurrency: 16,
        buildRequest: () => ({
          method: "POST",
          path: `/schools/${manifest.schoolGroupSchoolId}/school-group/ical`,
          body: { groups: ["1", "2", "3", "4", "5"] },
          expectedStatuses: [200, 201],
        }),
      },
    )

  const flagKeysQuery = manifest.featureFlagKeys.slice(0, 15).join(",")
  results["GET /feature-flags/evaluate (15 flags)"] = await measureHttpEndpoint(
    baseUrl,
    "GET /feature-flags/evaluate",
    {
      warmups: 5,
      requests: 64,
      concurrency: 16,
      buildRequest: () => ({
        method: "GET",
        path: `/feature-flags/evaluate?keys=${encodeURIComponent(
          flagKeysQuery,
        )}`,
      }),
    },
  )

  results["GET /v1/export-guides (200)"] = await measureHttpEndpoint(
    baseUrl,
    "GET /v1/export-guides (200)",
    {
      warmups: 5,
      requests: 64,
      concurrency: 16,
      buildRequest: () => ({
        method: "GET",
        path: "/v1/export-guides?locale=fr&clientSchema=1",
      }),
    },
  )

  // Cleanup any calendars created by POST /calendars benchmark (scoped to local fixture URL prefix)
  const fixtureUrlPrefix = `${icalFeedUrl(0, "v1").replace(
    /\/monster\/0\/v1\.ics$/,
    "",
  )}/%`
  await pg.query(
    `DELETE FROM "calendar_subject"
     WHERE "calendarId" IN (
       SELECT "id" FROM "calendar"
       WHERE "url" LIKE $1 AND "name" LIKE 'Perf Created %'
     )`,
    [fixtureUrlPrefix],
  )
  await pg.query(
    `DELETE FROM "calendar_content"
     WHERE "calendarId" IN (
       SELECT "id" FROM "calendar"
       WHERE "url" LIKE $1 AND "name" LIKE 'Perf Created %'
     )`,
    [fixtureUrlPrefix],
  )
  await pg.query(
    `DELETE FROM "calendar" WHERE "url" LIKE $1 AND "name" LIKE 'Perf Created %'`,
    [fixtureUrlPrefix],
  )

  return results
}

const formatComparisonTable = (
  report: PerfReport,
  baseline?: PerfReport,
): string => {
  const lines: string[] = []
  const renderSection = (
    title: string,
    current: Record<string, LatencyStats>,
    prev?: Record<string, LatencyStats>,
  ) => {
    lines.push(`\n### ${title}\n`)
    if (prev) {
      lines.push(
        "| Benchmark | Base p50 | New p50 | p50 Δ | Base p95 | New p95 | p95 Δ | New RPS | Max Loop Delay |",
      )
      lines.push("|---|---:|---:|---:|---:|---:|---:|---:|---:|")
    } else {
      lines.push(
        "| Benchmark | p50 (ms) | p95 (ms) | p99 (ms) | mean (ms) | max (ms) | RPS | Max Loop Delay | Errors |",
      )
      lines.push("|---|---:|---:|---:|---:|---:|---:|---:|---:|")
    }

    for (const [name, stats] of Object.entries(current)) {
      const p = prev?.[name]
      if (prev && p) {
        const d50 = p.p50Ms > 0 ? ((stats.p50Ms - p.p50Ms) / p.p50Ms) * 100 : 0
        const d95 = p.p95Ms > 0 ? ((stats.p95Ms - p.p95Ms) / p.p95Ms) * 100 : 0
        lines.push(
          `| ${name} | ${p.p50Ms}ms | ${stats.p50Ms}ms | ${d50.toFixed(1)}% | ${
            p.p95Ms
          }ms | ${stats.p95Ms}ms | ${d95.toFixed(1)}% | ${stats.rps} | ${
            stats.maxEventLoopDelayMs
          }ms |`,
        )
      } else {
        lines.push(
          `| ${name} | ${stats.p50Ms} | ${stats.p95Ms} | ${stats.p99Ms} | ${stats.meanMs} | ${stats.maxMs} | ${stats.rps} | ${stats.maxEventLoopDelayMs}ms | ${stats.errors} |`,
        )
      }
    }
  }

  renderSection("Core Pipelines", report.pipelines, baseline?.pipelines)
  renderSection("HTTP Endpoints", report.endpoints, baseline?.endpoints)
  return lines.join("\n")
}

const readFlag = (argv: string[], name: string): string | undefined => {
  const idx = argv.indexOf(`--${name}`)
  return idx === -1 ? undefined : argv[idx + 1]
}

const main = async () => {
  const databaseUrl =
    readFlag(process.argv, "url") ??
    process.env.DATABASE_URL ??
    "postgres://postgres@localhost:37291/timecalendar"
  assertLocalPerfDatabaseUrl(databaseUrl)
  process.env.DATABASE_URL = databaseUrl

  const outputPath = readFlag(process.argv, "output")
  const comparePath = readFlag(process.argv, "compare")

  process.stderr.write("[perf] starting local monster iCal fixture server...\n")
  const icalServer = await startIcalFixtureServer(5)

  process.stderr.write("[perf] seeding brutal database fixtures...\n")
  const manifest = await seedPerfFixtures(databaseUrl, {
    icalBaseUrl: icalServer.baseUrl,
    onProgress: (msg) => process.stderr.write(`[perf:seed] ${msg}\n`),
  })
  process.stderr.write(
    `[perf] seeded in ${manifest.seedMs}ms (${manifest.eventsPerMonsterCalendar} events/monster calendar)\n`,
  )

  process.stderr.write("[perf] running core pipeline benchmarks...\n")
  const pipelines = await runPipelineBenchmarks()

  process.stderr.write("[perf] booting full NestJS server...\n")
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: ["error"],
  })
  configureMainApp(app.select(AppModule), app)
  await app.listen(0, "127.0.0.1")
  const baseUrl = (await app.getUrl()).replace("[::1]", "127.0.0.1")

  const pg = new Client({ connectionString: databaseUrl })
  await pg.connect()

  let endpoints: Record<string, LatencyStats>
  try {
    process.stderr.write(
      `[perf] running HTTP load tests against ${baseUrl}...\n`,
    )
    endpoints = await runHttpLoadTests(
      baseUrl,
      manifest,
      pg,
      icalServer.feedUrl,
    )
  } finally {
    await pg.end()
    await app.close()
    await icalServer.close()
  }

  const report: PerfReport = {
    timestamp: new Date().toISOString(),
    nodeVersion: process.version,
    eventsPerMonsterCalendar: manifest.eventsPerMonsterCalendar,
    pipelines,
    endpoints,
  }

  if (outputPath) {
    writeFileSync(outputPath, `${JSON.stringify(report, null, 2)}\n`, "utf8")
    process.stderr.write(`[perf] wrote report to ${outputPath}\n`)
  }

  const baseline = comparePath
    ? (JSON.parse(readFileSync(comparePath, "utf8")) as PerfReport)
    : undefined

  process.stdout.write(`${formatComparisonTable(report, baseline)}\n`)
  process.exit(0)
}

if (require.main === module) {
  void main().catch((err) => {
    process.stderr.write(`${err instanceof Error ? err.stack : String(err)}\n`)
    process.exit(1)
  })
}
