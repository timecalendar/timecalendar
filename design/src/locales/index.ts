import en from "./en.json"
import fr from "./fr.json"

/**
 * The design system's `design` namespace, per locale. The app registers it
 * with its own i18next instance next to its feature namespaces; French is the
 * reference locale and every other locale carries exactly its keys.
 */
export const designLocales = { fr, en } satisfies Record<string, object>

/** The reference catalog, whose shape types every `t()` key. */
export type DesignCatalog = typeof fr
