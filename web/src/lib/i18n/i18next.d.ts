import "i18next"
import type { referenceResources } from "@/locales"
import type { repeatResources } from "@/locales/repeat"

// Types every `t()` key against the French reference catalogs, so a typo or a
// removed key fails the typecheck.
declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "common"
    resources: typeof referenceResources & {
      /** Only once its screens are downloaded. */
      repeat: (typeof repeatResources)["fr"]
    }
  }
}
