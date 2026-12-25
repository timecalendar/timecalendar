import { matchHost } from "modules/fetch/strategies/match-host"
import { SchoolStrategy } from "modules/fetch/strategies/school-strategy"
import { schoolFeeds } from "modules/fetch/schools/school-feeds"
import { businessFeeds } from "modules/fetch/schools/school-feeds-business"
import { engineeringFeeds } from "modules/fetch/schools/school-feeds-engineering"
import { hyperplanningFeeds } from "modules/fetch/schools/school-feeds-hyperplanning"
import { universitiesFeeds } from "modules/fetch/schools/school-feeds-universities"
import enseaStrategy from "modules/fetch/schools/ensea/ensea-strategy"
import esieeStrategy from "modules/fetch/schools/esiee/esiee-strategy"
import uboStrategy from "modules/fetch/schools/ubo/ubo-strategy"
import univamuStrategy from "modules/fetch/schools/univamu/univamu-strategy"
import univangersStrategy from "modules/fetch/schools/univangers/univangers-strategy"
import univbourgogneStrategy from "modules/fetch/schools/univbourgogne/univbourgogne-strategy"
import univeiffelStrategy from "modules/fetch/schools/univeiffel/univeiffel-strategy"
import univgrenobleStrategy from "modules/fetch/schools/univgrenoble/univgrenoble-strategy"
import univlehavreStrategy from "modules/fetch/schools/univlehavre/univlehavre-strategy"
import univlyon1Strategy from "modules/fetch/schools/univlyon1/univlyon1-strategy"
import univorleansStrategy from "modules/fetch/schools/univorleans/univorleans-strategy"
import univpoitiersStrategy from "modules/fetch/schools/univpoitiers/univpoitiers-strategy"
import univrennes1Strategy from "modules/fetch/schools/univrennes1/univrennes1-strategy"
import univrouenStrategy from "modules/fetch/schools/univrouen/univrouen-strategy"
import univsmbStrategy from "modules/fetch/schools/univsmb/univsmb-strategy"
import univstetienneStrategy from "modules/fetch/schools/univstetienne/univstetienne-strategy"
import upecStrategy from "modules/fetch/schools/upec/upec-strategy"

const strategies = [
  enseaStrategy,
  esieeStrategy,
  uboStrategy,
  univamuStrategy,
  univangersStrategy,
  univbourgogneStrategy,
  univeiffelStrategy,
  univgrenobleStrategy,
  univlehavreStrategy,
  univlyon1Strategy,
  univorleansStrategy,
  univpoitiersStrategy,
  univrennes1Strategy,
  univrouenStrategy,
  univsmbStrategy,
  univstetienneStrategy,
  upecStrategy,
  ...[
    ...schoolFeeds,
    ...businessFeeds,
    ...engineeringFeeds,
    ...universitiesFeeds,
    ...hyperplanningFeeds,
  ].map(
    ({ hosts, ...options }) =>
      new SchoolStrategy({ ...options, match: hosts.map(matchHost) }),
  ),
]

export default strategies
