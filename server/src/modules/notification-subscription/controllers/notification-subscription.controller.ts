import { Public } from "@lyrolab/nest-shared/auth"
import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Put,
} from "@nestjs/common"
import { ApiOperation, ApiTags } from "@nestjs/swagger"
import { NotificationSubscriptionCreate } from "modules/notification-subscription/models/dto/notification-subscription-create.dto"
import { NotificationSubscriptionUnsubscribe } from "modules/notification-subscription/models/dto/notification-subscription-unsubscribe.dto"
import { NotificationSubscriptionService } from "modules/notification-subscription/services/notification-subscription.service"

@ApiTags("notification-subscription")
@Controller("notification-subscription")
@Public()
export class NotificationSubscriptionController {
  constructor(
    private readonly notificationSubscriptionService: NotificationSubscriptionService,
  ) {}

  @Put()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Create or update notification subscription" })
  async createOrUpdateSubscription(
    @Body() dto: NotificationSubscriptionCreate,
  ): Promise<void> {
    await this.notificationSubscriptionService.createOrUpdateSubscription(dto)
  }

  @Post("unsubscribe")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: "Delete notification subscription and FCM token",
    description:
      "Idempotently removes the device's FCM channel and notification subscription. Takes the FCM token in the request body so tokens are not written to URL access logs.",
  })
  async unsubscribe(
    @Body() dto: NotificationSubscriptionUnsubscribe,
  ): Promise<void> {
    await this.notificationSubscriptionService.deleteSubscriptionByFcmToken(
      dto.fcmToken,
      dto.clientGeneration,
    )
  }
}
