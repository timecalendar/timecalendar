import { fold } from "modules/fetch/readers/text"

const DATE = /(?<!\d)(\d{1,2})[/.](\d{1,2})(?!\d)/g
/** What a date can be about: "annulé le", "reporté au". */
const ABOUT = /(annul|supprim|report|replac|rattrap|avanc|deplac)[a-z]*/g

/**
 * Once a remark says that a class is cancelled or moved: is it the class of this
 * day? "Annulé le 05/10" names the day that is lost, "reporté au 12/10" the new
 * one, and the school can leave the same remark on both classes.
 */
export const isDayCalledOff = (remarks: string[], start: Date): boolean => {
  const text = remarks.map(fold).join("\n")
  const today = `${start.getUTCDate()}/${start.getUTCMonth() + 1}`
  const lost: string[] = []
  const next: string[] = []
  for (const match of text.matchAll(DATE)) {
    const [written, day, month] = match
    if (Number(month) > 12) continue
    const date = `${Number(day)}/${Number(month)}`
    const before = text.slice(0, match.index)
    const about = [...before.matchAll(ABOUT)].pop()
    const between = before.slice(about ? about.index + about[0].length : 0)
    if (about === undefined) {
      // "Séance du 05/10 annulée"
      const [after] = text.slice(match.index + written.length).split("\n")
      const list = /^\D{0,20}(?:annul|supprim)/.test(after) ? lost : next
      list.push(date)
    } else if (/^(?:annul|supprim)/.test(about[1])) {
      if (!between.includes("\n")) lost.push(date)
    } else if (!/(?:^|\s)du\s*$/.test(between)) {
      // "Rattrapage du 05/10" names the class that it replaces.
      next.push(date)
    }
  }
  return lost.length > 0 ? lost.includes(today) : !next.includes(today)
}
