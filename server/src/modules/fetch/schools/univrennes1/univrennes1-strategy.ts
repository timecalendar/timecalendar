import { univrennes1Reader } from "modules/fetch/schools/univrennes1/univrennes1-reader"
import { IcalFetcher } from "modules/fetch/fetchers/ical-fetcher"
import { matchHost } from "modules/fetch/strategies/match-host"
import { SchoolStrategy } from "modules/fetch/strategies/school-strategy"

const univrennes1Strategy = new SchoolStrategy({
  school: "univrennes1",
  // The university left the first name for the second.
  match: ["univ-rennes1.fr", matchHost("univ-rennes.fr")],
  fetcher: new IcalFetcher({ withRetries: true }),
  reader: univrennes1Reader,
})

export default univrennes1Strategy
