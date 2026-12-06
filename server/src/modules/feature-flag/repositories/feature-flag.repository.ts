import { Injectable } from "@nestjs/common"
import { InjectRepository } from "@nestjs/typeorm"
import { NODE_ENV } from "config/constants"
import { FeatureFlag } from "modules/feature-flag/models/entities/feature-flag.entity"
import { Repository } from "typeorm"

const FEATURE_FLAG_CACHE_TTL_MS = 5_000

@Injectable()
export class FeatureFlagRepository {
  private snapshot: Map<string, boolean> | null = null
  private snapshotExpiresAt = 0
  private inFlight: Promise<Map<string, boolean>> | null = null

  constructor(
    @InjectRepository(FeatureFlag)
    private readonly repository: Repository<FeatureFlag>,
  ) {}

  async findByKey(key: string): Promise<FeatureFlag | null> {
    return this.repository.findOne({ where: { key } })
  }

  /**
   * Resolves a flag's enabled state from a coalesced snapshot of the tiny
   * `feature_flag` table.
   *
   * - Concurrent calls (e.g. `GET /feature-flags/evaluate?keys=a,b,c,...`) share
   *   a single DB query via in-flight deduplication in every environment.
   * - Outside `test`, the snapshot is cached for 5 seconds so hot reads
   *   (`GET /feature-flags/evaluate`, `GET /v1/export-guides`) hit memory.
   */
  async findEnabledByKey(key: string): Promise<boolean | undefined> {
    const useTtlCache = NODE_ENV !== "test"
    const now = Date.now()
    if (useTtlCache && this.snapshot && now < this.snapshotExpiresAt) {
      return this.snapshot.get(key)
    }

    if (!this.inFlight) {
      this.inFlight = this.repository
        .query<{ key: string; enabled: boolean }[]>(
          `SELECT "key", "enabled" FROM "feature_flag"`,
        )
        .then((rows) => {
          const map = new Map<string, boolean>()
          for (let i = 0; i < rows.length; i++) {
            map.set(rows[i].key, rows[i].enabled)
          }
          if (useTtlCache) {
            this.snapshot = map
            this.snapshotExpiresAt = Date.now() + FEATURE_FLAG_CACHE_TTL_MS
          }
          return map
        })
        .finally(() => {
          this.inFlight = null
        })
    }

    const map = await this.inFlight
    return map.get(key)
  }
}
