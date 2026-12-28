/** @jest-environment ./jest/node-environment.js */
import type {
  EventFormValues,
  SeriesAnswer,
  SeriesEdit,
  SeriesRequest,
} from "@timecalendar/client-core/events"
import { getDerivedId } from "@timecalendar/client-core/sync/engine"
import { createRequire } from "node:module"
import path from "node:path"

import { newId } from "@/db"
import { eventKey } from "@/features/calendar/data/event-date"
import { setClassExam } from "@/features/class-marks/data"
import { addTask, readTasks } from "@/features/event-checklists/data"
import {
  askSeries,
  create,
  editSeries,
  ofSeenDate,
  readPersonalEventRowsInRange,
} from "@/features/personal-events/data"

import {
  join,
  newPhone,
  type Phone,
  runSql,
  signInAs,
  until,
  untilSent,
  untilStatus,
} from "./phones"

/**
 * A phone and a browser of one student, on one account. Each one has a series of its own,
 * with a changed date, a removed date, a date with a task and an exam mark, and another
 * title from one date on. Both also have the same swimming lesson, typed on each side.
 *
 * The phone is the app without its screens (`phones.ts`). The browser is a real one, on the
 * website of `pnpm worker up`: its edits go through the store of its pages, and its dates
 * are read on the screen, in the agenda. `WEB_URL` is the "(browser)" address. With `TRACES`,
 * a folder, each test leaves there the Playwright trace of its browser. The nightly run of
 * `ci-mobile-e2e.yml` keeps them when a test fails.
 *
 *     WEB_URL=<website> API_URL=<backend> DATABASE_URL=<its database> pnpm exec jest --config tools/two-phones/jest.config.js --runInBand tools/two-phones/phone-and-browser.e2e-spec.ts
 */

const WEB_URL = process.env.WEB_URL ?? ""
const TRACES = process.env.TRACES ?? ""
/** Of every student that `tokens.mjs` makes. */
const PASSWORD = "timecalendar-local"
/** The one of the phone and of the browser, so the one that their forms show. */
const ZONE = "UTC"

// ---------- the dates ----------

const DAY_MS = 86_400_000
/** Two Mondays from now: every date is to come. */
const MONDAY = (() => {
  const today = Math.floor(Date.now() / DAY_MS)
  // 1 January 1970 was a Thursday.
  return (today - ((today + 3) % 7) + 14) * DAY_MS
})()
const WEEKS = 6
/** A day by its week and its place in it, and an hour in UTC. */
const at = (week: number, weekday: number, hour: number) =>
  new Date(MONDAY + (week * 7 + weekday) * DAY_MS + hour * 3_600_000)
const dayOf = (date: Date) => date.toISOString().slice(0, 10)

// ---------- what a student does, on either side ----------

/** What the apps give to do it. */
type Hands = {
  create: (values: EventFormValues) => Promise<string>
  edit: (request: SeriesRequest, answer: SeriesAnswer) => Promise<unknown>
  addTask: (seen: Seen, text: string) => Promise<unknown>
  markExam: (seen: Seen) => Promise<unknown>
}
type Seen = Omit<SeriesRequest, "edit">

const formOf = (title: string, startsAt: Date): EventFormValues => ({
  title,
  startsAt,
  endsAt: new Date(startsAt.getTime() + 5_400_000),
  color: "#E91E63",
  location: "",
  description: "",
})

/** Every week from this date, for so many weeks. Gives how to name one of its dates. */
async function repeat(hands: Hands, title: string, first: Date, weeks: number) {
  const event = await hands.create(formOf(title, first))
  const form = formOf(title, first)
  await hands.edit(
    {
      event,
      isOnce: true,
      shownAt: first,
      name: null,
      edit: {
        do: "change",
        form: { opened: form, saved: form, zone: ZONE },
        repeat: { every: 1, unit: "week", times: weeks, zone: ZONE },
      },
    },
    "all",
  )
  const on = (week: number): Seen => {
    const shownAt = new Date(first.getTime() + week * 7 * DAY_MS)
    const name = { event, day: dayOf(shownAt) }
    return { event, isOnce: false, shownAt, name }
  }
  return on
}

