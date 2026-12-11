import { IsNotEmpty, IsString } from "class-validator"

export class NotificationSubscriptionUnsubscribe {
  @IsString()
  @IsNotEmpty()
  fcmToken: string
}
