import { IcalFetcher } from "modules/fetch/fetchers/ical-fetcher"
import grenetFirstDateRenamer from "modules/fetch/renamers/grenet-first-date-renamer"
import { univgrenobleReader } from "modules/fetch/schools/univgrenoble/univgrenoble-reader"
import { matchHost } from "modules/fetch/strategies/match-host"
import { SchoolStrategy } from "modules/fetch/strategies/school-strategy"

const univgrenobleStrategy = new SchoolStrategy({
  school: "univgrenoble",
  match: [
    matchHost("ade-uga-ro-vs.grenet.fr"),
    matchHost("edt.grenoble-inp.fr"),
  ],
  urlRenamers: [grenetFirstDateRenamer],
  fetcher: new IcalFetcher({ withRetries: true }),
  reader: univgrenobleReader,
})

export default univgrenobleStrategy
