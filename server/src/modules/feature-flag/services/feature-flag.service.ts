import { Injectable } from "@nestjs/common"
import { Client, OpenFeatureClient } from "@openfeature/nestjs-sdk"
import {
  BooleanFeatureFlag,
  FeatureFlagContext,
  VariantFeatureFlag,
} from "modules/feature-flag/feature-flags"

/**
 * Evaluates feature flags through OpenFeature. The provider behind it is
 * Flipt when FLIPT_* is configured, the local `feature_flag` table otherwise
 * (see FeatureFlagModule). Every method falls back to the given default when
 * the flag is missing or its source is unreachable; none of them throws.
 */
@Injectable()
export class FeatureFlagService {
  constructor(@OpenFeatureClient() private readonly client: Client) {}

  /** Whether a registered on/off flag is on for this context. */
  isEnabled(
    flag: BooleanFeatureFlag,
    context: FeatureFlagContext = {},
  ): Promise<boolean> {
    return this.evaluateFlag(flag.key, flag.defaultValue, context)
  }

  /** The variant a registered multi-variant flag serves to this context. */
  async getVariant<Variant extends string>(
    flag: VariantFeatureFlag<Variant>,
    context: FeatureFlagContext = {},
  ): Promise<Variant> {
    try {
      const variant = await this.client.getStringValue(
        flag.key,
        flag.defaultValue,
        context,
      )
      return (
        flag.variants.find((known) => known === variant) ?? flag.defaultValue
      )
    } catch {
      return flag.defaultValue
    }
  }

  async evaluateFlag(
    key: string,
    defaultValue: boolean = false,
    context: FeatureFlagContext = {},
  ): Promise<boolean> {
    try {
      const result = await this.client.getBooleanValue(
        key,
        defaultValue,
        context,
      )
      return result
    } catch (error) {
      return defaultValue
    }
  }

  async evaluateFlags(
    keys: string[],
    context: FeatureFlagContext = {},
  ): Promise<Record<string, boolean>> {
    if (keys.length === 0) return {}

    const values = await Promise.all(
      keys.map((key) => this.evaluateFlag(key, false, context)),
    )
    const results: Record<string, boolean> = {}
    for (let i = 0; i < keys.length; i++) {
      results[keys[i]] = values[i]
    }

    return results
  }
}
