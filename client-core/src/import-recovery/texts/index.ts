import type { GuidePicture, LinkGuide } from "../guides"
import type { RecoveryWords } from "../recovery"
import { en } from "./en"
import { fr } from "./fr"

/** The same words in both apps. None has a parameter, so any i18n tool can show them. */
export type ImportRecoveryTexts = {
  /** `pasted` names what the student gave us, in the comparison. */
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
  chooser: { title: string; change: string }
  where: string
  openPage: string
  paste: {
    label: string
    button: string
    submit: string
    empty: string
    pending: string
  }
  tryAgain: { button: string; stillNot: string; otherLink: string }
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
