import { Injectable } from "@nestjs/common"
import { SchoolMapper } from "modules/school/mappers/school.mapper"
import {
  FindSchoolsRepDto,
  SchoolForList,
} from "modules/school/models/dto/find-schools-rep.dto"
import { SchoolForSeo } from "modules/school/models/dto/school-for-seo.dto"
import { SearchSchoolsDto } from "modules/school/models/dto/search-schools.dto"
import { School } from "modules/school/models/school.entity"
import { SchoolRepository } from "modules/school/repositories/school.repository"
import { ExportGuideCatalogueStore } from "modules/export-guide/stores/export-guide-catalogue.store"
import {
  brotliFastAsync,
  ContentEncoding,
  gzipFastAsync,
} from "modules/shared/http/accept-encoding"

export type SerializedSchoolsResponse = {
  jsonBuffer: Buffer
  gzipBuffer?: Buffer
  brotliBuffer?: Buffer
}

@Injectable()
export class SchoolService {
  private readonly listCache = new WeakMap<
    School[],
    {
      catalogueVersion: string
      dto: FindSchoolsRepDto
      serialized?: SerializedSchoolsResponse
    }
  >()

  constructor(
    private readonly repository: SchoolRepository,
    private readonly mapper: SchoolMapper,
    private readonly exportGuides: ExportGuideCatalogueStore,
  ) {}

  private catalogue() {
    const { activeVersion, active } = this.exportGuides.capture()
    if (!activeVersion) throw new Error("Export-guide snapshot unavailable")
    const guides =
      active && new Set(active.catalogues.fr.providers.map(({ slug }) => slug))
    return { version: activeVersion, guides }
  }

  private async resolveSchoolsList() {
    const schools = await this.repository.findAll()
    const { version: catalogueVersion, guides } = this.catalogue()

    let entry = this.listCache.get(schools)
    if (!entry || entry.catalogueVersion !== catalogueVersion) {
      const dto: FindSchoolsRepDto = {
        schools: schools.map((school) =>
          this.mapper.toSchoolForList(school, catalogueVersion, guides),
        ),
      }
      entry = { catalogueVersion, dto }
      this.listCache.set(schools, entry)
    }
    return entry
  }

  async findSchools(): Promise<FindSchoolsRepDto> {
    return (await this.resolveSchoolsList()).dto
  }

  async findSchoolsSerialized(
    encodingOrWantsGzip: ContentEncoding | boolean = "identity",
  ): Promise<SerializedSchoolsResponse> {
    const encoding: ContentEncoding =
      typeof encodingOrWantsGzip === "boolean"
        ? encodingOrWantsGzip
          ? "gzip"
          : "identity"
        : encodingOrWantsGzip
    const entry = await this.resolveSchoolsList()
    if (!entry.serialized) {
      entry.serialized = {
        jsonBuffer: Buffer.from(JSON.stringify(entry.dto), "utf8"),
      }
    }
    if (encoding === "br" && !entry.serialized.brotliBuffer) {
      entry.serialized.brotliBuffer = await brotliFastAsync(
        entry.serialized.jsonBuffer,
      )
    } else if (encoding === "gzip" && !entry.serialized.gzipBuffer) {
      entry.serialized.gzipBuffer = await gzipFastAsync(
        entry.serialized.jsonBuffer,
      )
    }
    return entry.serialized
  }

  async findSchool(schoolId: string): Promise<SchoolForList> {
    const school = await this.repository.findOneForListOrFail(schoolId)
    const { version, guides } = this.catalogue()
    return this.mapper.toSchoolForList(school, version, guides)
  }

  async searchSchools(payload: SearchSchoolsDto): Promise<SchoolForSeo[]> {
    const schools = await this.repository.search(payload)
    const { version, guides } = this.catalogue()
    return schools.map((school) =>
      this.mapper.toSchoolForSeo(school, version, guides, school.profile),
    )
  }
}
