import { Controller, Get, Header } from "@nestjs/common"
import {
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from "@nestjs/swagger"
import { CLIENT_HEADER } from "config/observability/client-requests"
import { ClientConfiguration } from "modules/client-configuration/models/client-configuration.model"

@Controller("v1/client-configuration")
@ApiTags("Client configuration")
export class ClientConfigurationController {
  @Get()
  @Header("Cache-Control", "max-age=60")
  @ApiOperation({
    summary: "Give the switches and the minimum versions",
    description:
      "Public, with nothing personal. An app keeps the last answer, and without one it does not offer sign-in.",
  })
  @ApiHeader({
    name: CLIENT_HEADER,
    required: false,
    description:
      "The app and its platform. An unknown one is never offered sign-in.",
    example: "TimeCalendar/4.0.0 (ios; build=57; channel=production; sync=1)",
  })
  @ApiOkResponse({ type: ClientConfiguration })
  getClientConfiguration(): ClientConfiguration {
    // Nothing is offered until T16 reads the switches.
    return {
      sync: { enabled: false, minimumVersion: null },
      signIn: { offered: false, minimumVersion: null },
      newAccounts: { enabled: false },
    }
  }
}
