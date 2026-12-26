import { univamuReader } from "modules/fetch/schools/univamu/univamu-reader"
import { IcalFetcher } from "modules/fetch/fetchers/ical-fetcher"
import { SchoolStrategy } from "modules/fetch/strategies/school-strategy"

const univamuStrategy = new SchoolStrategy({
  school: "univamu",
  match: ["univ-amu.fr"],
  fetcher: new IcalFetcher({ withRetries: true }),
  reader: univamuReader,
})

export default univamuStrategy
