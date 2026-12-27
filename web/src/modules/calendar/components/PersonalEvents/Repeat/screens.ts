import { i18n } from "@/lib/i18n"
import { SUPPORTED_LANGUAGES } from "@/locales"
import { REPEAT_NAMESPACE, repeatResources } from "@/locales/repeat"

// What the form shows of a repetition, with its words. `useRepeatOffer` downloads this
// module, and only for who can use it: import it from nowhere else, except stories and
// tests.
for (const language of SUPPORTED_LANGUAGES)
  i18n.addResourceBundle(language, REPEAT_NAMESPACE, repeatResources[language])

export { RepeatFields } from "./RepeatFields"
export { repeatPageOf } from "./repeatPageOf"
