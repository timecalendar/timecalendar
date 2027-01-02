import { Public } from "@lyrolab/nest-shared/auth"
import { Controller, Get } from "@nestjs/common"
import { ApiExcludeEndpoint } from "@nestjs/swagger"

@Controller("health")
@Public()
export class LivenessController {
  @ApiExcludeEndpoint()
  @Get("live")
  getLiveness() {
    return { status: "ok" }
  }
}
