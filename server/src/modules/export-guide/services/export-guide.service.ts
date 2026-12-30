import { createHash } from "crypto"
import { gzipSync } from "node:zlib"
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

export const EXPORT_GUIDE_UNAVAILABLE_MESSAGE =
  "Export guide catalogue unavailable"

export type ExportGuideRepresentation = Readonly<{
  body: string
  bodyBuffer: Buffer
  gzipBuffer: Buffer
  etag: string
  gzipEtag: string
  locale: ExportGuideLocale
}>

@Injectable()
export class ExportGuideService {
  private readonly representations = new WeakMap<
    ExportGuideCatalogueV1,
    ExportGuideRepresentation
  >()

  constructor(private readonly catalogues: ExportGuideCatalogueStore) {}

  get(
    locale: ExportGuideLocale,
    clientSchema: 1,
    catalogueVersion?: string,
  ): ExportGuideRepresentation {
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
      const bodyBuffer = Buffer.from(body, "utf8")
      if (bodyBuffer.byteLength > EXPORT_GUIDE_MAX_BODY_BYTES)
        throw new ServiceUnavailableException(EXPORT_GUIDE_UNAVAILABLE_MESSAGE)
      const gzipBuffer = gzipSync(bodyBuffer, { level: 1 })
      const representation = Object.freeze({
        body,
        bodyBuffer,
        gzipBuffer,
        etag: `"${createHash("sha256").update(bodyBuffer).digest("hex")}"`,
        gzipEtag: `"${createHash("sha256").update(gzipBuffer).digest("hex")}"`,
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