/** The same date once it is an event of its own, as a screen follows it. */
const ownOf = (seen: Seen): Seen => ({
  ...seen,
  event: getDerivedId("changedDate", seen.event, dayOf(seen.shownAt)),
  isOnce: true,
})

const change = (title: string, seen: Seen, changed: object): SeriesEdit => {
  const opened = formOf(title, seen.shownAt)
  const saved = { ...opened, ...changed }
  return { do: "change", form: { opened, saved, zone: ZONE } }
}

/** The series that only this side has. */
async function typeOwnSeries(hands: Hands, title: string, first: Date) {
  const on = await repeat(hands, title, first, WEEKS)
  const later = new Date(on(1).shownAt.getTime() + 3_600_000)
  await hands.edit(
    {
      ...on(1),
      edit: change(title, on(1), {
        startsAt: later,
        endsAt: new Date(later.getTime() + 5_400_000),
      }),
    },
    "this",
  )
  await hands.edit({ ...on(2), edit: { do: "delete" } }, "this")
  await hands.addTask(on(3), `Tenue de ${title}`)
  await hands.markExam(ownOf(on(3)))
  await hands.edit(
    { ...on(4), edit: change(title, on(4), { title: `${title} 2` }) },
    "following",
  )
}

const LESSON = at(0, 2, 15)
/** The one that both sides have, with one date removed and one task. */
async function typeLesson(hands: Hands, removed: number, task: string) {
  const on = await repeat(hands, "Natation", LESSON, 4)
  await hands.edit({ ...on(removed), edit: { do: "delete" } }, "this")
  await hands.addTask(on(3), task)
}

/** One date removed, then the whole series, before there is an account. */
async function typeAndDeleteSeries(hands: Hands, title: string) {
  const on = await repeat(hands, title, at(0, 4, 12), 4)
  await hands.edit({ ...on(1), edit: { do: "delete" } }, "this")
  await hands.edit({ ...on(0), edit: { do: "delete" } }, "all")
}

/** The removed dates of the account whose event is nowhere in it. */
const lonelyDates = (subject: string) =>
  runSql(`WITH mine AS (
      SELECT r.* FROM sync_record r JOIN account a ON a.id = r."accountId"
      WHERE a.subject = '${subject}'
    )
    SELECT fields->'date'->>'day' FROM mine mark
    WHERE kind = 'dateMark' AND "deletedAt" IS NULL AND NOT EXISTS (
      SELECT FROM mine WHERE kind = 'personalEvent'
      AND "recordId"::text = mark.fields->'date'->>'event'
    )`)
    .trim()
    .split("\n")
    .filter(Boolean)

const onPhone: Hands = {
  create: async (values) => {
    const uid = newId()
    const { title, color, startsAt, endsAt } = values
    await create({
      uid,
      title,
      color,
      startsAt,
      endsAt,
      exportedAt: new Date(),
      location: undefined,
      description: undefined,
    })
    return uid
  },
  edit: (request, answer) => {
    const asked = askSeries(request, ZONE)
    if (asked.status !== "asked") throw new Error(`The phone: ${asked.status}`)
    const { question } = asked.asked
    // Like the screen: with nothing to choose, the question has the answer.
    const said = question.ask === "choose" ? answer : question.answer
    const { status } = editSeries(request, asked.asked, said, ZONE)
    if (status !== "saved") throw new Error(`The phone: ${status}`)
    return Promise.resolve()
  },
  addTask: (seen, text) =>
    Promise.resolve(addTask({ ...ofSeenDate(seen), zone: ZONE }, text)),
  markExam: (seen) =>
    Promise.resolve(
      setClassExam({ ...ofSeenDate(seen), zone: ZONE }, "forced"),
    ),
}

// ---------- the browser ----------

