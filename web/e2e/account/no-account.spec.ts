import {
  addTask,
  createEvent,
  expectTask,
  importCalendar,
  MATHS,
  PHYSICS,
  tile,
} from "./bench/calendar"
import { expect, test } from "./bench/bench"

// The calendar without an account, with our real server behind it.

test("imports a school link, keeps what the student adds, and follows the school", async ({
  page,
  site,
}, { testId }) => {
  const before = site.server.way.passed().length
  const feed = site.server.feed(`no-account-${testId.slice(-20)}`)
  await importCalendar(page, feed.url)
  await addTask(page, MATHS, "Finir l’exercice 4")
  await createEvent(page, "Révisions")

  await page.reload()
  await expect(tile(page, "Révisions")).toBeVisible()
  await expectTask(page, MATHS, "Finir l’exercice 4")

  // The school changes the name of a class of next week.
  await feed.publish("renamed")
  await page.getByRole("button", { name: /^Actualis/ }).click()
  await page.getByRole("button", { name: "Période suivante" }).click()
  await expect(tile(page, "Travaux dirigés de physique")).toBeVisible()
  await expect(tile(page, PHYSICS)).toBeHidden()
  // Nothing of an account was asked or sent.
  const paths = site.server.way
    .passed()
    .slice(before)
    .map(({ path }) => path)
  expect(paths.filter((path) => /^\/v1\/(account|sync$)/.test(path))).toEqual(
    [],
  )
})
