/**
 * Deletes one calendar, for a person who asked support for it in writing. See
 * server/README.md. This is the only way to delete a chosen calendar: nothing
 * the server exposes over HTTP does it.
 *
 * It never prints the token, the id, the name or the school address of the
 * calendar.
 */

import { createInterface } from "node:readline/promises"
import { Writable } from "node:stream"
import { isUUID } from "class-validator"
import { dataSourceOptions } from "data-source"
import { Calendar } from "modules/calendar/models/calendar.entity"
import { AccountCalendar } from "modules/sync/calendars/models/account-calendar.entity"
import { DataSource, IsNull } from "typeorm"

const CONFIRMATION = "delete"

export type Terminal = {
  ask: (question: string) => Promise<string>
  /** Like `ask`, without showing what is typed. */
  askHidden: (question: string) => Promise<string>
  print: (line: string) => void
}

const day = (date: Date) => date.toISOString().slice(0, 10)

const HELD = "An account still holds this calendar. Nothing was deleted."

/**
 * Its classes, subjects, change log and notification links go with it, by the
 * foreign keys. An account may have taken the calendar since support read about
 * it. The lock comes first: a new link needs the calendar, so it waits, and the
 * second query, which begins later, sees each one that was made before.
 */
const deleteUnlessHeld = (dataSource: DataSource, id: string) =>
  dataSource.transaction("READ COMMITTED", async (manager) => {
    await manager.query(`SELECT 1 FROM "calendar" WHERE "id" = $1 FOR UPDATE`, [
      id,
    ])
    const [, deleted]: [unknown, number] = await manager.query(
      `DELETE FROM "calendar" c
       WHERE c."id" = $1 AND NOT EXISTS (
         SELECT 1 FROM "account_calendar" l
         WHERE l."calendarId" = c."id" AND l."deletedAt" IS NULL)`,
      [id],
    )
    return deleted === 1
  })

/** Returns whether a calendar was deleted. */
export const deleteCalendarOnRequest = async (
  dataSource: DataSource,
  { ask, askHidden, print }: Terminal,
): Promise<boolean> => {
  const repository = dataSource.getRepository(Calendar)

  // The contact form of the apps sends the id, never the token. Both show that
  // the person holds the calendar: the server gives an id only to who sent the
  // token.
  const key = (await askHidden("Token or id of the calendar: ")).trim()
  const matches = key
    ? await repository.find({
        select: { id: true, createdAt: true, lastAccessedAt: true },
        where: isUUID(key) ? [{ token: key }, { id: key }] : { token: key },
        take: 2,
      })
    : []
  if (matches.length === 0) {
    print("No calendar has this token or this id. Nothing was deleted.")
    return false
  }
  // No database rule makes a token unique.
  if (matches.length > 1) {
    print("Several calendars match. Nothing was deleted.")
    return false
  }
  const [calendar] = matches
  const isHeld = await dataSource
    .getRepository(AccountCalendar)
    .existsBy({ calendarId: calendar.id, deletedAt: IsNull() })
  if (isHeld) {
    print(HELD)
    return false
  }

  print(`Added on: ${day(calendar.createdAt)}`)
  print(
    `Last opened on: ${calendar.lastAccessedAt ? day(calendar.lastAccessedAt) : "never"}`,
  )
  print("Every device that still holds this calendar will lose it.")

  const answer = await ask(`Type "${CONFIRMATION}" to delete it for good: `)
  if (answer.trim() !== CONFIRMATION) {
    print("Nothing was deleted.")
    return false
  }

  if (!(await deleteUnlessHeld(dataSource, calendar.id))) {
    print(HELD)
    return false
  }
  print("The calendar is deleted.")
  return true
}

const main = async () => {
  if (!process.stdin.isTTY) {
    throw new Error("Run this command in a terminal: it asks two questions.")
  }
  // Without logging: what was typed is a parameter of the first query.
  const dataSource = await new DataSource({
    ...dataSourceOptions,
    logging: false,
  }).initialize()
  let hidden = false
  const readline = createInterface({
    input: process.stdin,
    // Readline writes each typed character here.
    output: new Writable({
      write(chunk: Buffer, _encoding, done) {
        if (!hidden) process.stdout.write(chunk)
        done()
      },
    }),
    terminal: true,
    // The arrow keys must not bring the token back in the second question.
    historySize: 0,
  })
  try {
    const deleted = await deleteCalendarOnRequest(dataSource, {
      ask: (question) => readline.question(question),
      askHidden: async (question) => {
        process.stdout.write(question)
        hidden = true
        try {
          return await readline.question("")
        } finally {
          hidden = false
          process.stdout.write("\n")
        }
      },
      print: (line) => console.log(line),
    })
    if (!deleted) process.exitCode = 1
  } finally {
    readline.close()
    await dataSource.destroy()
  }
}

if (require.main === module) {
  main().catch((error: unknown) => {
    // The message only: a database error also carries the query's parameters,
    // what was typed among them.
    console.error(error instanceof Error ? error.message : "Unknown error")
    process.exitCode = 1
  })
}