type Locator = {
  click: () => Promise<void>
  fill: (text: string) => Promise<void>
  press: (key: string) => Promise<void>
  check: () => Promise<void>
  waitFor: (options?: { state: "hidden" }) => Promise<void>
  first: () => Locator
}
type Role = (role: string, options?: { name: string | RegExp }) => Locator
/** The part of Playwright that is used here: `web/` has it, the app does not. */
type Page = {
  goto: (url: string) => Promise<unknown>
  reload: () => Promise<unknown>
  evaluate: <T>(script: string) => Promise<T>
  getByRole: Role
  getByText: (text: string | RegExp) => Locator
  locator: (selector: string) => Locator
  screenshot: (options: { path: string }) => Promise<unknown>
  context: () => {
    tracing: {
      start: (options: Record<string, boolean>) => Promise<void>
      stop: (options: { path: string }) => Promise<void>
    }
  }
  close: () => Promise<void>
}
type Browser = {
  newPage: (options: Record<string, unknown>) => Promise<Page>
  close: () => Promise<void>
}

const { chromium } = createRequire(
  path.join(__dirname, "../../../web/package.json"),
)("@playwright/test") as { chromium: { launch: () => Promise<Browser> } }

let browser: Browser
beforeAll(async () => {
  if (!WEB_URL) throw new Error("WEB_URL is missing")
  browser = await chromium.launch()
}, 60_000)
afterAll(async () => {
  await browser.close()
})

let closePage = () => Promise.resolve()
/** A page of its own, in French, with its trace. */
async function newPage(name: string): Promise<Page> {
  const page = await browser.newPage({ locale: "fr-FR", timezoneId: ZONE })
  const { tracing } = page.context()
  if (TRACES) await tracing.start({ screenshots: true, snapshots: true })
  closePage = async () => {
    if (TRACES) await tracing.stop({ path: path.join(TRACES, `${name}.zip`) })
    await page.close()
  }
  return page
}
// Not at the end of the test: one that takes too long never comes to it.
afterEach(() => closePage(), 60_000)

const STORE = "/src/modules/calendar/store/calendarStore.ts"

/**
 * Does this in the page, with the actions of the calendar that it shows. JSON has no dates:
 * the page makes them again.
 */
const inPage = async (page: Page, what: string, ...values: unknown[]) => {
  const text = JSON.stringify(JSON.stringify(values))
  const saved = await page.evaluate<string>(
    `import("${STORE}").then(async ({ workspaceActions: actions }) => {
      const isMoment = (value) => /^\\d{4}-\\d\\d-\\d\\dT[\\d:.]+Z$/.test(value)
      const values = JSON.parse(${text}, (_, value) =>
        typeof value === "string" && isMoment(value) ? new Date(value) : value)
      return JSON.stringify(await (${what})(...values))
    })`,
  )
  const answer = JSON.parse(saved) as { value?: unknown; status?: string }
  if (!answer) throw new Error(`The browser did not save: ${what}`)
  return answer
}

const ASK_AND_EDIT = `async (request, answer) => {
  const { value: asked } = await actions.askSeries(request)
  if (!asked) return { status: "nothing to ask" }
  const { question } = asked
  const said = question.ask === "choose" ? answer : question.answer
  return actions.editSeries(request, asked, said)
}`

const inBrowser = (page: Page): Hands => {
  const edit: Hands["edit"] = async (request, answer) => {
    const { status } = await inPage(page, ASK_AND_EDIT, request, answer)
    if (status !== "saved")
      throw new Error(`The browser, ${request.edit.do}: ${status}`)
  }
  return {
    create: async ({ title, color, startsAt, endsAt }) => {
      const time = { startsAt, endsAt }
      const fields = { title, color, time, location: null, description: null }
      const { value } = await inPage(page, "actions.addPersonalEvent", fields)
      return String(value)
    },
    edit,
    addTask: (seen, text) =>
      inPage(page, "actions.addTask", { personalId: seen.event }, text, seen),
    markExam: (seen) =>
      edit({ ...seen, edit: { do: "own", exam: "yes" } }, "this"),
  }
}

