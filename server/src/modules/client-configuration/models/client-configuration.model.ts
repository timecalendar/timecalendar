import { ApiProperty } from "@nestjs/swagger"

const MINIMUM_VERSION = {
  type: String,
  nullable: true,
  example: "4.0.0",
} as const

export class SyncConfiguration {
  @ApiProperty({
    type: Boolean,
    description: "False during a pause: edits wait on the device.",
  })
  enabled: boolean

  @ApiProperty({
    ...MINIMUM_VERSION,
    description:
      "The lowest version of the phone app that may sync. Null: no limit.",
  })
  minimumVersion: string | null
}

export class SignInConfiguration {
  @ApiProperty({
    type: Boolean,
    description:
      "For the platform named by the request. False hides the account from a person who is signed out.",
  })
  offered: boolean

  @ApiProperty({
    ...MINIMUM_VERSION,
    description:
      "The first version of the phone app that may offer sign-in. Null: no limit.",
  })
  minimumVersion: string | null
}

export class NewAccountsConfiguration {
  @ApiProperty({
    type: Boolean,
    description: "False: existing accounts work, and nobody can start one.",
  })
  enabled: boolean
}

export class RepeatConfiguration {
  @ApiProperty({
    type: Boolean,
    description:
      "For the platform named by the request. False hides the choice to repeat an event. An event that repeats is shown anyway.",
  })
  offered: boolean

  @ApiProperty({
    ...MINIMUM_VERSION,
    description:
      "The first version of the phone app that may offer it. Null: no limit.",
  })
  minimumVersion: string | null
}

export class ClientConfiguration {
  @ApiProperty({ type: SyncConfiguration })
  sync: SyncConfiguration

  @ApiProperty({ type: SignInConfiguration })
  signIn: SignInConfiguration

  @ApiProperty({ type: NewAccountsConfiguration })
  newAccounts: NewAccountsConfiguration

  @ApiProperty({ type: RepeatConfiguration })
  repeat: RepeatConfiguration
}
