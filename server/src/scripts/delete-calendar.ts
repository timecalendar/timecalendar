/**
 * Deletes one calendar, for a person who asked support for it in writing. See
 * server/README.md. This is the only way to delete a chosen calendar: nothing
 * the server exposes over HTTP does it.
 *
 * It never prints the token, the id, the name or the school address of the
 * calendar.
 */

import { createInterface } from "node:readline/promises"
import { isUUID } from "class-validator"
import { dataSourceOptions } from "data-source"
import { Calendar } from "modules/calendar/models/calendar.entity"
import { DataSource } from "typeorm"

const CONFIRMATION = "delete"

export type Terminal = {
  ask: (question: string) => Promise<string>
  print: (line: string) => void
}

const day = (date: Date) => date.toISOString().slice(0, 10)

/** Returns whether a calendar was deleted. */
export const deleteCalendarOnRequest = async (
  dataSource: DataSource,
  { ask, print }: Terminal,
): Promise<boolean> => {
  const repository = dataSource.getRepository(Calendar)

  // The contact form of the apps sends the id, never the token. Both show that
  // the person holds the calendar: the server gives an id only to who sent the
  // token.
  const key = (await ask("Token or id of the calendar: ")).trim()
  const calendar = key
    ? await repository.findOne({
        select: { id: true, createdAt: true, lastAccessedAt: true },
        where: isUUID(key) ? [{ token: key }, { id: key }] : { token: key },
      })
    : null
  if (!calendar) {
    print("No calendar has this token or this id. Nothing was deleted.")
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

  // Its classes, subjects, change log and notification links go with it, by the
  // foreign keys.
  await repository.delete({ id: calendar.id })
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
  const readline = createInterface({
    input: process.stdin,
    output: process.stdout,
  })
  try {
    const deleted = await deleteCalendarOnRequest(dataSource, {
      ask: (question) => readline.question(question),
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
