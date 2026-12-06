/**
 * Deterministic, brutal Postgres fixture seeder for TimeCalendar load testing.
 *
 * Seeds every table touched by hot mobile & web endpoints at stressful scale:
 *  - 100 visible schools + 100 school_profiles + 20 school_groups (500 nodes each)
 *  - 25 feature_flags
 *  - 10,000 background calendars + 200,000 background calendar_logs (realistic planner selectivity)
 *  - 5 warm "monster" calendars (3,500 events & 200 subjects each = 17,500 events per sync batch)
 *  - 5 due "monster" calendars (3,500 v1 events each, pointed at local v2 ICS feeds for huge diffs)
 *  - 500 activity logs across the warm calendars + 1 massive 2,000-change log (triggers v1 fragmentation)
 *  - Notification subscriptions bound to the 5 warm monster calendars
 *
 * Scoped under `PERF_NAMESPACE` so `clearPerfFixtures` is idempotent and leaves
 * unrelated rows untouched.
 */

import { createHash } from "node:crypto"
import { Client } from "pg"
import { parseIcal } from "modules/fetch/parsers/parse-ical"
import { slugify } from "modules/shared/utils/slugify"
import {
  buildMonsterIcalFixture,
  DEFAULT_MONSTER_ICAL_OPTIONS,
} from "./ical-fixture-generator"

export const PERF_NAMESPACE = "tc-perf-brutal-v1"
export const PERF_TOKEN_PREFIX = "perfv1_"
export const PERF_SCHOOL_CODE_PREFIX = "perf_school_"
export const PERF_FLAG_PREFIX = "perf_flag_"
export const PERF_FCM_TOKEN_PREFIX = "perf_fcm_"

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"])

export type PerfSeedScale = {
  schools: number
  schoolGroups: number
  groupItemsPerSchool: number
  featureFlags: number
  backgroundCalendars: number
  backgroundLogs: number
  warmMonsterCalendars: number
  dueMonsterCalendars: number
  nonRepeatingPerCalendar: number
  recurringPerCalendar: number
  exceptionsPerCalendar: number
  distinctSubjects: number
  logsPerWarmCalendar: number
  hugeDiffChanges: number
}

export const DEFAULT_PERF_SCALE: PerfSeedScale = {
  schools: 100,
  schoolGroups: 20,
  groupItemsPerSchool: 500,
  featureFlags: 25,
  backgroundCalendars: 10_000,
  backgroundLogs: 200_000,
  warmMonsterCalendars: 5,
  dueMonsterCalendars: 5,
  nonRepeatingPerCalendar: DEFAULT_MONSTER_ICAL_OPTIONS.nonRepeatingCount,
  recurringPerCalendar: DEFAULT_MONSTER_ICAL_OPTIONS.recurringCount,
  exceptionsPerCalendar: DEFAULT_MONSTER_ICAL_OPTIONS.exceptionCount,
  distinctSubjects: DEFAULT_MONSTER_ICAL_OPTIONS.distinctSubjects,
  logsPerWarmCalendar: 100,
  hugeDiffChanges: 2_000,
}

export const assertLocalPerfDatabaseUrl = (databaseUrl: string): void => {
  if (process.env.NODE_ENV === "production") {
    throw new Error("perf-fixture: refusing to run with NODE_ENV=production")
  }
  let parsed: URL
  try {
    parsed = new URL(databaseUrl)
  } catch {
    throw new Error("perf-fixture: invalid DATABASE_URL")
  }
  if (!LOCAL_HOSTS.has(parsed.hostname)) {
    throw new Error(
      `perf-fixture: refusing non-local database host "${parsed.hostname}"`,
    )
  }
}

const md5 = (key: string) =>
  createHash("md5").update(`${PERF_NAMESPACE}:${key}`).digest("hex")

