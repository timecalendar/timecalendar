const MAX_LENGTH = 60

/** A task in the name of a button: its start is enough to know which one. */
export const shortText = (text: string) => {
  const characters = Array.from(text)
  return characters.length > MAX_LENGTH
    ? `${characters.slice(0, MAX_LENGTH).join("").trimEnd()}…`
    : text
}
