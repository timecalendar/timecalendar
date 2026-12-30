import { Injectable } from "@nestjs/common"
import { InjectRepository } from "@nestjs/typeorm"
import { NODE_ENV } from "config/constants"
import {
  ClientVersionLimit,
  type ClientVersionLimitName,
} from "modules/client-configuration/models/client-version-limit.entity"
import { Repository } from "typeorm"

/** As `FeatureFlagRepository`: both change at the same speed. */
const CACHE_TTL_MS = 5_000

export type ClientVersionLimits = ReadonlyMap<ClientVersionLimitName, string>

@Injectable()
export class ClientVersionLimitRepository {
  private kept: { limits: ClientVersionLimits; until: number } | null = null
  private inFlight: Promise<ClientVersionLimits> | null = null

  constructor(
    @InjectRepository(ClientVersionLimit)
    private readonly repository: Repository<ClientVersionLimit>,
  ) {}

  /** Every request of an account reads them, so they are kept for 5 seconds. */
  async findAll(): Promise<ClientVersionLimits> {
    const useTtlCache = NODE_ENV !== "test"
    if (useTtlCache && this.kept && Date.now() < this.kept.until)
      return this.kept.limits

    if (!this.inFlight) {
      this.inFlight = this.repository
        .find()
        .then((rows) => {
          const limits: ClientVersionLimits = new Map(
            rows.map((row) => [row.name, row.minimumVersion]),
          )
          if (useTtlCache)
            this.kept = { limits, until: Date.now() + CACHE_TTL_MS }
          return limits
        })
        .finally(() => {
          this.inFlight = null
        })
    }

    return this.inFlight
  }
}