/** Until the calendar of the student is on the page. */
const openCalendar = async (page: Page) => {
  await page.goto(`${WEB_URL}/app`)
  await page.getByRole("button", { name: "Menu" }).waitFor()
}

/** Through the pages of the website and of the login server, with [Rester connecté]. */
async function joinFromBrowser(page: Page, email: string) {
  await page.getByRole("button", { name: "Menu" }).click()
  await page.getByRole("menuitem", { name: /^Compte et synchro/ }).click()
  await page.getByRole("checkbox", { name: /^Rester/ }).check()
  await page.getByRole("link", { name: /par e-mail/ }).click()
  await page.locator("input[name=username]").fill(email)
  await page.locator("input[name=password]").fill(PASSWORD)
  await page.locator("input[name=password]").press("Enter")
  await page.getByRole("button", { name: "Ajouter à mon compte" }).click()
  await page.getByText(/^Vos calendriers et vos modifications sont/).waitFor()
  await page.getByRole("button", { name: "Terminé" }).click()
  await page.getByRole("dialog").waitFor({ state: "hidden" })
}

// ---------- what a student reads ----------

/** The day and hours, the title, and the exam and the tasks when there are. */
const lineOf = (date: {
  day: string
  hours: string
  title: string
  isExam: boolean
  tasks: readonly string[]
}) =>
  [
    `${date.day} ${date.hours} ${date.title}`,
    ...(date.isExam ? ["exam"] : []),
    ...[...date.tasks].sort(),
  ].join(" | ")

const hourOf = (iso: string) => iso.slice(11, 16)

/** The dates as the calendar of the phone draws them. */
function readPhone(): string[] {
  const { byDate } = readTasks()
  const range = { from: at(0, 0, 0), to: at(WEEKS + 1, 0, 0) }
  return readPersonalEventRowsInRange(range).map(
    ({ uid, day, startsAt, endsAt, title, exam }) =>
      lineOf({
        day: startsAt.slice(0, 10),
        hours: `${hourOf(startsAt)}-${hourOf(endsAt)}`,
        title,
        isExam: exam === "forced",
        tasks: (byDate.get(eventKey({ uid, day })) ?? []).map(
          ({ item }) => item.content,
        ),
      }),
  )
}

type Card = { start: string; end: string; title: string; isExam: boolean }

/** The agenda of each week, on the screen. A date with tasks is opened to read them. */
async function readBrowser(page: Page): Promise<string[]> {
  await openCalendar(page)
  await page.getByText("Agenda").first().click()
  const next = page.getByRole("button", { name: "Période suivante" })
  const lines: string[] = []
  const thisMonday = MONDAY - 14 * DAY_MS
  for (let week = 0; week < WEEKS + 3; week += 1) {
    const days = Array.from({ length: 7 }, (_, rank) => {
      const date = new Date(thisMonday + (week * 7 + rank) * DAY_MS)
      return dayOf(date)
    })
    for (const day of days) {
      const section = `section[aria-label^="${headingOf(day)}"]`
      const cards = await page.evaluate<(Card & { tasks: number })[]>(
        `[...document.querySelectorAll('${section} button')].map((card) => {
          const of = (part) => card.querySelector(".tc-agenda-" + part)?.textContent
          return {
            start: of("time"),
            end: of("time + .tc-agenda-secondary"),
            title: of("title"),
            isExam: card.textContent.includes("Examen"),
            tasks: Number(/sur (\\d+)/.exec(card.textContent)?.[1] ?? 0),
          }
        })`,
      )
      for (const [rank, { start, end, tasks, ...card }] of cards.entries())
        lines.push(
          lineOf({
            ...card,
            day,
            hours: `${start}-${end}`,
            tasks: tasks ? await readTasksOf(page, section, rank) : [],
          }),
        )
    }
    await next.click()
  }
  return lines
}

/** "Lundi 4 janvier": the year follows it when it is another one. */
const headingOf = (day: string) => {
  const text = new Date(day).toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  })
  return text.charAt(0).toUpperCase() + text.slice(1)
}

