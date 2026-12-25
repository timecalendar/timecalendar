import { randomUUID } from "node:crypto"
import type { AnyChange } from "@timecalendar/client-core/sync"
import { expect, test } from "./bench/bench"
import {
  markClass,
  newEvent,
  newTask,
  schoolClass,
  styleSubject,
} from "./bench/content"
import { type Phone, startPhone } from "./bench/phone"
import type { Site } from "./bench/website"

// Two phones of one student and our real server: the engine of the apps, without
// a page. It says what the server does, for the tests of the website.

const PHYSICS = schoolClass("Physique TD", "2027-01-12T09:00:00Z")

/** Another phone of the same student, that has joined. */
const secondPhone = async (site: Site, email: string) => {
  const phone = await startPhone(site, email)
  await phone.join()
  return phone
}

/** A request as the engine writes it, with these changes. */
const requestOf = async (phone: Phone, changes: readonly AnyChange[]) => {
  const { memory } = await phone.storage.read([])
  if (!memory) throw new Error("This phone has not joined")
  const { account, epoch, position, format } = memory
  const sentAt = new Date().toISOString()
  return { account, epoch, position, format, sentAt, changes }
}

test("the five kinds go from one phone to the other, and an edit comes back", async ({
  site,
  student,
  phone,
}) => {
  const other = await secondPhone(site, student.email)
  const calendar = await phone.importCalendar(
    site.server.feed("devices").url,
    "L3 Info",
  )
  const event = newEvent("Révisions", "2027-01-11T14:00:00Z")
  const edits = [
    calendar,
    event,
    newTask("Finir l’exercice 4", { class: PHYSICS }),
    newTask("Apporter les fiches", { personalEvent: event.record }),
    styleSubject("Physique TD", { title: "Physique", color: "#DC2626" }),
    markClass(PHYSICS, { exam: "yes" }),
  ]
  await phone.edit(...edits)

  const { records, queue } = await other.read()
  expect(queue).toEqual([])
  expect(records).toHaveLength(edits.length)
  for (const { kind, record, fields } of edits)
    expect(records).toContainEqual(
      expect.objectContaining({ kind, record, fields }),
    )

  const { record } = event
  await other.edit(
    {
      do: "change",
      kind: "personalEvent",
      record,
      fields: { title: "Révisions de physique" },
    },
    { do: "delete", kind: "calendar", record: calendar.record },
  )
  const back = await phone.read()
  expect(back.of("calendar")).toEqual([])
  expect(back.of("personalEvent")).toMatchObject([
    { record, fields: { title: "Révisions de physique" } },
  ])
})

test("the same change sent twice counts once", async ({ site, phone }) => {
  const { record, fields } = newEvent("Révisions", "2027-01-11T14:00:00Z")
  const request = await requestOf(phone, [
    {
      id: randomUUID(),
      kind: "personalEvent",
      record,
      at: new Date().toISOString(),
      seen: 0,
      set: fields,
    },
  ])
  const first = await phone.send(request)
  const account = await phone.idOfAccount()
  const stored = await site.server.recordsOf(account)
  expect(stored).toHaveLength(1)

  // Twice more, at the same moment.
  const again = await Promise.all([phone.send(request), phone.send(request)])
  for (const answer of [first, ...again])
    expect(answer).toMatchObject({
      status: "ok",
      answer: {
        results: [{ status: "ok", version: Number(stored[0]?.version) }],
      },
    })
  expect(await site.server.recordsOf(account)).toEqual(stored)
})

test("an edit whose answer was lost goes again, and counts once", async ({
  site,
  student,
  phone,
}) => {
  const other = await secondPhone(site, student.email)
  site.server.way.next("POST /v1/sync", "answerLost")
  await phone.edit(newTask("Finir l’exercice 4", { class: PHYSICS }))
  expect(phone.client.getState()).toMatchObject({ waiting: 1 })
  // Our server has it already.
  expect((await other.read()).of("task")).toHaveLength(1)

  await phone.client.syncNow()
  expect(phone.client.getState()).toMatchObject({
    status: "upToDate",
    waiting: 0,
  })
  expect((await phone.read()).of("task")).toHaveLength(1)
  expect((await other.read()).of("task")).toHaveLength(1)
  expect(await site.server.recordsOf(await phone.idOfAccount())).toHaveLength(1)
})

