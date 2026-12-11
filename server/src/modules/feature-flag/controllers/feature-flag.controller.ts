import { BadRequestException, Controller, Get, Query } from "@nestjs/common"
import { ApiTags, ApiOperation } from "@nestjs/swagger"
import { FeatureFlagEvaluationQueryDto } from "modules/feature-flag/models/dto/feature-flag-evaluation-query.dto"
import { FeatureFlagEvaluationResponseDto } from "modules/feature-flag/models/dto/feature-flag-evaluation-response.dto"
import { FeatureFlagService } from "modules/feature-flag/services/feature-flag.service"

/**
 * Upper bound on distinct keys per request. The endpoint is anonymous and,
 * with Flipt configured, each uncached key is one request to Flipt.
 */
export const MAX_EVALUATED_FLAG_KEYS = 50

@ApiTags("feature-flags")
@Controller("feature-flags")
export class FeatureFlagController {
  constructor(private readonly featureFlagService: FeatureFlagService) {}

  @Get("evaluate")
  @ApiOperation({ summary: "Evaluate multiple feature flags" })
  async evaluateFlags(
    @Query() query: FeatureFlagEvaluationQueryDto,
  ): Promise<FeatureFlagEvaluationResponseDto> {
    const flagKeys = [
      ...new Set(query.keys.split(",").map((key) => key.trim())),
    ]
    if (flagKeys.length > MAX_EVALUATED_FLAG_KEYS)
      throw new BadRequestException(
        `At most ${MAX_EVALUATED_FLAG_KEYS} feature flags can be evaluated at once`,
      )
    return this.featureFlagService.evaluateFlags(flagKeys)
  }
}
