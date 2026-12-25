import type { GuidePicture, GuideVariant, LinkGuide } from "../guides"
import type { ImportRecovery, RecoveryWords } from "../recovery"
import { en } from "./en"
import { fr } from "./fr"

/** The same words in both apps. None has a parameter, so any i18n tool can show them. */
export type ImportRecoveryTexts = {
  /** An empty body: the comparison and the steps say it all. */
  reasons: Record<RecoveryWords, { title: string; body: string }>
  /** The same mistake twice in one import. */
  again: string
  sameLink: string
  comparison: { pasted: string; needed: string; neededAny: string }
  guides: Record<
    LinkGuide,
    {
      /** What tells this screen from the others. */
      screen: string
      steps: readonly string[]
      /** What to do when the steps lead nowhere. */
      hint: string
    }
  >
  pictures: Record<GuidePicture, string>
  /** What tells the screen of a guide from its namesake. */
  variants: Record<GuideVariant["slug"], string>
  chooser: { title: string; change: string }
  where: string
  openPage: string
  paste: {
    label: string
    button: string
    submit: string
    empty: string
    /** The button read another text, that was not sent. */
    notALink: string
    pending: string
  }
  otherGroups: string
  tryAgain: {
    button: string
    stillNot: string
    /** For groups picked in a list: there is no link to keep. */
    groups: string
    otherLink: string
  }
  noLink: {
    addByHand: string
    addByHandBody: string
    copyMessage: string
    copyMessageBody: string
    copied: string
    message: string
    otherLink: string
  }
}

export const IMPORT_RECOVERY_TEXTS: Readonly<
  Record<"fr" | "en", ImportRecoveryTexts>
> = { fr, en }

/** What comes under the title. Empty when the steps say it all. */
export function recoveryIntro(
  texts: ImportRecoveryTexts,
  { next, words }: ImportRecovery,
  {
    isRepeated,
    fromGroups,
  }: {
    /** The same reason came twice in a row. */
    isRepeated: boolean
    fromGroups: boolean
  },
): string {
  if (next === "try_again" && fromGroups) return texts.tryAgain.groups
  if (isRepeated && next === "new_link") return texts.again
  if (isRepeated && next === "try_again") return texts.tryAgain.stillNot
  return texts.reasons[words].body
}
