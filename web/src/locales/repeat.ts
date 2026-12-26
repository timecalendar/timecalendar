import type { Language } from "."
import en from "./en/repeat.json"
import fr from "./fr/repeat.json"

/**
 * The words of "Répéter" in the form, a namespace of their own. They are not in `resources`:
 * a page downloads them only for who can use them.
 */
export const REPEAT_NAMESPACE = "repeat"

export const repeatResources: Record<Language, typeof fr> = { fr, en }
