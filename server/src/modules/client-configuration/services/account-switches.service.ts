import { Injectable } from "@nestjs/common"
import type { Client } from "config/observability/client-requests"
import { isAtLeast } from "modules/client-configuration/business/versions"
import type { ClientConfiguration } from "modules/client-configuration/models/client-configuration.model"
import {
  MinimumVersions,
  versionOf,
} from "modules/client-configuration/services/minimum-versions.service"
import { FEATURE_FLAGS } from "modules/feature-flag/feature-flags"
import { FeatureFlagService } from "modules/feature-flag/services/feature-flag.service"

/**
 * The switches and the minimum versions of accounts and sync. The public
 * configuration tells them to the apps, and the routes obey them too, because
 * an app can keep an old answer.
 */
@Injectable()
export class AccountSwitches {
  constructor(
    private readonly flags: FeatureFlagService,
    private readonly minimums: MinimumVersions,
  ) {}

  async getConfiguration({
    platform,
  }: Client): Promise<Omit<ClientConfiguration, "repeat">> {
    const [sync, signIn, newAccounts, syncLimit, signInLimit] =
      await Promise.all([
        this.isSyncOn(),
        this.isSignInOn(platform),
        this.areNewAccountsOn(),
        this.minimums.find("sync"),
        this.minimums.find("signIn"),
      ])
    const isWeb = platform === "web"

    return {
      sync: {
        enabled: sync && (isWeb || syncLimit.kind !== "unreadable"),
        minimumVersion: versionOf(syncLimit),
      },
      signIn: {
        offered: signIn && (isWeb || signInLimit.kind !== "unreadable"),
        minimumVersion: versionOf(signInLimit),
      },
      newAccounts: { enabled: newAccounts },
    }
  }

  isSyncOn(): Promise<boolean> {
    return this.flags.isEnabled(FEATURE_FLAGS.accountSync)
  }

  areNewAccountsOn(): Promise<boolean> {
    return this.flags.isEnabled(FEATURE_FLAGS.accountCreation)
  }

  /**
   * Whether this app may sync. The limit is about the phone app: the website is
   * always the last version. An app that does not say what it is counts as a
   * phone that is too old.
   */
  async getSyncAccess({
    platform,
    version,
  }: Client): Promise<"allowed" | "paused" | "too_old"> {
    if (!(await this.isSyncOn())) return "paused"
    if (platform === "web") return "allowed"
    const limit = await this.minimums.find("sync")
    // A mistake in the table must not tell every student to update.
    if (limit.kind === "unreadable") return "paused"
    if (limit.kind === "none") return "allowed"
    return isAtLeast(version, limit.version) ? "allowed" : "too_old"
  }

  private async isSignInOn(platform: Client["platform"]): Promise<boolean> {
    switch (platform) {
      case "web":
        return this.flags.isEnabled(FEATURE_FLAGS.accountSignInWeb)
      case "ios":
      case "android":
        return this.flags.isEnabled(FEATURE_FLAGS.accountSignInPhone)
      default:
        return false
    }
  }
}
