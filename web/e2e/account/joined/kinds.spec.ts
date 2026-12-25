import type { Page } from "@playwright/test"
import { expect, test } from "../bench/bench"
import {
  addTask,
  createEvent,
  examTile,
  expectHidden,
  expectTask,
  hideClass,
  importCalendar,
  markSubjectAsExam,
  MATHS,
  PHYSICS,
  renameEvent,
  renameSubject,
  tile,
} from "../bench/calendar"
import { joinAndAdd, joinEmpty } from "../bench/joined"

// Calendars, events, tasks, names and colours, marks: what a student does in one
// browser is in the other one.

const ENGLISH = "Anglais TD"
const PROGRAMMING = "Programmation TP"

test("the five kinds go from one browser to the other, and back", async ({
  page,
  laptop,
  site,
  student,
}) => {
  await importCalendar(page, site.server.feed("kinds").url)
  await createEvent(page, "Révisions")
  await addTask(page, MATHS, "Finir l’exercice 4")
  await renameSubject(page, PHYSICS, { to: "Physique", color: "Vert" })
  await hideClass(page, ENGLISH)
  await markSubjectAsExam(page, PROGRAMMING)
  await expectHidden(page, 1)
  await joinAndAdd(page, student.email)

  await joinEmpty(laptop, student.email)
  await expect(tile(laptop, "Révisions")).toBeVisible()
  await expect(tile(laptop, "Physique")).toBeVisible()
  await expectTask(laptop, MATHS, "Finir l’exercice 4")
  await expectHidden(laptop, 1)
  await expect(examTile(laptop, PROGRAMMING)).toBeVisible()

  // Back, after the first browser has everything.
  await renameEvent(laptop, "Révisions", "Révisions de physique")
  await addTask(laptop, MATHS, "Apporter les fiches")
  await renameSubject(laptop, MATHS, { to: "Maths", color: "Rouge" })
  await hideClass(laptop, "Physique")
  await laptop
    .getByRole("button", { name: "Options de Mon emploi du temps" })
    .click()
  await laptop.getByRole("menuitem", { name: "Renommer" }).click()
  await laptop.getByRole("textbox").fill("L3 Info")
  await laptop.keyboard.press("Enter")
  const nameIn = (one: Page) =>
    one.getByRole("complementary").getByText("L3 Info")
  await expect(nameIn(laptop)).toBeVisible()

  await expect(async () => {
    await page.reload()
    await expect(nameIn(page)).toBeVisible({ timeout: 3000 })
    await expect(tile(page, "Maths")).toBeVisible({ timeout: 1000 })
  }).toPass()
  await expect(tile(page, "Révisions de physique")).toBeVisible()
  await expect(tile(page, "Révisions")).toBeHidden()
  await expectTask(page, "Maths", "Apporter les fiches")
  await expectHidden(page, 2)
})
