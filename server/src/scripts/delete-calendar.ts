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
import { isISO8601, isUUID } from "class-validator"
import { dataSourceOptions } from "data-source"
import { Calendar } from "modules/calendar/models/calendar.entity"
import { AccountCalendar } from "modules/sync/calendars/models/account-calendar.entity"
import { DataSource, Repository } from "typeorm"

const CONFIRMATION = "delete"

export type Terminal = {
  ask: (question: string) => Promise<string>
  /** Like `ask`, without showing what is typed. */
  askHidden: (question: string) => Promise<string>
  print: (line: string) => void
}

const day = (date: Date) => date.toISOString().slice(0, 10)

const isLink = (key: string) => /^(https?|webcal):/iu.test(key)
const asHttps = (link: string) => link.replace(/^webcal:/iu, "https:")

/**
 * A whole class can add the same link, each student with a calendar of their
 * own. So the link is not enough: the day the person stopped must match too,
 * and a calendar that an account still holds is somebody else's.
 */
const findByLink = (
  repository: Repository<Calendar>,
  link: string,
  lastDay: string,
) =>
  repository
    .createQueryBuilder("calendar")
    .select(["calendar.id", "calendar.createdAt", "calendar.lastAccessedAt"])
    .where(`regexp_replace(calendar.url, '^webcal:', 'https:', 'i') = :link`, {
      link: asHttps(link),
    })
    .andWhere(`calendar."lastAccessedAt" >= CAST(:lastDay AS date)`, {
      lastDay,
    })
    .andWhere(`calendar."lastAccessedAt" < CAST(:lastDay AS date) + 1`)
    .andWhere(
      (query) =>
        `NOT EXISTS ${query
          .subQuery()
          .select("1")
          .from(AccountCalendar, "held")
          .where(`held."calendarId" = calendar.id`)
          .getQuery()}`,
    )
    .take(2)
    .getMany()

const findByKey = (repository: Repository<Calendar>, key: string) =>
  repository.find({
    select: { id: true, createdAt: true, lastAccessedAt: true },
    where: isUUID(key) ? [{ token: key }, { id: key }] : { token: key },
    take: 2,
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
  const key = (await askHidden("Token, id or link of the calendar: ")).trim()
  let matches: Calendar[] = []
  if (isLink(key)) {
    const lastDay = (
      await ask("Day the person last used it (YYYY-MM-DD): ")
    ).trim()
    if (!isISO8601(lastDay, { strict: true }) || lastDay.length !== 10) {
      print("This is not a day. Nothing was deleted.")
      return false
    }
    matches = await findByLink(repository, key, lastDay)
  } else if (key) {
    matches = await findByKey(repository, key)
  }
  if (matches.length === 0) {
    print("No calendar matches. Nothing was deleted.")
    return false
  }
  // No database rule makes a token unique, and classmates share a link.
  if (matches.length > 1) {
    print("Several calendars match. Nothing was deleted.")
    return false
  }
  const [calendar] = matches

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
    throw new Error("Run this command in a terminal: it asks questions.")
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
    // The arrow keys must not bring the token back in the next question.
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
