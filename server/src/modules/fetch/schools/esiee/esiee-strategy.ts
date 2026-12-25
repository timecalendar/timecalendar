import { esieeReader } from "modules/fetch/schools/esiee/esiee-reader"
import { ESIEE_SCHOOL } from "modules/fetch/schools/esiee/esiee.constants"
import { SchoolStrategy } from "modules/fetch/strategies/school-strategy"

const esieeStrategy = new SchoolStrategy({
  school: ESIEE_SCHOOL,
  match: ["esiee.fr"],
  reader: esieeReader,
})

export default esieeStrategy
