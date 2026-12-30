import { Injectable } from "@nestjs/common"
import { NotifyOptions } from "modules/firebase/models/notify-options.model"
import { now } from "modules/shared/dates/now"
import {
  filterByDaysAhead,
  mergeCalendarChanges,
} from "modules/notification-pipeline/models/merge-calendar-changes"
import {
  DrainedOutboxRow,
  NotificationOutboxRepository,
} from "modules/notification-pipeline/repositories/notification-outbox.repository"
import { NotificationFrequency } from "modules/notification-subscription/models/notification-frequency.enum"
import { buildPushOrderingKey } from "modules/notifier/jobs/send-push.constants"
import {
  CalendarChangeItem,
  NotifyUserOptions,
} from "modules/notifier/models/notifier"
import { buildCalendarChangedPush } from "modules/notifier/notifiers/fcm-push-builder"
import { NotifierService } from "modules/notifier/services/notifier.service"

export const DRAIN_BATCH_SIZE = 500

/**
 * Returns the highest index in a chronologically sorted `group` whose
 * `calendarChange` touched at least one event that survived horizon filtering.
 * Out-of-horizon rows are ignored so a later filtered-out row never inflates
 * the push's `orderingKey` above a genuinely newer in-horizon change.
 */
const findMaxContributingRowIndex = (
  group: DrainedOutboxRow[],
  changes: CalendarChangeItem[],
): number => {
  if (group.length <= 1) return 0
  const survivingUids = new Set<string>()
  for (let i = 0; i < changes.length; i++) {
    survivingUids.add(changes[i].event.uid)
  }
  for (let idx = group.length - 1; idx >= 0; idx--) {
    const { newItems, oldItems, changedItems } = group[idx].calendarChange
    for (let i = 0; i < newItems.length; i++) {
      if (survivingUids.has(newItems[i].uid)) return idx
    }
    for (let i = 0; i < oldItems.length; i++) {
      if (survivingUids.has(oldItems[i].uid)) return idx
    }
    for (let i = 0; i < changedItems.length; i++) {
      if (survivingUids.has(changedItems[i][1].uid)) return idx
    }
  }
  return group.length - 1
}

@Injectable()
export class NotificationDrainService {
  constructor(
    private readonly outboxRepository: NotificationOutboxRepository,
    private readonly notifierService: NotifierService,
  ) {}

  async drain(frequency: NotificationFrequency): Promise<void> {
    let drained: number
    do {
      drained = await this.outboxRepository.drainBatch(
        frequency,
        DRAIN_BATCH_SIZE,
        (rows) => this.notifySubscriptions(rows),
      )
    } while (drained === DRAIN_BATCH_SIZE)
  }

  private async notifySubscriptions(rows: DrainedOutboxRow[]): Promise<void> {
    const bySubscription = new Map<string, DrainedOutboxRow[]>()
    for (const row of rows) {
      let group = bySubscription.get(row.subscriptionId)
      if (!group) {
        group = []
        bySubscription.set(row.subscriptionId, group)
      }
      group.push(row)
    }

    // Memoize merge, horizon filter, calendarIds, and rendered push content
    // across subscribers in the same drain batch. logIdsKey preserves oldest-first
    // order because mergeCalendarChanges applies last-write-wins per event uid.
    const referenceNow = now()
    const mergedByLogIds = new Map<string, CalendarChangeItem[]>()
    const calendarIdsByLogIds = new Map<string, string[]>()
    const filteredByHorizonKey = new Map<string, CalendarChangeItem[]>()
    const maxContributingIdxByHorizonKey = new Map<string, number>()
    const pushByContentKey = new Map<string, NotifyOptions | null>()
    const notifications: NotifyUserOptions[] = []

    for (const [subscriptionId, group] of bySubscription) {
      // Deactivated or token-less subscriptions get no push; their rows are
      // still deleted by the caller so they never clog the outbox.
      const { isActive, token, locale, timezone, nbDaysAhead } = group[0]
      if (!isActive || !token) continue

      if (group.length > 1) {
        group.sort((a, b) => {
          const orderDiff = buildPushOrderingKey(
            a.outboxCreatedAtUs,
            a.logCreatedAtUs,
          ).localeCompare(
            buildPushOrderingKey(b.outboxCreatedAtUs, b.logCreatedAtUs),
          )
          return orderDiff !== 0 ? orderDiff : a.id.localeCompare(b.id)
        })
      }

      const logIdsKey =
        group.length === 1
          ? group[0].calendarLogId
          : group.map((row) => row.calendarLogId).join(",")
      const horizonKey = `${logIdsKey}|${nbDaysAhead}`
      const contentKey = `${horizonKey}|${locale}|${timezone}`

      let push = pushByContentKey.get(contentKey)
      let changes = filteredByHorizonKey.get(horizonKey)
      if (push === undefined || changes === undefined) {
        if (changes === undefined) {
          let merged = mergedByLogIds.get(logIdsKey)
          if (merged === undefined) {
            merged = mergeCalendarChanges(
              group.map((row) => row.calendarChange),
            )
            mergedByLogIds.set(logIdsKey, merged)
          }
          changes = filterByDaysAhead(merged, nbDaysAhead, referenceNow)
          filteredByHorizonKey.set(horizonKey, changes)
        }
        push = buildCalendarChangedPush({ changes, locale, timezone })
        pushByContentKey.set(contentKey, push)
      }

      if (!push) continue

      let calendarIds = calendarIdsByLogIds.get(logIdsKey)
      if (calendarIds === undefined) {
        calendarIds =
          group.length === 1
            ? group[0].calendarId
              ? [group[0].calendarId]
              : []
            : Array.from(
                new Set(group.map((row) => row.calendarId).filter(Boolean)),
              )
        calendarIdsByLogIds.set(logIdsKey, calendarIds)
      }

      let maxContributingIdx = maxContributingIdxByHorizonKey.get(horizonKey)
      if (maxContributingIdx === undefined) {
        maxContributingIdx = findMaxContributingRowIndex(group, changes)
        maxContributingIdxByHorizonKey.set(horizonKey, maxContributingIdx)
      }
      const orderingRow = group[maxContributingIdx]
      const orderingKey = buildPushOrderingKey(
        orderingRow.outboxCreatedAtUs,
        orderingRow.logCreatedAtUs,
      )
      const outboxRowIds =
        group.length === 1 ? [group[0].id] : group.map((row) => row.id)

      notifications.push({
        recipient: { type: "fcm", token },
        data: {
          type: "calendar_changed",
          payload: {
            subscriptionId,
            calendarIds,
            changes,
            locale,
            timezone,
            precomputedPush: push,
            outboxRowIds,
            orderingKey,
          },
        },
      })
    }

    if (notifications.length > 0) {
      await this.notifierService.notifyUsers(notifications)
    }
  }
}
