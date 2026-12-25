import { univlyon1Reader } from "modules/fetch/schools/univlyon1/univlyon1-reader"
import { SchoolStrategy } from "modules/fetch/strategies/school-strategy"

/**
 * Université Lyon 1 asked us (2026-08) to hit their calendar servers at most
 * once per hour per calendar, so this strategy declares no fetcher, no event
 * pipes and no URL renamers of its own — only the interval.
 *
 * It is not inert beyond that, though. `FetchService.transformUrl` applies
 * *every* registered strategy's URL renamers to a calendar that matches no
 * strategy, and only the matched one once it does. A renamer must therefore
 * check the host it is made for.
 */
const univlyon1Strategy = new SchoolStrategy({
  school: "univlyon1",
  match: ["univ-lyon1.fr"],
  minSyncIntervalMinutes: 60,
  reader: univlyon1Reader,
})

export default univlyon1Strategy
