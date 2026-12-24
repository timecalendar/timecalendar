import { IcalFetcher } from "modules/fetch/fetchers/ical-fetcher"
import { SchoolStrategy } from "modules/fetch/strategies/school-strategy"

const univrennes1Strategy = new SchoolStrategy({
  school: "univrennes1",
  // The university left the first name for the second. "univ-rennes2.fr" is
  // another university, and neither name is a part of it.
  match: ["univ-rennes1.fr", "univ-rennes.fr"],
  fetcher: new IcalFetcher({ withRetries: true }),
})

export default univrennes1Strategy
