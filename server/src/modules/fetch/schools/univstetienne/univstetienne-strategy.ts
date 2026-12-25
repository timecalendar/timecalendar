import { univstetienneReader } from "modules/fetch/schools/univstetienne/univstetienne-reader"
import { SchoolStrategy } from "modules/fetch/strategies/school-strategy"

const univstetienneStrategy = new SchoolStrategy({
  school: "univstetienne",
  match: ["univ-st-etienne.fr"],
  reader: univstetienneReader,
})

export default univstetienneStrategy