test("an edit made during a pause waits, then goes", async ({
  site,
  student,
  phone,
}) => {
  const other = await secondPhone(site, student.email)
  await site.server.pause("account-sync")
  await phone.edit(newTask("Finir l’exercice 4", { class: PHYSICS }))
  expect(phone.client.getState()).toMatchObject({
    status: "paused",
    waiting: 1,
    lastError: "SYNC_PAUSED",
  })

  await site.server.resume()
  await phone.client.syncNow()
  expect(phone.client.getState()).toMatchObject({ status: "upToDate" })
  expect((await other.read()).of("task")).toHaveLength(1)
})

test("a pause of new accounts creates none, and says so", async ({
  site,
  student,
}) => {
  await site.server.pause("account-creation")
  const phone = await startPhone(site, student.email)
  const step = await phone.client.beginJoin({
    person: phone.person,
    method: "email",
    address: student.email,
  })
  const last = step.step === "ask" ? await phone.client.answerJoin("add") : step
  expect(last).toEqual({ step: "failed", reason: "newAccountsPaused" })
  expect(await phone.idOfAccount()).toBeNull()
})

test("too many requests: the edit waits as long as our server says", async ({
  site,
  student,
  phone,
}) => {
  const other = await secondPhone(site, student.email)
  const empty = await requestOf(phone, [])
  const answers = await Promise.all(
    Array.from({ length: 61 }, () => phone.send(empty)),
  )
  expect(answers).toContainEqual({
    status: "error",
    code: "TOO_MANY_REQUESTS",
    retryAfter: expect.any(Number),
  })

  const run = await phone.edit(
    newTask("Finir l’exercice 4", { class: PHYSICS }),
  )
  const seconds = answers.flatMap((one) =>
    one.status === "error" ? (one.retryAfter ?? []) : [],
  )
  // The engine adds a few seconds of its own. Our server counts a minute.
  expect(run.retryAfterMs).toBeGreaterThan((Math.min(...seconds) - 5) * 1000)
  expect(phone.client.getState()).toMatchObject({
    waiting: 1,
    lastError: "TOO_MANY_REQUESTS",
  })

  await site.server.forgetRequests()
  await phone.client.syncNow()
  expect(phone.client.getState()).toMatchObject({ status: "upToDate" })
  expect((await other.read()).of("task")).toHaveLength(1)
})

test("an account deleted on one phone is gone for the other", async ({
  site,
  student,
  phone,
}) => {
  const other = await secondPhone(site, student.email)
  await phone.edit(newTask("Finir l’exercice 4", { class: PHYSICS }))
  await other.read()
  const account = await phone.idOfAccount()
  expect(await site.server.recordsOf(account)).toHaveLength(1)

  expect(await phone.deleteAccount()).toMatchObject({ status: "ok" })
  expect(await site.server.recordsOf(account)).toEqual([])
  await other.edit(newTask("Trop tard", { class: PHYSICS }))
  expect(other.client.getState()).toMatchObject({
    status: "accountDeleted",
    isDataKept: true,
  })
  expect(await site.server.recordsOf(account)).toEqual([])
})

test("no student reads or writes in the account of another", async ({
  site,
  phone,
}) => {
  await phone.edit(newTask("Finir l’exercice 4", { class: PHYSICS }))
  const { email } = await site.newStudent()
  const stranger = await secondPhone(site, email)
  expect((await stranger.read()).records).toEqual([])

  const { memory } = await phone.storage.read([])
  const account = memory?.account ?? ""
  const { record, fields } = newTask("Pas à moi", { class: PHYSICS })
  const request = await requestOf(stranger, [
    {
      id: randomUUID(),
      kind: "task",
      record,
      at: new Date().toISOString(),
      seen: 0,
      set: fields,
    },
  ])
  const answer = await stranger.send({ ...request, account })
  expect(answer).toMatchObject({ status: "error", code: "OTHER_ACCOUNT" })
  expect(await site.server.recordsOf(account)).toHaveLength(1)
})
