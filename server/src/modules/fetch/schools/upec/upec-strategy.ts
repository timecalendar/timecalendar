import { upecReader } from "modules/fetch/schools/upec/upec-reader"
import { SchoolStrategy } from "modules/fetch/strategies/school-strategy"

const upecStrategy = new SchoolStrategy({
  school: "upec",
  match: ["u-pec.fr"],
  reader: upecReader,
})

export default upecStrategy
