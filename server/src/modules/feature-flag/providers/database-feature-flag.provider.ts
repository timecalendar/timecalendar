import { Injectable, Logger as NestLogger } from "@nestjs/common"
import {
  ErrorCode,
  JsonValue,
  Provider,
  ProviderMetadata,
  ResolutionDetails,
} from "@openfeature/server-sdk"
import { FeatureFlagRepository } from "modules/feature-flag/repositories/feature-flag.repository"

@Injectable()
export class DatabaseFeatureFlagProvider implements Provider {
  public readonly runsOn = "server" as const
  readonly metadata: ProviderMetadata = {
    name: "DatabaseFeatureFlagProvider",
  }

  private readonly logger = new NestLogger(DatabaseFeatureFlagProvider.name)

  constructor(private readonly repository: FeatureFlagRepository) {}

  async resolveBooleanEvaluation(
    flagKey: string,
    defaultValue: boolean,
  ): Promise<ResolutionDetails<boolean>> {
    try {
      const enabled =
        typeof this.repository.findEnabledByKey === "function"
          ? await this.repository.findEnabledByKey(flagKey)
          : (await this.repository.findByKey(flagKey))?.enabled

      if (enabled === undefined) {
        return {
          value: defaultValue,
          reason: "DEFAULT",
        }
      }

      return {
        value: enabled,
        reason: "TARGETING_MATCH",
      }
    } catch (error) {
      this.logger.error(`Error evaluating flag ${flagKey}:`, error)
      return {
        value: defaultValue,
        reason: "ERROR",
        errorCode: ErrorCode.GENERAL,
        errorMessage: error instanceof Error ? error.message : String(error),
      }
    }
  }

  // Required by OpenFeature Provider interface but not used for boolean flags
  resolveStringEvaluation(
    _flagKey: string,
    defaultValue: string,
  ): Promise<ResolutionDetails<string>> {
    return Promise.resolve({
      value: defaultValue,
      reason: "DEFAULT",
    })
  }

  resolveNumberEvaluation(
    _flagKey: string,
    defaultValue: number,
  ): Promise<ResolutionDetails<number>> {
    return Promise.resolve({
      value: defaultValue,
      reason: "DEFAULT",
    })
  }

  resolveObjectEvaluation<T extends JsonValue>(
    _flagKey: string,
    defaultValue: T,
  ): Promise<ResolutionDetails<T>> {
    return Promise.resolve({
      value: defaultValue,
      reason: "DEFAULT",
    })
  }
}
