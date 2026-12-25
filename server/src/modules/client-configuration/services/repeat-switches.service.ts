import { Injectable } from "@nestjs/common"
import type { Client } from "config/observability/client-requests"
import type { RepeatConfiguration } from "modules/client-configuration/models/client-configuration.model"
import {
  MinimumVersions,
  versionOf,
} from "modules/client-configuration/services/minimum-versions.service"
import { FEATURE_FLAGS } from "modules/feature-flag/feature-flags"
import { FeatureFlagService } from "modules/feature-flag/services/feature-flag.service"

/**
 * Whether an app shows "Répéter" in the form of an event. It hides that line alone: the
 * account stores a series, and an app shows it, whatever this says.
 */
@Injectable()
export class RepeatSwitches {
  constructor(
    private readonly flags: FeatureFlagService,
    private readonly minimums: MinimumVersions,
  ) {}

  async getConfiguration({ platform }: Client): Promise<RepeatConfiguration> {
    const [isOn, minimum] = await Promise.all([
      this.isOn(platform),
      this.minimums.find("repeat"),
    ])
    return {
      offered: isOn && (platform === "web" || minimum.kind !== "unreadable"),
      minimumVersion: versionOf(minimum),
    }
  }

  private async isOn(platform: Client["platform"]): Promise<boolean> {
    switch (platform) {
      case "web":
        return this.flags.isEnabled(FEATURE_FLAGS.repeatWeb)
      case "ios":
      case "android":
        return this.flags.isEnabled(FEATURE_FLAGS.repeatPhone)
      default:
        return false
    }
  }
}
