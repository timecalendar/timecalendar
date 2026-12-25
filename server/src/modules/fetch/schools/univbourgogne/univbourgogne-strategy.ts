import { univbourgogneReader } from "modules/fetch/schools/univbourgogne/univbourgogne-reader"
import { IcalFetcher } from "modules/fetch/fetchers/ical-fetcher"
import webcalRenamer from "modules/fetch/renamers/webcal-renamer"
import { matchHost } from "modules/fetch/strategies/match-host"
import { SchoolStrategy } from "modules/fetch/strategies/school-strategy"

const univbourgogneStrategy = new SchoolStrategy({
  school: "univbourgogne",
  match: [
    "u-bourgogne.fr",
    matchHost("plannings.ube.fr"),
    matchHost("gestion-edt.ube.fr"),
  ],
  /**
   * The generic renamers change the dates of an export, and this ADE then
   * returned no events. Only the webcal one is safe here.
   */
  inheritGenericUrlRenamers: false,
  urlRenamers: [webcalRenamer],
  // Their server often answers a first request with a 408.
  fetcher: new IcalFetcher({ withRetries: true }),
  reader: univbourgogneReader,
})

export default univbourgogneStrategy
