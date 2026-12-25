const HALF_OR_WHOLE_EMOJI = /[\ud800-\udfff]/

const isNotHalf = (character: string): boolean =>
  character.length > 1 || !HALF_OR_WHOLE_EMOJI.test(character)

/**
 * The length that a limit of the account counts: code points, once the text is
 * cleaned as the server stores it (`clean-text.ts`). It removes what Postgres
 * cannot hold and halves of an emoji, and gives accents one form.
 *
 * No `u` flag here, for the reason in `repairText`.
 */
export const getStoredLength = (text: string): number =>
  Array.from(
    Array.from(text.split("\0").join(""))
      .filter(isNotHalf)
      .join("")
      .normalize("NFC"),
  ).length
