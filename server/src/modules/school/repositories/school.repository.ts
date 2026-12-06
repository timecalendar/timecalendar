import { Injectable } from "@nestjs/common"
import { InjectRepository } from "@nestjs/typeorm"
import { NODE_ENV } from "config/constants"
import { School } from "modules/school/models/school.entity"
import { EntityNotFoundError, Repository } from "typeorm"

type SearchSchools = Pick<School, "seoUrl">

type CacheEntry<T> = {
  value: T
  expiresAt: number
}

const SCHOOL_CACHE_TTL_MS = 30_000

@Injectable()
export class SchoolRepository {
  private allCache: CacheEntry<School[]> | null = null
  private readonly byIdCache = new Map<string, CacheEntry<School>>()
  private readonly codeCache = new Map<string, CacheEntry<string>>()
  private readonly searchCache = new Map<string, CacheEntry<School[]>>()

  constructor(
    @InjectRepository(School)
    private repository: Repository<School>,
  ) {}

  private useCache(): boolean {
    return NODE_ENV !== "test"
  }

  findOneOrFail(id: string) {
    return this.repository.findOneOrFail({
      where: { id },
      relations: ["profile"],
    })
  }

  /**
   * Lean lookup for `GET /schools/:schoolId` (which maps with `toSchoolForList`
   * and does not use the `profile` relation).
   */
  async findOneForListOrFail(id: string): Promise<School> {
    if (this.useCache()) {
      const cached = this.byIdCache.get(id)
      if (cached && Date.now() < cached.expiresAt) return cached.value
    }
    const school = await this.repository.findOneOrFail({ where: { id } })
    if (this.useCache()) {
      this.byIdCache.set(id, {
        value: school,
        expiresAt: Date.now() + SCHOOL_CACHE_TTL_MS,
      })
    }
    return school
  }

  /** Lean code-only lookup used by `CalendarSyncService`. */
  async findCodeById(id: string): Promise<string> {
    if (this.useCache()) {
      const cached = this.codeCache.get(id)
      if (cached && Date.now() < cached.expiresAt) return cached.value
    }
    const rows: { code: string }[] = await this.repository.query(
      `SELECT "code" FROM "school" WHERE "id" = $1 AND "deletedAt" IS NULL LIMIT 1`,
      [id],
    )
    if (rows.length === 0) {
      throw new EntityNotFoundError(School, { id })
    }
    const code = rows[0].code
    if (this.useCache()) {
      this.codeCache.set(id, {
        value: code,
        expiresAt: Date.now() + SCHOOL_CACHE_TTL_MS,
      })
    }
    return code
  }

  async findAll(): Promise<School[]> {
    if (
      this.useCache() &&
      this.allCache &&
      Date.now() < this.allCache.expiresAt
    ) {
      return this.allCache.value
    }
    const schools = await this.repository.find({
      where: { visible: true },
      order: { name: "ASC" },
    })
    if (this.useCache()) {
      this.allCache = {
        value: schools,
        expiresAt: Date.now() + SCHOOL_CACHE_TTL_MS,
      }
    }
    return schools
  }

  async search(payload: SearchSchools): Promise<School[]> {
    const key = payload.seoUrl === undefined ? "\0undef" : `v:${payload.seoUrl}`
    if (this.useCache()) {
      const cached = this.searchCache.get(key)
      if (cached && Date.now() < cached.expiresAt) return cached.value
    }
    const schools = await this.repository.find({
      where: { seoUrl: payload.seoUrl, visible: true },
      relations: ["profile"],
    })
    if (this.useCache()) {
      if (this.searchCache.size >= 512) this.searchCache.clear()
      this.searchCache.set(key, {
        value: schools,
        expiresAt: Date.now() + SCHOOL_CACHE_TTL_MS,
      })
    }
    return schools
  }
}
