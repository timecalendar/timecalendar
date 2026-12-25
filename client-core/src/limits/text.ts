/**
 * The length that a limit of the account counts: code points, once the text is
 * cleaned as the server stores it (`clean-text.ts`). It removes what Postgres
 * cannot hold and halves of an emoji, and gives accents one form.
 */
export const getStoredLength = (text: string): number =>
  Array.from(
    text
      .split("\0")
      .join("")
      .replace(/[\ud800-\udfff]/gu, "")
      .normalize("NFC"),
  ).length
