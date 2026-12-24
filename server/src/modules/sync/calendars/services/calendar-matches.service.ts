import { Injectable } from "@nestjs/common"
import type { CalendarMatch } from "modules/sync/calendars/models/calendar-matches.model"
import { CalendarMatchesRepository } from "modules/sync/calendars/repositories/calendar-matches.repository"

@Injectable()
export class CalendarMatchesService {
  constructor(private readonly repository: CalendarMatchesRepository) {}

  /**
   * One line for each token whose calendar this account already has, by the rule
   * of a merge. An unknown token and a calendar of somebody else have none: the
   * answer does not tell them apart.
   */
  async find(
    accountId: string,
    tokens: readonly string[],
  ): Promise<CalendarMatch[]> {
    const { linked, byToken } = await this.repository.load(accountId, tokens)
    const byAddress = new Map(
      [...linked].map(([subscription, { addressKey }]) => [
        addressKey,
        subscription,
      ]),
    )
    return [...byToken].flatMap(([token, { addressKey }]) => {
      const subscription = byAddress.get(addressKey)
      return subscription === undefined ? [] : { token, subscription }
    })
  }
}
