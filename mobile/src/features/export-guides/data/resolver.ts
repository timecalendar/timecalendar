import { guideVariants } from "@timecalendar/client-core/import-recovery"

import { EXPORT_GUIDE_PROVIDER_SLUG } from "./constants"
import { deepFreeze } from "./immutable"
import type {
  ExportGuideCatalogue,
  ExportGuidePage,
  ExportGuidePinnedSnapshot,
  ExportGuideProvider,
  ExportGuideResolution,
  ExportGuideResolutionReason,
} from "./types"

const copyPages = (pages: readonly ExportGuidePage[]): ExportGuidePage[] =>
  pages.map((page) => ({
    title: page.title,
    description: page.description,
    ...(page.image === undefined
      ? {}
      : {
          image: {
            url: page.image.url,
            mimeType: page.image.mimeType,
            byteSize: page.image.byteSize,
            width: page.image.width,
            height: page.image.height,
            altText: page.image.altText,
            ...(page.image.caption === undefined
              ? {}
              : { caption: page.image.caption }),
          },
        }),
  }))

// The catch-all guide every validated catalogue carries: an unknown or
// rejected provider resolves to it, and the picker offers it apart from the
// named timetable services.
export const GENERIC_EXPORT_GUIDE_PROVIDER_SLUG = "generic"

export function getSelectableExportGuideProviders(
  catalogue: ExportGuideCatalogue,
): readonly ExportGuideProvider[] {
  return catalogue.providers.filter(({ selectable }) => selectable)
}

export function resolveExportGuideProvider(
  catalogue: ExportGuideCatalogue,
  requestedProviderSlug: string,
): ExportGuideResolution {
  const generic = catalogue.providers.find(
    ({ slug }) => slug === GENERIC_EXPORT_GUIDE_PROVIDER_SLUG,
  )
  if (generic === undefined) {
    throw new Error("Validated export-guide catalogue has no Generic provider")
  }

  let provider = generic
  let reason: ExportGuideResolutionReason = "missing"
  if (requestedProviderSlug === GENERIC_EXPORT_GUIDE_PROVIDER_SLUG) {
    reason = "generic"
  } else if (EXPORT_GUIDE_PROVIDER_SLUG.test(requestedProviderSlug)) {
    const exact = catalogue.providers.find(
      ({ slug }) => slug === requestedProviderSlug,
    )
    if (exact !== undefined) {
      provider = exact
      reason = "exact"
    } else {
      reason = catalogue.rejectedProviders[requestedProviderSlug] ?? "missing"
    }
  }

  return deepFreeze({
    provider,
    reason,
    snapshot: {
      locale: catalogue.locale,
      catalogueVersion: catalogue.catalogueVersion,
      providerSlug: provider.slug,
      providerLabel: provider.label,
      pages: copyPages(provider.pages),
      reason,
    },
  })
}

/**
 * The guides that share the name of this one, for the student to say which
 * screen is theirs. None when the catalogue misses one: a question without the
 * right answer is worse than no question.
 */
export function exportGuideVariants(
  catalogue: ExportGuideCatalogue,
  providerSlug: string,
): readonly ExportGuidePinnedSnapshot[] {
  const variants = guideVariants(providerSlug).map(({ slug }) =>
    resolveExportGuideProvider(catalogue, slug),
  )
  return variants.every(({ reason }) => reason === "exact")
    ? variants.map(({ snapshot }) => snapshot)
    : []
}
