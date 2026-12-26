import type { ExportGuideVariantSlug } from "modules/export-guide/models/export-guide.model"
import { TimetableSoftware } from "modules/import-failure/import-failure.model"
import {
  schoolSiteOf,
  softwareOfAddress,
} from "modules/import-failure/link-mistake"

const ADE_GUIDES: Partial<Record<TimetableSoftware, ExportGuideVariantSlug>> = {
  [TimetableSoftware.AdeNew]: "ade-share",
  [TimetableSoftware.AdeOld]: "ade-export",
}

/**
 * The guide of a school. Two screens of ADE, and two of Celcat, share a name:
 * when the address we have for the school tells which one it is, the student
 * gets the right steps at once. Otherwise the app asks.
 */
export function exportGuideSlugOf(
  assistant: string,
  address: string | null,
): string {
  if (assistant === "ade") {
    const software = softwareOfAddress(address)
    return (software && ADE_GUIDES[software]) ?? assistant
  }
  if (assistant === "celcat" && address && schoolSiteOf(address)?.linkPage)
    return "celcat-mail"
  return assistant
}
