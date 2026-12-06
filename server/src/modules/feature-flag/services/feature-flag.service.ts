import { Injectable } from "@nestjs/common"
import { Client, OpenFeatureClient } from "@openfeature/nestjs-sdk"

@Injectable()
export class FeatureFlagService {
  constructor(@OpenFeatureClient() private readonly client: Client) {}

  async evaluateFlag(
    key: string,
    defaultValue: boolean = false,
    context: Record<string, any> = {},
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
    context: Record<string, any> = {},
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
