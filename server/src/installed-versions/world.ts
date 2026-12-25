import { SharedDatabaseModule } from "@lyrolab/nest-shared/database"
import { addDays } from "date-fns"
import { AccountModule } from "modules/account/account.module"
import { LOGIN_SERVER } from "modules/account/identity/login-server"
import { CalendarLogModule } from "modules/calendar-log/calendar-log.module"
import { calendarLogFactory } from "modules/calendar-log/factories/calendar-log.factory"
import { CalendarSyncModule } from "modules/calendar-sync/calendar-sync.module"
import { calendarEventFactory } from "modules/calendar/factories/calendar-event.factory"
import { calendarFactory } from "modules/calendar/factories/calendar.factory"
import { ClientConfigurationModule } from "modules/client-configuration/client-configuration.module"
import { ContactModule } from "modules/contact/contact.module"
import { FEEDBACK_PROVIDER_TOKEN } from "modules/contact/providers/feedback-provider"
import { ExportGuideModule } from "modules/export-guide/export-guide.module"
import { DEFAULT_MIN_SYNC_INTERVAL_MINUTES } from "modules/fetch/constants"
import eventTags from "modules/fetch/data/tags"
import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { FetchService } from "modules/fetch/services/fetch.service"
import { MigrationReportModule } from "modules/migration-report/migration-report.module"
import { NotificationSubscriptionModule } from "modules/notification-subscription/notification-subscription.module"
import { SchoolGroupModule } from "modules/school-group/school-group.module"
import { schoolGroupFactory } from "modules/school-group/factories/school-group.factory"
import { SchoolModule } from "modules/school/school.module"
import { schoolFactory } from "modules/school/factories/school.factory"
import { SyncModule } from "modules/sync/sync.module"
import { AddressInfo } from "net"
import createTestApp from "test-utils/create-test-app"

/**
 * The invented data the recordings were made on, and are replayed on. The apps'
 * recorders send these ids and tokens, so a change here can mean recording
 * again: add rows rather than change them. Nothing may point to a real person or
 * a real school: this repository is public.
 */
const SCHOOL_ID = "11111111-1111-4111-8111-111111111111"
const CALENDAR_ID = "22222222-2222-4222-8222-222222222222"
const CALENDAR_TOKEN = "invented-token-of-a-school"
const OTHER_CALENDAR_ID = "33333333-3333-4333-8333-333333333333"
const OTHER_CALENDAR_TOKEN = "invented-token-without-school"

/** One more than the page the phone asks for, so that a second page exists. */
const NUMBER_OF_LOGS = 51
const NEWEST_LOG_ID = "44444444-4444-4444-8444-000000000000"

const day = new Date("2030-09-02T00:00:00.000Z")
const at = (time: string, days = 0) =>
  new Date(`${addDays(day, days).toISOString().slice(0, 10)}T${time}:00.000Z`)

const lesson = (uid: string, title: string, days = 0) => ({
  uid,
  title,
  location: "Salle Cumulus",
  startsAt: at("08:00", days),
  endsAt: at("10:00", days),
})

