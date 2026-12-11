import "i18next"
import type { DesignCatalog } from "../locales"

// Types the package's own `t()` keys against its French reference catalog
// when it is checked on its own. The app checks the same files against its
// full set of namespaces, `design` included.
declare module "i18next" {
  interface CustomTypeOptions {
    resources: { design: DesignCatalog }
  }
}
