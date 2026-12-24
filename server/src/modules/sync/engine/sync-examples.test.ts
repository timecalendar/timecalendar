import { SyncService } from "modules/sync/engine/sync.service"
import { SyncModule } from "modules/sync/sync.module"
import createTestModule from "test-utils/create-test-module"
import { type Exchange, readExchanges } from "test-utils/sync/sync-examples"
import { personOf, writeState } from "test-utils/sync/sync-state"
import { DataSource } from "typeorm"

const EXCHANGES = readExchanges()

/** They need the rules of the kind `calendar`. Its ticket empties this list. */
const WAITING_FOR_CALENDARS = [
  "first download",
  "creation of each kind",
  "merged",
  "merged with a refused field",
  "not merged, another school",
  "not merged, other import settings",
  "a merged calendar renamed",
  "an edit sent again for the calendar that stays",
  "a merged calendar deleted",
  "a copied phone repeats a merged calendar",
  "a merged calendar sent again after its removal",
  "a calendar added again",
  "a calendar added again, hidden later elsewhere",
  "a calendar added again on a second device",
  "a calendar added again with a link that finds nothing",
  "a calendar added again that the account has under another id",
  "a calendar added again after its removal",
  "calendar not found",
  "calendar not found, with a refused colour",
]

const isWaiting = ({ name }: Exchange) => WAITING_FOR_CALENDARS.includes(name)

describe("the examples of client-core/examples/sync.json", () => {
  let service: SyncService
  let dataSource: DataSource

  beforeAll(async () => {
    const module = await createTestModule({ imports: [SyncModule] })
    service = module.get(SyncService)
    dataSource = module.get(DataSource)
  })

  const answerTo = async ({ before, request }: Exchange) => {
    await writeState(dataSource, before)
    return service.sync(personOf("alice"), request, new Date(before.now))
  }

  it("wait for the calendars only when they hold one", () => {
    const withCalendar = EXCHANGES.filter(({ before, request }) =>
      [...before.records, ...request.changes].some(
        ({ kind }) => kind === "calendar",
      ),
    )
    expect(withCalendar.map(({ name }) => name)).toEqual(WAITING_FOR_CALENDARS)
  })

  it.each(
    EXCHANGES.filter((example) => !isWaiting(example)).map(
      (example) => [example.name, example] as const,
    ),
  )("%s", async (_name, example) => {
    const answer = await answerTo(example)

    // The epoch after a restore nobody declared is drawn by the server.
    const { nextEpoch } = example.before
    if (nextEpoch) {
      expect(answer.epoch).not.toBe(example.before.account.epoch)
      expect(answer.epoch).toMatch(/^[\da-f-]{36}$/)
    }
    expect({ ...answer, ...(nextEpoch && { epoch: nextEpoch }) }).toEqual(
      example.answer,
    )
  })
})
