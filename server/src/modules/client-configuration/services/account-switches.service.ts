import { Injectable, Logger } from "@nestjs/common"
import type { Client } from "config/observability/client-requests"
import {
  isAtLeast,
  isVersion,
} from "modules/client-configuration/business/versions"
import type { ClientConfiguration } from "modules/client-configuration/models/client-configuration.model"
import type { ClientVersionLimitName } from "modules/client-configuration/models/client-version-limit.entity"
import { ClientVersionLimitRepository } from "modules/client-configuration/repositories/client-version-limit.repository"
import { FEATURE_FLAGS } from "modules/feature-flag/feature-flags"
import { FeatureFlagService } from "modules/feature-flag/services/feature-flag.service"

/** `unreadable`: somebody wrote something else than a version in the table. */
type Limit =
  | { kind: "none" }
  | { kind: "version"; version: string }
  | { kind: "unreadable" }

/**
 * The switches and the minimum versions of accounts and sync. The public
 * configuration tells them to the apps, and the routes obey them too, because
 * an app can keep an old answer.
 */
@Injectable()
export class AccountSwitches {
  private readonly logger = new Logger(AccountSwitches.name)

  constructor(
    private readonly flags: FeatureFlagService,
    private readonly limits: ClientVersionLimitRepository,
  ) {}

  async getConfiguration({ platform }: Client): Promise<ClientConfiguration> {
    const [sync, signIn, newAccounts, syncLimit, signInLimit] =
      await Promise.all([
        this.isSyncOn(),
        this.isSignInOn(platform),
        this.areNewAccountsOn(),
        this.findLimit("sync"),
        this.findLimit("signIn"),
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
    const limit = await this.findLimit("sync")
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

  private async findLimit(name: ClientVersionLimitName): Promise<Limit> {
    const version = (await this.limits.findAll()).get(name)
    if (version === undefined) return { kind: "none" }
    if (isVersion(version)) return { kind: "version", version }
    this.logger.error(
      `client_version_limit: "${name}" is not a version like 4.0.0`,
    )
    return { kind: "unreadable" }
  }
}

const versionOf = (limit: Limit) =>
  limit.kind === "version" ? limit.version : null
