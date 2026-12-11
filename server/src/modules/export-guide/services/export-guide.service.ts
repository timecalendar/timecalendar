import { createHash } from "crypto"
import {
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common"
import {
  EXPORT_GUIDE_MAX_BODY_BYTES,
  ExportGuideCatalogueV1,
  ExportGuideLocale,
} from "modules/export-guide/models/export-guide.model"
import { ExportGuideCatalogueStore } from "modules/export-guide/stores/export-guide-catalogue.store"
import { FEATURE_FLAGS } from "modules/feature-flag/feature-flags"
import { FeatureFlagService } from "modules/feature-flag/services/feature-flag.service"

export const EXPORT_GUIDE_FEATURE_FLAG = FEATURE_FLAGS.exportGuidesV1.key
export const EXPORT_GUIDE_UNAVAILABLE_MESSAGE =
  "Export guide catalogue unavailable"

export type ExportGuideRepresentation = Readonly<{
  body: string
  etag: string
  locale: ExportGuideLocale
}>

@Injectable()
export class ExportGuideService {
  private readonly representations = new WeakMap<
    ExportGuideCatalogueV1,
    ExportGuideRepresentation
  >()

  constructor(
    private readonly featureFlags: FeatureFlagService,
    private readonly catalogues: ExportGuideCatalogueStore,
  ) {}

  async get(
    locale: ExportGuideLocale,
    clientSchema: 1,
    catalogueVersion?: string,
  ): Promise<ExportGuideRepresentation> {
    let enabled: boolean
    try {
      enabled =
        (await this.featureFlags.evaluateFlag(
          EXPORT_GUIDE_FEATURE_FLAG,
          FEATURE_FLAGS.exportGuidesV1.defaultValue,
        )) === true
    } catch {
      enabled = false
    }
    if (!enabled)
      throw new ServiceUnavailableException(EXPORT_GUIDE_UNAVAILABLE_MESSAGE)

    try {
      const bundle = this.catalogues.find(catalogueVersion)
      if (!bundle) {
        if (catalogueVersion)
          throw new NotFoundException("Export guide catalogue not found")
        throw new ServiceUnavailableException(EXPORT_GUIDE_UNAVAILABLE_MESSAGE)
      }
      const catalogue = bundle.catalogues[locale]
      if (!catalogue || catalogue.schemaVersion !== clientSchema)
        throw new ServiceUnavailableException(EXPORT_GUIDE_UNAVAILABLE_MESSAGE)
      const cached = this.representations.get(catalogue)
      if (cached) return cached
      const body = JSON.stringify(catalogue)
      if (Buffer.byteLength(body, "utf8") > EXPORT_GUIDE_MAX_BODY_BYTES)
        throw new ServiceUnavailableException(EXPORT_GUIDE_UNAVAILABLE_MESSAGE)
      const representation = Object.freeze({
        body,
        etag: `"${createHash("sha256").update(body).digest("hex")}"`,
        locale,
      })
      this.representations.set(catalogue, representation)
      return representation
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof ServiceUnavailableException
      )
        throw error
      throw new ServiceUnavailableException(EXPORT_GUIDE_UNAVAILABLE_MESSAGE)
    }
  }
}
