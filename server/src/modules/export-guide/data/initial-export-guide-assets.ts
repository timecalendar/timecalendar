import { readFile } from "fs/promises"
import { join } from "path"
import { ExportGuideAsset } from "modules/export-guide/assets/export-guide-asset-reader"
import { INITIAL_EXPORT_GUIDE_VERSION } from "modules/export-guide/data/initial-export-guide-catalogue"
import { ExportGuideValidationError } from "modules/export-guide/validation/export-guide-validation.error"

const initialPath = (path: string) =>
  `/export-guides/${INITIAL_EXPORT_GUIDE_VERSION}/${path}`

const INITIAL_ASSET_FILES: Readonly<Record<string, string>> = Object.freeze({
  [initialPath("fr/ade/groupes.png")]: "ade-schema.png",
  [initialPath("en/ade/groups.png")]: "ade-schema.png",
  [initialPath("fr/ade/export.png")]: "ade-export-icon.png",
  [initialPath("en/ade/export.png")]: "ade-export-icon.png",
  [initialPath("fr/ade/periode.png")]: "ade-export-popup.png",
  [initialPath("en/ade/range.png")]: "ade-export-popup.png",
  [initialPath("fr/ade/url-2.png")]: "ade-export-url.png",
  [initialPath("en/ade/url-2.png")]: "ade-export-url.png",
  [initialPath("fr/hplanning/export.png")]: "hplanning-export-icon.png",
  [initialPath("en/hplanning/export.png")]: "hplanning-export-icon.png",
  [initialPath("fr/hplanning/url-2.png")]: "hplanning-export-popup.png",
  [initialPath("en/hplanning/url-2.png")]: "hplanning-export-popup.png",
  [initialPath("fr/celcat/groupes.png")]: "celcat-select-groups.png",
  [initialPath("en/celcat/groups.png")]: "celcat-select-groups.png",
  [initialPath("fr/celcat/semaines.png")]: "celcat-select-weeks.png",
  [initialPath("en/celcat/weeks.png")]: "celcat-select-weeks.png",
  [initialPath("fr/celcat/ics.png")]: "celcat-export-ical.png",
  [initialPath("en/celcat/ics.png")]: "celcat-export-ical.png",
  [initialPath("fr/ade-share/groupes.png")]: "ade-share-groups.png",
  [initialPath("en/ade-share/groups.png")]: "ade-share-groups.png",
  [initialPath("fr/ade-share/partage.png")]: "ade-share-menu.png",
  [initialPath("en/ade-share/share.png")]: "ade-share-menu.png",
  [initialPath("fr/ade-share/lien.png")]: "ade-share-link.png",
  [initialPath("en/ade-share/link.png")]: "ade-share-link.png",
  [initialPath("fr/celcat-mail/demande.png")]: "celcat-mail.png",
  [initialPath("en/celcat-mail/request.png")]: "celcat-mail.png",
  [initialPath("fr/generic/calendrier.png")]: "generic-show-calendar.png",
  [initialPath("en/generic/calendar.png")]: "generic-show-calendar.png",
})

export class PackagedInitialExportGuideAssetReader {
  constructor(private readonly directory: string) {}

  async read(url: URL, maximumBytes: number): Promise<ExportGuideAsset> {
    const file = INITIAL_ASSET_FILES[url.pathname]
    if (!file) throw new ExportGuideValidationError("asset_unavailable")

    let bytes: Buffer
    try {
      bytes = await readFile(join(this.directory, file))
    } catch {
      throw new ExportGuideValidationError("asset_unavailable")
    }
    if (bytes.length > maximumBytes)
      throw new ExportGuideValidationError("asset_oversize")

    return { bytes, mimeType: "image/png", redirected: false }
  }
}
