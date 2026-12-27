import type { Page } from "@playwright/test"
import { expect, test } from "../bench/bench"
import { schoolClass, styleSubject } from "../bench/content"
import {
  accountSheet,
  answer,
  expectStored,
  finishJoining,
  hasChanges,
  openAccountSheet,
  signInHere,
} from "../bench/joined"

// What a browser holds after years. The numbers are the cases of
// docs/projects/cloud-sync/edge-cases.md.

/** Opens the calendar with what the old version of the website kept. */
const openWith = async (page: Page, block: object) => {
  await page.goto("/robots.txt")
  await page.evaluate((text) => {
    window.localStorage.setItem("tc_web_workspace_v1", text)
  }, JSON.stringify(block))
  await page.goto("/app")
}

test("14: thousands of items go in parts, each once", async ({
  page,
  site,
  student,
  phone,
}) => {
  const COUNT = 3000
  const subjects = Array.from({ length: COUNT }, (_, index) => {
    const rawTitle = `Matière ${index}`
    const key = schoolClass(rawTitle, "").titleKey
    return [key, { rawTitle, note: `${index} `.padEnd(500, "note ") }]
  })
  const from = site.server.way.passed("POST /v1/sync").length
  await openWith(page, { subjects: Object.fromEntries(subjects) as object })
  await signInHere(page, student.email, { stays: true })
  await answer(page, "Ajouter à mon compte")
  await finishJoining(page)
  const count = async () => (await phone.read()).of("subject").length
  await expect.poll(count, { timeout: 30_000 }).toBe(COUNT)
  const parts = site.server.way
    .passed("POST /v1/sync")
    .slice(from)
    .filter(({ body }) => hasChanges(body))
  expect(parts.length).toBeGreaterThan(1)
  expect(parts.map(({ status }) => status)).toEqual(parts.map(() => 200))
})

test("15: past 30 calendars the account refuses one, which stays here and is told", async ({
  page,
  site,
  student,
  phone,
}) => {
  const LIMIT = 30
  const made = await Promise.all(
    Array.from({ length: LIMIT + 1 }, (_, index) =>
      phone.importCalendar(
        site.server.feed(`limit-${index}`).url,
        `Groupe ${index}`,
      ),
    ),
  )
  const [first, ...rest] = made
  await phone.edit(first!, styleSubject("Physique TD", { title: "Physique" }))
  await openWith(page, {
    calendars: rest.map(({ calendar, fields, record }) => ({
      id: record,
      token: calendar?.token,
      name: fields["name"],
      color: "#2563EB",
      visible: true,
    })),
  })
  await signInHere(page, student.email, { stays: true })
  await answer(page, "Ajouter à mon compte")
  await finishJoining(page)
  await expect
    .poll(async () => (await phone.read()).of("calendar").length)
    .toBe(LIMIT)
  await openAccountSheet(page)
  await expect(accountSheet(page)).toContainText(
    "1 élément n’est pas synchronisé",
  )
  for (const { fields } of made)
    await expectStored(page, fields["name"] as string)
})