export const perfUuid = (key: string): string => {
  const h = md5(key)
  // Stamp RFC 4122 v4 version ("4") and variant ("8") nibbles so class-validator @IsUUID() accepts it.
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(
    17,
    20,
  )}-${h.slice(20, 32)}`
}

export const perfSchoolId = (index: number) => perfUuid(`school:${index}`)
export const perfSchoolSeoUrl = (index: number) => `perf-university-${index}`
export const perfWarmToken = (index: number) =>
  `${PERF_TOKEN_PREFIX}warm_${index}_${md5(`warm:${index}`).slice(0, 10)}`
export const perfWarmCalendarId = (index: number) =>
  perfUuid(`warm-cal:${index}`)
export const perfDueToken = (index: number) =>
  `${PERF_TOKEN_PREFIX}due_${index}_${md5(`due:${index}`).slice(0, 10)}`
export const perfDueCalendarId = (index: number) => perfUuid(`due-cal:${index}`)
export const perfFlagKey = (index: number) => `${PERF_FLAG_PREFIX}${index}`
export const perfFcmToken = (index: number) =>
  `${PERF_FCM_TOKEN_PREFIX}${index}`

export type PerfFixtureManifest = {
  scale: PerfSeedScale
  schoolIds: string[]
  schoolGroupSchoolId: string
  schoolSeoUrl: string
  featureFlagKeys: string[]
  warmCalendarIds: string[]
  warmTokens: string[]
  dueCalendarIds: string[]
  dueTokens: string[]
  hugeDiffToken: string
  fcmToken: string
  eventsPerMonsterCalendar: number
  seedMs: number
}

const buildSchoolGroupTree = (count: number) => {
  const parents = 20
  const childrenPerParent = Math.max(1, Math.floor(count / parents))
  return Array.from({ length: parents }, (_, p) => ({
    name: `Department ${p + 1}`,
    children: Array.from({ length: childrenPerParent }, (_, c) => ({
      name: `Group ${p + 1}.${c + 1}`,
      id: `${p * 1000 + c + 1}`,
      children: [],
    })),
  }))
}

const buildHugeChangePayload = (count: number, referenceDate: Date) => {
  const baseMs = referenceDate.getTime()
  const makeEv = (i: number, shifted = false) => {
    const startMs = baseMs + (i + 1) * 3_600_000 + (shifted ? 7_200_000 : 0)
    return {
      uid: `perf-huge-diff-${i}@perf.invalid`,
      title: `Algorithmique avancee CM #${(i % 40) + 1}${
        shifted ? " (Modifie)" : ""
      }`,
      startsAt: new Date(startMs).toISOString(),
      endsAt: new Date(startMs + 5_400_000).toISOString(),
      location: shifted ? "Amphi B" : "Amphi A",
      allDay: false,
      description:
        "Seance programmee dans le cadre du benchmark de charge TimeCalendar.",
      teachers: ["Prof. A. Martin"],
      tags: [],
      type: "class",
      fields: {},
      exportedAt: referenceDate.toISOString(),
    }
  }

  const third = Math.floor(count / 3)
  return {
    newItems: Array.from({ length: third }, (_, i) => makeEv(i)),
    oldItems: Array.from({ length: third }, (_, i) => makeEv(third + i)),
    changedItems: Array.from({ length: count - 2 * third }, (_, i) => [
      makeEv(2 * third + i, false),
      makeEv(2 * third + i, true),
    ]),
  }
}

export const clearPerfFixtures = async (client: Client): Promise<void> => {
  const perfCalSubquery = `
    SELECT "id" FROM "calendar"
    WHERE "token" LIKE $1
       OR "name" LIKE 'Perf Created %'
       OR "schoolId" IN (SELECT "id" FROM "school" WHERE "code" LIKE $2)
  `
  await client.query(
    `DELETE FROM "fcm_notification_channel" WHERE "token" LIKE $1`,
    [`${PERF_FCM_TOKEN_PREFIX}%`],
  )
  await client.query(
    `DELETE FROM "calendar_notification_subscription"
     WHERE "calendarId" IN (${perfCalSubquery})`,
    [`${PERF_TOKEN_PREFIX}%`, `${PERF_SCHOOL_CODE_PREFIX}%`],
  )
  await client.query(
    `DELETE FROM "calendar_log"
     WHERE "calendarId" IN (${perfCalSubquery})`,
    [`${PERF_TOKEN_PREFIX}%`, `${PERF_SCHOOL_CODE_PREFIX}%`],
  )
  await client.query(
    `DELETE FROM "calendar_content"
     WHERE "calendarId" IN (${perfCalSubquery})`,
    [`${PERF_TOKEN_PREFIX}%`, `${PERF_SCHOOL_CODE_PREFIX}%`],
  )
  await client.query(
    `DELETE FROM "calendar_subject"
     WHERE "calendarId" IN (${perfCalSubquery})`,
    [`${PERF_TOKEN_PREFIX}%`, `${PERF_SCHOOL_CODE_PREFIX}%`],
  )
  await client.query(
    `DELETE FROM "calendar" WHERE "id" IN (${perfCalSubquery})`,
    [`${PERF_TOKEN_PREFIX}%`, `${PERF_SCHOOL_CODE_PREFIX}%`],
  )
  await client.query(
    `DELETE FROM "school_group"
     WHERE "schoolId" IN (SELECT "id" FROM "school" WHERE "code" LIKE $1)`,
    [`${PERF_SCHOOL_CODE_PREFIX}%`],
  )
  await client.query(
    `DELETE FROM "school_profile"
     WHERE "schoolId" IN (SELECT "id" FROM "school" WHERE "code" LIKE $1)`,
    [`${PERF_SCHOOL_CODE_PREFIX}%`],
  )
  await client.query(`DELETE FROM "school" WHERE "code" LIKE $1`, [
    `${PERF_SCHOOL_CODE_PREFIX}%`,
  ])
  await client.query(`DELETE FROM "feature_flag" WHERE "key" LIKE $1`, [
    `${PERF_FLAG_PREFIX}%`,
  ])
}

export const seedPerfFixtures = async (
  databaseUrl: string,
  options: {
    scale?: Partial<PerfSeedScale>
    icalBaseUrl?: string
    onProgress?: (msg: string) => void
  } = {},
): Promise<PerfFixtureManifest> => {
  assertLocalPerfDatabaseUrl(databaseUrl)
  const scale: PerfSeedScale = { ...DEFAULT_PERF_SCALE, ...options.scale }
  const icalBaseUrl = options.icalBaseUrl ?? "http://127.0.0.1:49999"
  const log = options.onProgress ?? (() => {})
  const startedAt = Date.now()
  const now = new Date()
  const futurePlan = new Date(now.getTime() + 24 * 60 * 60 * 1000)
  const pastPlan = new Date(now.getTime() - 2 * 60 * 60 * 1000)

  const client = new Client({ connectionString: databaseUrl })
  await client.connect()
  try {
    log("clearing previous perf fixtures")
    await clearPerfFixtures(client)

    // 1. Schools + SchoolProfiles + SchoolGroups
    log(
      `seeding ${scale.schools} schools, profiles, and ${scale.schoolGroups} school groups`,
    )
    const schoolIds = Array.from({ length: scale.schools }, (_, i) =>
      perfSchoolId(i),
    )
    await client.query(
      `INSERT INTO "school"
         ("id", "code", "name", "seoUrl", "siteUrl", "imageUrl", "visible", "assistant")
       SELECT
         u.id,
         $2 || (u.ord - 1),
         'Perf University ' || lpad((u.ord - 1)::text, 3, '0'),
         'perf-university-' || (u.ord - 1),
         'https://perf.invalid/school/' || (u.ord - 1),
         'https://timecalendar-dev-public.fra1.digitaloceanspaces.com/schools/default.png',
         true,
         'generic'
       FROM unnest($1::uuid[]) WITH ORDINALITY AS u(id, ord)
       ON CONFLICT DO NOTHING`,
      [schoolIds, PERF_SCHOOL_CODE_PREFIX],
    )

    await client.query(
      `INSERT INTO "school_profile"
         ("id", "schoolId", "description", "studentCount", "campuses", "formations", "domains", "tags")
       SELECT
         md5($2 || (u.ord - 1)::text)::uuid,
         u.id,
         'Synthetic university profile for load testing #' || (u.ord - 1),
         15000 + (u.ord - 1) * 100,
         '[{"name":"Main Campus","city":"Paris"}]'::json,
         '["Licence","Master","Doctorat"]'::json,
         '["Informatique","Mathematiques"]'::json,
         '["Public","Sciences"]'::json
       FROM unnest($1::uuid[]) WITH ORDINALITY AS u(id, ord)
       ON CONFLICT DO NOTHING`,
      [schoolIds, `${PERF_NAMESPACE}:profile:`],
    )

    const groupTreeJson = JSON.stringify(
      buildSchoolGroupTree(scale.groupItemsPerSchool),
    )
    for (let i = 0; i < Math.min(scale.schoolGroups, scale.schools); i++) {
      await client.query(
        `INSERT INTO "school_group" ("id", "schoolId", "groups", "icalUrl")
         VALUES ($1, $2, $3::json, $4)
         ON CONFLICT DO NOTHING`,
        [
          perfUuid(`school-group:${i}`),
          schoolIds[i],
          groupTreeJson,
          `${icalBaseUrl}/monster/0/v1.ics?school=${i}`,
        ],
      )
    }

    // 2. Feature Flags
    log(`seeding ${scale.featureFlags} feature flags`)
    const featureFlagKeys = Array.from({ length: scale.featureFlags }, (_, i) =>
      perfFlagKey(i),
    )
    await client.query(
      `INSERT INTO "feature_flag" ("id", "key", "name", "description", "enabled")
       SELECT
         md5($2 || idx::text)::uuid,
         $3 || idx,
         'Perf Flag ' || idx,
         'Load-test feature flag ' || idx,
         (idx % 2 = 0)
       FROM generate_series(0, $1::int - 1) AS idx
       ON CONFLICT DO NOTHING`,
      [scale.featureFlags, `${PERF_NAMESPACE}:flag:`, PERF_FLAG_PREFIX],
    )
    await client.query(
      `INSERT INTO "feature_flag" ("id", "key", "name", "description", "enabled")
       VALUES ($1, 'export-guides-v1', 'Export Guides V1', 'Enabled for perf benchmark', true)
       ON CONFLICT ("key") DO UPDATE SET "enabled" = true`,
      [perfUuid("flag:export-guides-v1")],
    )

    // 3. Background calendars + background calendar_logs for realistic planner scale
    if (scale.backgroundCalendars > 0) {
      log(
        `seeding ${scale.backgroundCalendars} background calendars & ${scale.backgroundLogs} background logs`,
      )
      await client.query(
        `INSERT INTO "calendar"
           ("id", "name", "url", "token", "schoolId", "lastUpdatedAt", "syncPlannedAt", "lastAccessedAt")
         SELECT
           md5($1 || g::text)::uuid,
           'Perf Background Calendar ' || g,
           'https://perf.invalid/bg/' || g || '.ics',
           $2 || 'bg_' || lpad(g::text, 8, '0'),
           $3::uuid,
           $4::timestamp,
           CASE WHEN g % 10 = 0 THEN $5::timestamp ELSE $6::timestamp END,
           CASE WHEN g % 3 = 0 THEN $4::timestamp ELSE $4::timestamp - interval '60 days' END
         FROM generate_series(1, $7::int) g
         ON CONFLICT DO NOTHING`,
        [
          `${PERF_NAMESPACE}:bg-cal:`,
          PERF_TOKEN_PREFIX,
          schoolIds[0],
          now,
          pastPlan,
          futurePlan,
          scale.backgroundCalendars,
        ],
      )

      const bgTemplate = JSON.stringify(buildHugeChangePayload(3, now))
      const loggedBgCalendars = Math.max(
        1,
        Math.floor(scale.backgroundCalendars / 4),
      )
      await client.query(
        `INSERT INTO "calendar_log" ("id", "calendarId", "calendarChange", "createdAt", "updatedAt")
         SELECT
           md5($1 || g::text)::uuid,
           md5($2 || (((g - 1) % $3::int) + 1)::text)::uuid,
           $4::json,
           $5::timestamp - make_interval(secs => g::float8 * 86400.0 * 180.0 / GREATEST(1, $6::int)),
           $5::timestamp - make_interval(secs => g::float8 * 86400.0 * 180.0 / GREATEST(1, $6::int))
         FROM generate_series(1, $6::int) g
         ON CONFLICT DO NOTHING`,
        [
          `${PERF_NAMESPACE}:bg-log:`,
          `${PERF_NAMESPACE}:bg-cal:`,
          loggedBgCalendars,
          bgTemplate,
          now,
          scale.backgroundLogs,
        ],
      )
    }

    // 4. Monster Calendars (warm + due) with massive CalendarContent + CalendarSubjects
    log(
      `seeding ${scale.warmMonsterCalendars} warm + ${scale.dueMonsterCalendars} due monster calendars`,
    )
    const warmCalendarIds: string[] = []
    const warmTokens: string[] = []
    const dueCalendarIds: string[] = []
    const dueTokens: string[] = []
    let eventsPerMonsterCalendar = 0

    const insertMonsterCalendar = async (
      kind: "warm" | "due",
      index: number,
      calId: string,
      token: string,
      url: string,
      syncPlannedAt: Date,
    ) => {
      const ics = buildMonsterIcalFixture({
        calendarIndex: index,
        nonRepeatingCount: scale.nonRepeatingPerCalendar,
        recurringCount: scale.recurringPerCalendar,
        exceptionCount: scale.exceptionsPerCalendar,
        distinctSubjects: scale.distinctSubjects,
        variant: "v1",
      })
      const parsed = parseIcal(ics)
      eventsPerMonsterCalendar = parsed.length
      const storedEvents = parsed.map((ev) => ({
        uid: ev.uid,
        title: ev.title,
        startsAt: ev.start.toISOString(),
        endsAt: ev.end.toISOString(),
        location: ev.location,
        allDay: ev.allDay,
        description: ev.description,
        teachers: ev.teachers,
        tags: ev.tags,
        type: ev.type,
        fields: ev.fields,
        exportedAt: now.toISOString(),
      }))

      // Deduplicate subjects cleanly for seeding
      const subjectMap = new Map<string, string>()
      for (const ev of parsed) {
        const key = slugify(ev.title)
        if (!subjectMap.has(key)) {
          subjectMap.set(key, `#${md5(`color:${key}`).slice(0, 6)}`)
        }
      }
      const subjects = Array.from(subjectMap.entries()).map(
        ([name, color]) => ({
          name,
          color,
        }),
      )

      await client.query(
        `INSERT INTO "calendar"
           ("id", "name", "url", "token", "schoolId", "lastUpdatedAt", "syncPlannedAt", "lastAccessedAt")
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          calId,
          `Perf ${kind} Monster Calendar ${index + 1}`,
          url,
          token,
          schoolIds[index % schoolIds.length],
          now,
          syncPlannedAt,
          now,
        ],
      )

      await client.query(
        `INSERT INTO "calendar_content" ("id", "calendarId", "events")
         VALUES ($1, $2, $3::json)`,
        [
          perfUuid(`${kind}-content:${index}`),
          calId,
          JSON.stringify(storedEvents),
        ],
      )

      await client.query(
        `INSERT INTO "calendar_subject" ("id", "calendarId", "subjects")
         VALUES ($1, $2, $3::json)`,
        [perfUuid(`${kind}-subject:${index}`), calId, JSON.stringify(subjects)],
      )
    }

    for (let i = 0; i < scale.warmMonsterCalendars; i++) {
      const calId = perfWarmCalendarId(i)
      const token = perfWarmToken(i)
      warmCalendarIds.push(calId)
      warmTokens.push(token)
      await insertMonsterCalendar(
        "warm",
        i,
        calId,
        token,
        `${icalBaseUrl}/monster/${i}/v1.ics`,
        futurePlan,
      )
    }

    for (let i = 0; i < scale.dueMonsterCalendars; i++) {
      const calId = perfDueCalendarId(i)
      const token = perfDueToken(i)
      dueCalendarIds.push(calId)
      dueTokens.push(token)
      await insertMonsterCalendar(
        "due",
        i,
        calId,
        token,
        `${icalBaseUrl}/monster/${i}/v2.ics`,
        pastPlan,
      )
    }

    // 5. Dense Activity Logs for warm calendars + 1 huge-diff fragmented log
    log(
      `seeding activity logs (${scale.logsPerWarmCalendar}/cal + ${scale.hugeDiffChanges}-change huge log)`,
    )
    const smallChangeJson = JSON.stringify(buildHugeChangePayload(6, now))
    for (let c = 0; c < warmCalendarIds.length; c++) {
      await client.query(
        `INSERT INTO "calendar_log" ("id", "calendarId", "calendarChange", "createdAt", "updatedAt")
         SELECT
           md5($1 || g::text)::uuid,
           $2::uuid,
           $3::json,
           $4::timestamp - make_interval(hours => g * 6),
           $4::timestamp - make_interval(hours => g * 6)
         FROM generate_series(1, $5::int) g`,
        [
          `${PERF_NAMESPACE}:warm-log:${c}:`,
          warmCalendarIds[c],
          smallChangeJson,
          now,
          scale.logsPerWarmCalendar,
        ],
      )
    }

    const hugeDiffCalendarId = warmCalendarIds[0]
    const hugeChangeJson = JSON.stringify(
      buildHugeChangePayload(scale.hugeDiffChanges, now),
    )
    await client.query(
      `INSERT INTO "calendar_log" ("id", "calendarId", "calendarChange", "createdAt", "updatedAt")
       VALUES ($1, $2, $3::json, $4, $4)`,
      [
        perfUuid("huge-diff-log:0"),
        hugeDiffCalendarId,
        hugeChangeJson,
        new Date(now.getTime() - 1_000),
      ],
    )

    // 6. Notification Subscription linked to all warm monster calendars
    log("seeding notification subscription")
    const fcmToken = perfFcmToken(0)
    const subId = perfUuid("notif-sub:0")
    await client.query(
      `INSERT INTO "notification_subscription"
         ("id", "frequency", "nbDaysAhead", "isActive", "locale", "timezone")
       VALUES ($1, 'immediately', 7, true, 'fr', 'Europe/Paris')
       ON CONFLICT DO NOTHING`,
      [subId],
    )
    await client.query(
      `INSERT INTO "fcm_notification_channel" ("id", "token", "notificationSubscriptionId")
       VALUES ($1, $2, $3)
       ON CONFLICT DO NOTHING`,
      [perfUuid("notif-fcm:0"), fcmToken, subId],
    )
    for (const calId of warmCalendarIds) {
      await client.query(
        `INSERT INTO "calendar_notification_subscription" ("notificationSubscriptionId", "calendarId")
         VALUES ($1, $2)
         ON CONFLICT DO NOTHING`,
        [subId, calId],
      )
    }

    log("running ANALYZE on seeded tables")
    for (const table of [
      "school",
      "school_profile",
      "school_group",
      "feature_flag",
      "calendar",
      "calendar_content",
      "calendar_subject",
      "calendar_log",
      "notification_subscription",
    ]) {
      await client.query(`ANALYZE "${table}"`)
    }

    return {
      scale,
      schoolIds,
      schoolGroupSchoolId: schoolIds[0],
      schoolSeoUrl: perfSchoolSeoUrl(0),
      featureFlagKeys,
      warmCalendarIds,
      warmTokens,
      dueCalendarIds,
      dueTokens,
      hugeDiffToken: warmTokens[0],
      fcmToken,
      eventsPerMonsterCalendar,
      seedMs: Date.now() - startedAt,
    }
  } finally {
    await client.end()
  }
}

if (require.main === module) {
  const databaseUrl =
    process.env.DATABASE_URL ??
    "postgres://postgres@localhost:37291/timecalendar"
  void seedPerfFixtures(databaseUrl, {
    onProgress: (msg) => process.stderr.write(`[perf:seed] ${msg}\n`),
  })
    .then((manifest) => {
      process.stdout.write(`${JSON.stringify(manifest, null, 2)}\n`)
    })
    .catch((err) => {
      process.stderr.write(
        `${err instanceof Error ? err.stack : String(err)}\n`,
      )
      process.exitCode = 1
    })
}
