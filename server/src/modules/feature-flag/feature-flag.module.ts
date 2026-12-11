import { Inject, Logger, Module, OnModuleInit } from "@nestjs/common"
import { TypeOrmModule } from "@nestjs/typeorm"
import { OpenFeatureModule } from "@openfeature/nestjs-sdk"
import { OpenFeature } from "@openfeature/server-sdk"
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

// The fallback is announced once per process, not once per test app.
let fallbackAnnounced = false

/**
 * Feature flags, served by the company Flipt through OpenFeature, like
 * lyrochat. The provider is chosen once, at startup:
 *
 * - FLIPT_URL, FLIPT_ENVIRONMENT and FLIPT_TOKEN all set: Flipt over OFREP is
 *   the only source of truth (cached 5 s, last known value on outage).
 * - Any of them unset or empty (local dev, Jest, CI e2e, or an environment
 *   Flipt is not enabled for yet): the local `feature_flag` table, seeded by
 *   the fixtures, so behavior is exactly what it was before Flipt.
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
      await OpenFeature.setProviderAndWait(createFliptProvider(flipt.settings))
      this.logger.log(
        `Feature flags served by Flipt at ${url}, environment ${environment}`,
      )
      return
    }

    if (!fallbackAnnounced) {
      fallbackAnnounced = true
      this.logger.warn(
        `${flipt.missing.join(", ")} not set: feature flags are served by the local feature_flag table`,
      )
    }
    await OpenFeature.setProviderAndWait(this.databaseProvider)
  }
}
