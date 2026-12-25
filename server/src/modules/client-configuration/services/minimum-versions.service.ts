import { Injectable, Logger } from "@nestjs/common"
import { isVersion } from "modules/client-configuration/business/versions"
import type { ClientVersionLimitName } from "modules/client-configuration/models/client-version-limit.entity"
import { ClientVersionLimitRepository } from "modules/client-configuration/repositories/client-version-limit.repository"

/** `unreadable`: somebody wrote something else than a version in the table. */
export type MinimumVersion =
  | { kind: "none" }
  | { kind: "version"; version: string }
  | { kind: "unreadable" }

/** The rows of `client_version_limit`, for the services of the switches. */
@Injectable()
export class MinimumVersions {
  private readonly logger = new Logger(MinimumVersions.name)

  constructor(private readonly limits: ClientVersionLimitRepository) {}

  async find(name: ClientVersionLimitName): Promise<MinimumVersion> {
    const version = (await this.limits.findAll()).get(name)
    if (version === undefined) return { kind: "none" }
    if (isVersion(version)) return { kind: "version", version }
    this.logger.error(
      `client_version_limit: "${name}" is not a version like 4.0.0`,
    )
    return { kind: "unreadable" }
  }
}

/** As the configuration says it. */
export const versionOf = (minimum: MinimumVersion) =>
  minimum.kind === "version" ? minimum.version : null
