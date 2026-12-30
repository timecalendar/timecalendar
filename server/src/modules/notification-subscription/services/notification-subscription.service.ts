import { Injectable } from "@nestjs/common"
import { CalendarRepository } from "modules/calendar/repositories/calendar.repository"
import { NotificationSubscriptionCreate } from "modules/notification-subscription/models/dto/notification-subscription-create.dto"
import {
  DEFAULT_NOTIFICATION_LOCALE,
  DEFAULT_NOTIFICATION_TIMEZONE,
} from "modules/notification-subscription/models/notification-locale"
import {
  ActiveSubscriptionLookupItem,
  ActiveSubscriptionMatch,
  BackgroundSubscription,
  NotificationSubscriptionRepository,
} from "modules/notification-subscription/repositories/notification-subscription.repository"

@Injectable()
export class NotificationSubscriptionService {
  constructor(
    private readonly notificationSubscriptionRepository: NotificationSubscriptionRepository,
    private readonly calendarRepository: CalendarRepository,
  ) {}

  async findActiveWithToken(
    subscriptionId: string,
    fcmToken: string,
    calendarIds: readonly string[],
  ) {
    return this.notificationSubscriptionRepository.findActiveWithToken(
      subscriptionId,
      fcmToken,
      calendarIds,
    )
  }

  async findActiveWithTokens(
    items: readonly ActiveSubscriptionLookupItem[],
  ): Promise<Map<string, ActiveSubscriptionMatch>> {
    return this.notificationSubscriptionRepository.findActiveWithTokens(items)
  }

  async findRefreshingInBackground(
    afterId: string | null,
    limit: number,
  ): Promise<BackgroundSubscription[]> {
    return this.notificationSubscriptionRepository.findRefreshingInBackground(
      afterId,
      limit,
    )
  }

  async deleteSubscription(subscriptionId: string): Promise<void> {
    await this.notificationSubscriptionRepository.deleteById(subscriptionId)
  }

  async deleteSubscriptions(subscriptionIds: readonly string[]): Promise<void> {
    await this.notificationSubscriptionRepository.deleteByIds(subscriptionIds)
  }

  async deleteSubscriptionByFcmToken(
    fcmToken: string,
    clientGeneration?: number,
  ): Promise<void> {
    await this.notificationSubscriptionRepository.deleteByFcmToken(
      fcmToken,
      clientGeneration,
    )
  }

  async createOrUpdateSubscription(
    dto: NotificationSubscriptionCreate,
  ): Promise<void> {
    // Fetch calendars by IDs
    const validCalendars = await this.calendarRepository.findByIds(
      dto.calendarIds,
    )

    // Create or update subscription
    await this.notificationSubscriptionRepository.createOrUpdateSubscription(
      {
        frequency: dto.frequency,
        nbDaysAhead: dto.nbDaysAhead,
        isActive: dto.isActive,
        locale: dto.locale ?? DEFAULT_NOTIFICATION_LOCALE,
        timezone: dto.timezone ?? DEFAULT_NOTIFICATION_TIMEZONE,
        refreshesInBackground: dto.refreshesInBackground ?? false,
      },
      validCalendars,
      dto.fcmToken,
      dto.clientGeneration,
    )
  }
}
