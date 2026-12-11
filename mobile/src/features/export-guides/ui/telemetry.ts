import { recordError, setCrashlyticsAttributes } from "@/firebase"

export function recordExportGuideInvariant(
  kind: "invalid_transition" | "invalid_page" | "storage_corruption",
): void {
  void setCrashlyticsAttributes({ export_guide_invariant: kind })
  recordError(new Error(`export-guide invariant: ${kind}`))
}
