import { Inject, Logger, Module, OnModuleInit } from "@nestjs/common"
import { TypeOrmModule } from "@nestjs/typeorm"
import { OpenFeatureModule } from "@openfeature/nestjs-sdk"
import { OpenFeature } from "@openfeature/server-sdk"
import {
  FEATURE_FLAGS,
  REGISTERED_FLAG_KEYS,
} from "modules/feature-flag/feature-flags"
import {
  FLIPT_CONFIG,
  FliptConfig,
  fliptConfigFromEnv,
  resolveFliptSettings,
} from "modules/feature-flag/flipt/flipt-settings"
import { createFliptProvider } from "modules/feature-flag/providers/flipt.provider"
import { FeatureFlag } from "./models/entities/feature-flag.entity"
import { FeatureFlagRepository } from "./repositories/feature-flag.repository"
import { DatabaseFeatureFlagProvider } from "./providers/database-feature-flag.provider"
import { FeatureFlagService } from "./services/feature-flag.service"
import { FeatureFlagController } from "./controllers/feature-flag.controller"

/**
 * Feature flags, served by the company Flipt instance through standard
 * OpenFeature over OFREP. The provider is chosen once, at startup:
 *
 * - FLIPT_URL, FLIPT_ENVIRONMENT and FLIPT_TOKEN all set and valid: Flipt
 *   over OFREP is the only source of truth for the flags in FEATURE_FLAGS
 *   (cached 5 s, last known value on outage); any other key evaluates to its
 *   default.
 * - Any of them unset, empty or invalid (local dev, Jest, CI e2e, or an
 *   environment Flipt is not enabled for yet): the local `feature_flag`
 *   table, seeded by the fixtures, so behavior is exactly what it was before
 *   Flipt. One warning at startup says why.
 *
 * See README.md next to this file.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([FeatureFlag]),
    OpenFeatureModule.forRoot({}), // Empty config, the provider is set on init
  ],
  providers: [
    FeatureFlagRepository,
    DatabaseFeatureFlagProvider,
    FeatureFlagService,
    { provide: FLIPT_CONFIG, useFactory: fliptConfigFromEnv },
  ],
  controllers: [FeatureFlagController],
  exports: [FeatureFlagService, DatabaseFeatureFlagProvider],
})
export class FeatureFlagModule implements OnModuleInit {
  private readonly logger = new Logger(FeatureFlagModule.name)

  /**
   * Settles once the registered flags have been evaluated against Flipt.
   * Startup does not wait for it; tests do.
   */
  warmedUp: Promise<void> = Promise.resolve()

  constructor(
    private readonly databaseProvider: DatabaseFeatureFlagProvider,
    @Inject(FLIPT_CONFIG) private readonly fliptConfig: FliptConfig,
  ) {}

  async onModuleInit() {
    const flipt = resolveFliptSettings(this.fliptConfig)

    if (flipt.configured) {
      const { url, environment } = flipt.settings
      // OFREP has no initialization step: this makes no request, so startup
      // never depends on Flipt being reachable.
      await OpenFeature.setProviderAndWait(
        createFliptProvider(flipt.settings, REGISTERED_FLAG_KEYS),
      )
      this.logger.log(
        `Feature flags served by Flipt at ${url}, environment ${environment}`,
      )
      this.warmedUp = this.warmUp()
      return
    }

    this.logger.warn(
      `${flipt.problems.join("; ")}: feature flags are served by the local feature_flag table`,
    )
    await OpenFeature.setProviderAndWait(this.databaseProvider)
  }

  /**
   * Evaluates every registered flag once, so the cache is warm for the first
   * requests and a flag the Flipt environment lacks is logged at startup
   * rather than on first use. Evaluation never throws.
   */
  private async warmUp(): Promise<void> {
    const client = OpenFeature.getClient()
    await Promise.all(
      Object.values(FEATURE_FLAGS).map((flag) =>
        typeof flag.defaultValue === "boolean"
          ? client.getBooleanValue(flag.key, flag.defaultValue)
          : client.getStringValue(flag.key, flag.defaultValue),
      ),
    )
  }
}
