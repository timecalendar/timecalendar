import { IsInt, IsNotEmpty, IsOptional, IsString, Min } from "class-validator"

export class NotificationSubscriptionUnsubscribe {
  @IsString()
  @IsNotEmpty()
  fcmToken: string

  /**
   * Monotonic client intent generation paired with PUT so an older in-flight
   * registration cannot resurrect a subscription after revocation.
   */
  @IsOptional()
  @IsInt()
  @Min(0)
  clientGeneration?: number
}
