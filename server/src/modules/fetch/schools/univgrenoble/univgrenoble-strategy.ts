import { IcalFetcher } from "modules/fetch/fetchers/ical-fetcher"
import grenetFirstDateRenamer from "modules/fetch/renamers/grenet-first-date-renamer"
import { univgrenobleReader } from "modules/fetch/schools/univgrenoble/univgrenoble-reader"
import { SchoolStrategy } from "modules/fetch/strategies/school-strategy"

const univgrenobleStrategy = new SchoolStrategy({
  school: "univgrenoble",
  match: ["ade-uga-ro-vs.grenet.fr", "edt.grenoble-inp.fr"],
  urlRenamers: [grenetFirstDateRenamer],
  fetcher: new IcalFetcher({ withRetries: true }),
  reader: univgrenobleReader,
})

export default univgrenobleStrategy