async function readTasksOf(page: Page, section: string, rank: number) {
  await page.locator(`${section} button >> nth=${rank}`).click()
  const task = `[role=dialog] button[aria-label^="Modifier : "]`
  await page.locator(task).first().waitFor()
  const labels = await page.evaluate<string[]>(
    `[...document.querySelectorAll('${task}')].map((one) => one.ariaLabel)`,
  )
  await page.locator("body").press("Escape")
  await page.getByRole("dialog").waitFor({ state: "hidden" })
  return labels.map((label) => label.replace("Modifier : ", ""))
}

// ---------- the scripts ----------

/** The dates that a series of its own must leave: `typeOwnSeries`. */
const ownDates = (title: string, first: Date) => {
  const on = (week: number, hours = 0) =>
    new Date(first.getTime() + week * 7 * DAY_MS + hours * 3_600_000)
  const line = (
    startsAt: Date,
    isExam: boolean,
    tasks: string[],
    name = title,
  ) =>
    lineOf({
      day: dayOf(startsAt),
      hours: [startsAt, new Date(startsAt.getTime() + 5_400_000)]
        .map((one) => hourOf(one.toISOString()))
        .join("-"),
      title: name,
      isExam,
      tasks,
    })
  return [
    line(on(0), false, []),
    line(on(1, 1), false, []),
    line(on(3), true, [`Tenue de ${title}`]),
    line(on(4), false, [], `${title} 2`),
    line(on(5), false, [], `${title} 2`),
  ]
}

const [BASKET, PIANO] = [at(0, 0, 17), at(0, 1, 18)]
/** Nothing twice, and nothing lost. The lesson misses the date that each side removed. */
const ALL = [
  ...ownDates("Basket", BASKET),
  ...ownDates("Piano", PIANO),
  ...[0, 3].map((week) =>
    lineOf({
      day: dayOf(at(week, 2, 15)),
      hours: "15:00-16:30",
      title: "Natation",
      isExam: false,
      tasks: week === 3 ? ["Bonnet", "Lunettes"] : [],
    }),
  ),
].sort()

it.each(["phone", "browser"] as const)(
  "a phone and a browser show the same dates, the %s first in the account",
  async (first) => {
    const { email, subject } = signInAs()
    const phone: Phone = newPhone()
    const page = await newPage(`${first}-first`)
    await openCalendar(page)
    await typeOwnSeries(inBrowser(page), "Piano", PIANO)
    await typeLesson(inBrowser(page), 2, "Lunettes")
    await typeAndDeleteSeries(inBrowser(page), "Chorale")

    const joinPhone = () =>
      phone.use(async (app) => {
        await typeOwnSeries(onPhone, "Basket", BASKET)
        await typeLesson(onPhone, 1, "Bonnet")
        await typeAndDeleteSeries(onPhone, "Chant")
        await app.signIn(signInAs(email))
        await join(app, "add")
        await untilStatus(app, "upToDate")
        await untilSent()
      })
    const joinBrowser = () => joinFromBrowser(page, email)
    for (const joinAccount of first === "phone"
      ? [joinPhone, joinBrowser]
      : [joinBrowser, joinPhone])
      await joinAccount()

    let onThePhone: string[] = []
    await phone.use(async (app) => {
      await untilStatus(app, "upToDate")
      await app.account.client.syncNow()
      onThePhone = readPhone().sort()
    })
    expect(onThePhone).toEqual(ALL)
    // It reads the account after it opened: what the phone sent comes a moment later.
    let onTheScreen: string[] = []
    const isAllThere = async () => {
      onTheScreen = (await readBrowser(page)).sort()
      return onTheScreen.join() === ALL.join()
    }
    await until("the dates of the phone", isAllThere, 30_000).catch(() => {})
    expect(onTheScreen).toEqual(ALL)
    expect(lonelyDates(subject)).toEqual([])
  },
  300_000,
)
