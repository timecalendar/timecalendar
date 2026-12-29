// What the nightly run writes about a broken rule: the text of an issue.

/** An issue has room for 65536 characters, and gets the link to the run too. */
const MOST_CHARACTERS = 50_000
/** Of each script after the first one. */
const MOST_OF_NEXT = 10_000
export const MOST_WITH_SEEDS = 60_000
/** A message names items and texts, which can be long. The script says the rest. */
const MOST_OF_MESSAGE = 200

const MORE_SCRIPTS = "\nThe same rule breaks with these scripts too:\n\n"
const NO_ROOM = "- and others, which the run names.\n"

export type Failure = {
  /** The script, step by step, and what it needs. Null when nobody made it short. */
  readonly text: string | null
  readonly message: string
  /** The command that plays it again. */
  readonly again: string
}

const toBlock = (text: string, most: number): string => {
  const shown = text.length > most ? `${text.slice(0, most)}\n(cut here)` : text
  return `\`\`\`text\n${shown}\n\`\`\`\n`
}

/**
 * Two reasons can break one rule, so each script that was made short is there step by
 * step. The others have their own line.
 */
export function addFailure(
  written: string | null,
  { text, message, again }: Failure,
): string {
  if (written === null)
    return `A script of the account sync fails.\n\n${toBlock(text ?? message, MOST_CHARACTERS)}\nAgain: \`${again}\`\n`
  if (written.endsWith(NO_ROOM)) return written
  const said = message.replace(/[\s`]+/gu, " ").slice(0, MOST_OF_MESSAGE)
  const isFirst = !written.includes(MORE_SCRIPTS)
  const line = `- \`${again}\`: \`${said.trim()}\`\n`
  const block = text === null ? "" : `\n${toBlock(text, MOST_OF_NEXT)}\n`
  const start = `${written}${isFirst ? MORE_SCRIPTS : ""}${line}`
  const hasRoom = (next: string) =>
    next.length + NO_ROOM.length <= MOST_WITH_SEEDS
  if (hasRoom(start + block)) return start + block
  return hasRoom(start) ? start : `${written}${NO_ROOM}`
}
