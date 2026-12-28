// What the nightly run writes about a broken rule: the text of an issue.

/** An issue has room for 65536 characters, and gets the link to the run too. */
const MOST_CHARACTERS = 50_000
export const MOST_WITH_SEEDS = 60_000
/** A message names items and texts, which can be long. The script says the rest. */
const MOST_OF_MESSAGE = 200

const MORE_SCRIPTS = "\nThe same rule breaks with these scripts too:\n\n"
const NO_ROOM = "- and others, which the run names.\n"

export type Failure = {
  /** The script, step by step. */
  readonly text: string
  readonly message: string
  /** The command that plays it again. */
  readonly again: string
}

/**
 * The first script that breaks a rule is enough to look for the reason, so it is there
 * step by step. Two reasons can break one rule: each other script has its own line.
 */
export function addFailure(
  written: string | null,
  { text, message, again }: Failure,
): string {
  if (written === null) {
    const shown =
      text.length > MOST_CHARACTERS
        ? `${text.slice(0, MOST_CHARACTERS)}\n(cut here)`
        : text
    return `A script of the account sync fails.\n\n\`\`\`text\n${shown}\n\`\`\`\n\nAgain: \`${again}\`\n`
  }
  if (written.endsWith(NO_ROOM)) return written
  const said = message.replace(/[\s`]+/gu, " ").slice(0, MOST_OF_MESSAGE)
  const isFirst = !written.includes(MORE_SCRIPTS)
  const next = `${written}${isFirst ? MORE_SCRIPTS : ""}- \`${again}\`: \`${said.trim()}\`\n`
  return next.length + NO_ROOM.length > MOST_WITH_SEEDS
    ? `${written}${NO_ROOM}`
    : next
}