/** Fills an empty database. */
const seed = async () => {
  await schoolFactory().create({
    id: SCHOOL_ID,
    code: "nuages",
    name: "Institut des Nuages",
    seoUrl: "institut-des-nuages",
    siteUrl: "https://nuages.example.org",
    imageUrl: "/schools/nuages.png",
    imageUrlDark: "/schools/nuages-dark.png",
    intranetUrl: "https://intranet.nuages.example.org",
    assistant: "ade",
    fallbackAssistant: "generic",
  })
  await schoolGroupFactory()
    .associations({ school: { id: SCHOOL_ID } as never })
    .create({
      icalUrl: "https://nuages.example.org/ical",
      groups: [
        {
          text: "Licence Brume",
          value: "brume",
          children: [{ text: "Groupe 1", value: "brume-1", children: [] }],
        },
      ],
    })

  await calendarFactory()
    .school(SCHOOL_ID)
    .create(
      {
        id: CALENDAR_ID,
        token: CALENDAR_TOKEN,
        name: "Licence Brume",
        url: "https://nuages.example.org/ical/brume.ics",
      },
      {
        transient: {
          events: [
            calendarEventFactory.build({
              ...lesson("lesson-full", "Physique des nuages"),
              description: "Apporter une blouse",
              type: EventType.CM,
              teachers: ["Enseignant invente"],
              tags: [eventTags.exam],
              fields: {
                canceled: false,
                shortDescription: "Blouse",
                subject: "Physique",
                groupColor: "#112233",
              },
            }),
            calendarEventFactory.build({
              ...lesson("lesson-bare", "Projet"),
              location: null,
              description: null,
              fields: null,
            }),
          ],
        },
      },
    )

  await calendarFactory().create({
    id: OTHER_CALENDAR_ID,
    token: OTHER_CALENDAR_TOKEN,
    name: "Atelier du soir",
    schoolName: "Ecole du Vent",
    url: "https://vent.example.org/ical/soir.ics",
  })

  const newest = new Date("2025-08-31T06:00:00.000Z")
  await calendarLogFactory()
    .calendar(CALENDAR_ID)
    .create(
      { id: NEWEST_LOG_ID, createdAt: newest, updatedAt: newest },
      {
        transient: {
          calendarChange: {
            oldItems: [lesson("gone", "Cours supprime")],
            newItems: [lesson("new", "Nouveau cours")],
            changedItems: [
              [
                lesson("moved", "Cours deplace"),
                lesson("moved", "Cours deplace", 1),
              ],
            ],
          },
        },
      },
    )
  await copyLog()
}

/** One statement, because this runs before each recording. */
const copyLog = () =>
  SharedDatabaseModule.getTestDataSource().query(
    `INSERT INTO "calendar_log" ("id", "calendarId", "calendarChange", "createdAt", "updatedAt")
     SELECT CAST('44444444-4444-4444-8444-' || lpad(CAST(age AS text), 12, '0') AS uuid),
            "calendarId", "calendarChange",
            "createdAt" - age * interval '1 day', "updatedAt" - age * interval '1 day'
     FROM "calendar_log", generate_series(1, $1) AS age`,
    [NUMBER_OF_LOGS - 1],
  )

/** Accounts are there, with a login server that does not answer. */
const stoppedLoginServer = {
  issuer: "http://127.0.0.1:9/realms/timecalendar",
  audience: "app",
  clients: ["app", "timecalendar-mobile"],
}

const fetchService: Pick<
  FetchService,
  "fetchEvents" | "getMinSyncIntervalMinutes"
> = {
  fetchEvents: () => Promise.resolve([fetcherCalendarEventFactory.build()]),
  getMinSyncIntervalMinutes: () => DEFAULT_MIN_SYNC_INTERVAL_MINUTES,
}

/**
 * The routes of the server over the invented data, on a free local port. Only
 * what would leave the machine is replaced: the download of a calendar and the
 * delivery of a message.
 */
export const openWorld = async () => {
  const app = await createTestApp(
    {
      imports: [
        AccountModule,
        CalendarLogModule,
        CalendarSyncModule,
        ClientConfigurationModule,
        ContactModule,
        ExportGuideModule,
        MigrationReportModule,
        NotificationSubscriptionModule,
        SchoolGroupModule,
        SchoolModule,
        SyncModule,
      ],
    },
    {
      overrides: [
        { provide: FetchService, useValue: fetchService },
        { provide: LOGIN_SERVER, useValue: stoppedLoginServer },
        {
          provide: FEEDBACK_PROVIDER_TOKEN,
          useValue: { name: "unconfigured", send: () => Promise.resolve() },
        },
      ],
    },
  )
  await app.listen(0, "127.0.0.1")
  const { port } = app.getHttpServer().address() as AddressInfo

  return { app, url: `http://127.0.0.1:${port}`, seed }
}
