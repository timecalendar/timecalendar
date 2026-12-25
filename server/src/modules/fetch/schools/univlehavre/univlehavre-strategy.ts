import { hyperplanningReader } from "modules/fetch/readers/hyperplanning"
import { SchoolStrategy } from "modules/fetch/strategies/school-strategy"

const univlehavreStrategy = new SchoolStrategy({
  school: "univlehavre",
  match: ["univ-lehavre.fr"],
  reader: hyperplanningReader,
})

export default univlehavreStrategy
