import { Public } from "@lyrolab/nest-shared/auth"
import { Controller, Get, Header, Headers } from "@nestjs/common"
import {
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from "@nestjs/swagger"
import {
  CLIENT_HEADER,
  parseClient,
} from "config/observability/client-requests"
import { ClientConfiguration } from "modules/client-configuration/models/client-configuration.model"
import { AccountSwitches } from "modules/client-configuration/services/account-switches.service"
import { RepeatSwitches } from "modules/client-configuration/services/repeat-switches.service"

@Controller("v1/client-configuration")
@Public()
@ApiTags("Client configuration")
export class ClientConfigurationController {
  constructor(
    private readonly accounts: AccountSwitches,
    private readonly repeat: RepeatSwitches,
  ) {}

  // An answer kept for a phone must not reach the website.
  @Get()
  @Header("Vary", CLIENT_HEADER)
  @Header("Cache-Control", "max-age=60")
  @ApiOperation({
    summary: "Give the switches and the minimum versions",
    description:
      "Public, with nothing personal. An app keeps the last answer, and without one it offers neither sign-in nor events that repeat.",
  })
  @ApiHeader({
    name: CLIENT_HEADER,
    required: false,
    description: "The app and its platform. An unknown one is offered nothing.",
    example: "TimeCalendar/4.0.0 (ios; build=57; channel=production; sync=1)",
  })
  @ApiOkResponse({ type: ClientConfiguration })
  async getClientConfiguration(
    @Headers(CLIENT_HEADER) header: string | undefined,
  ): Promise<ClientConfiguration> {
    const client = parseClient(header)
    const [accounts, repeat] = await Promise.all([
      this.accounts.getConfiguration(client),
      this.repeat.getConfiguration(client),
    ])
    return { ...accounts, repeat }
  }
}
