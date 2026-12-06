import { Injectable } from "@nestjs/common"
import { InjectRepository } from "@nestjs/typeorm"
import { NODE_ENV } from "config/constants"
import { SchoolGroup } from "modules/school-group/models/school-group.entity"
import { idToEntity } from "modules/shared/utils/typeorm/id-to-entity"
import { EntityNotFoundError, Repository } from "typeorm"

type CacheEntry<T> = {
  value: T
  expiresAt: number
}

const SCHOOL_GROUP_CACHE_TTL_MS = 30_000

@Injectable()
export class SchoolGroupRepository {
  private readonly groupCache = new Map<string, CacheEntry<SchoolGroup>>()
  private readonly icalUrlCache = new Map<string, CacheEntry<string>>()

  constructor(
    @InjectRepository(SchoolGroup)
    private repository: Repository<SchoolGroup>,
  ) {}

  private useCache(): boolean {
    return NODE_ENV !== "test"
  }

  async findOne(schoolId: string): Promise<SchoolGroup> {
    if (this.useCache()) {
      const cached = this.groupCache.get(schoolId)
      if (cached && Date.now() < cached.expiresAt) return cached.value
    }
    const row = await this.repository.findOneByOrFail({
      school: { id: schoolId },
    })
    if (this.useCache()) {
      if (this.groupCache.size >= 256) this.groupCache.clear()
      this.groupCache.set(schoolId, {
        value: row,
        expiresAt: Date.now() + SCHOOL_GROUP_CACHE_TTL_MS,
      })
    }
    return row
  }

  /**
   * Lean projection for `POST /schools/:schoolId/school-group/ical`: avoids
   * fetching and parsing the entire nested `groups` JSON tree.
   */
  async findIcalUrl(schoolId: string): Promise<string> {
    if (this.useCache()) {
      const cached = this.icalUrlCache.get(schoolId)
      if (cached && Date.now() < cached.expiresAt) return cached.value
    }
    const rows: { icalUrl: string }[] = await this.repository.query(
      `SELECT "icalUrl" FROM "school_group" WHERE "schoolId" = $1 LIMIT 1`,
      [schoolId],
    )
    if (rows.length === 0) {
      throw new EntityNotFoundError(SchoolGroup, { school: { id: schoolId } })
    }
    const icalUrl = rows[0].icalUrl
    if (this.useCache()) {
      if (this.icalUrlCache.size >= 256) this.icalUrlCache.clear()
      this.icalUrlCache.set(schoolId, {
        value: icalUrl,
        expiresAt: Date.now() + SCHOOL_GROUP_CACHE_TTL_MS,
      })
    }
    return icalUrl
  }

  async save(schoolId: string, data: Pick<SchoolGroup, "groups" | "icalUrl">) {
    const existing = await this.repository.findOneBy({
      school: idToEntity(schoolId),
    })
    const schoolGroupId = existing?.id
    const saved = await this.repository.save({
      id: schoolGroupId,
      ...(!schoolGroupId && { school: { id: schoolId } }),
      ...data,
    })
    this.groupCache.delete(schoolId)
    this.icalUrlCache.delete(schoolId)
    return saved
  }
}
