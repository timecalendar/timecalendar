import { ICAL_FETCH_BUDGET_MS } from "modules/calendar-sync/calendar-sync.constants"
import { Fetcher } from "modules/fetch/fetchers/fetcher"
import { IcalFetcher } from "modules/fetch/fetchers/ical-fetcher"
import { SchoolReader } from "modules/fetch/readers/school-reader"
import { univtoursReader } from "modules/fetch/schools/univtours/univtours-reader"
import { univlemansReader } from "modules/fetch/schools/univlemans/univlemans-reader"
import { univhautealsaceReader } from "modules/fetch/schools/univhautealsace/univhautealsace-reader"
import { univmontpellierReader } from "modules/fetch/schools/univmontpellier/univmontpellier-reader"
import { univmontpellier3Reader } from "modules/fetch/schools/univmontpellier3/univmontpellier3-reader"
import { inspebretagneReader } from "modules/fetch/schools/inspebretagne/inspebretagne-reader"
import { ucoReader } from "modules/fetch/schools/uco/uco-reader"
import { insastrasbourgReader } from "modules/fetch/schools/insastrasbourg/insastrasbourg-reader"
import { parisnanterreReader } from "modules/fetch/schools/parisnanterre/parisnanterre-reader"
import { univreunionReader } from "modules/fetch/schools/univreunion/univreunion-reader"
import { toulouseinpReader } from "modules/fetch/schools/toulouseinp/toulouseinp-reader"
import { enscrennesReader } from "modules/fetch/schools/enscrennes/enscrennes-reader"
import { insarennesReader } from "modules/fetch/schools/insarennes/insarennes-reader"
import { institutagrodijonReader } from "modules/fetch/schools/institutagrodijon/institutagrodijon-reader"
import { univstrasbourgReader } from "modules/fetch/schools/univstrasbourg/univstrasbourg-reader"
import { univrennes2Reader } from "modules/fetch/schools/univrennes2/univrennes2-reader"
import { bordeauxinpReader } from "modules/fetch/schools/bordeauxinp/bordeauxinp-reader"
import { univparisciteReader } from "modules/fetch/schools/univpariscite/univpariscite-reader"
import { univlyon2Reader } from "modules/fetch/schools/univlyon2/univlyon2-reader"
import { univcotedazurReader } from "modules/fetch/schools/univcotedazur/univcotedazur-reader"
import { univnantesReader } from "modules/fetch/schools/univnantes/univnantes-reader"
import { univclermontReader } from "modules/fetch/schools/univclermont/univclermont-reader"
import { univbretagnesudReader } from "modules/fetch/schools/univbretagnesud/univbretagnesud-reader"
import { univartoisReader } from "modules/fetch/schools/univartois/univartois-reader"
import { univperpignanReader } from "modules/fetch/schools/univperpignan/univperpignan-reader"
import { univlilleReader } from "modules/fetch/schools/univlille/univlille-reader"
import { univtoulouse3Reader } from "modules/fetch/schools/univtoulouse3/univtoulouse3-reader"
import { univbordeauxReader } from "modules/fetch/schools/univbordeaux/univbordeaux-reader"
import { univlittoralReader } from "modules/fetch/schools/univlittoral/univlittoral-reader"
import { ulbReader } from "modules/fetch/schools/ulb/ulb-reader"
import { univliegeReader } from "modules/fetch/schools/univliege/univliege-reader"
import { univnamurReader } from "modules/fetch/schools/univnamur/univnamur-reader"
import { belgiancollegesReader } from "modules/fetch/schools/belgiancolleges/belgiancolleges-reader"
import { univfranchecomteReader } from "modules/fetch/schools/univfranchecomte/univfranchecomte-reader"
import { univlorraineReader } from "modules/fetch/schools/univlorraine/univlorraine-reader"

export interface SchoolFeed {
  /** The code of the school in the database, when it has one. */
  school: string
  /** The hosts that serve its calendars, and nothing else. See `matchesHost`. */
  hosts: string[]
  reader: SchoolReader
  fetcher?: Fetcher
}

/** For the schools that write French times without saying so. */
export const parisTimesFetcher = new IcalFetcher({ timeZone: "Europe/Paris" })

/** For the schools that take several seconds to write each calendar. */
export const slowSchoolFetcher = new IcalFetcher({
  attemptTimeoutMs: ICAL_FETCH_BUDGET_MS,
})

/**
 * The schools that only need a reader. A school that also needs to change its
 * links, or to be asked less often, has its own strategy.
 */
export const schoolFeeds: SchoolFeed[] = [
  {
    school: "univtours",
    hosts: ["ade.univ-tours.fr"],
    reader: univtoursReader,
  },
  {
    school: "univlemans",
    hosts: ["planning.univ-lemans.fr"],
    reader: univlemansReader,
  },
  {
    school: "uha",
    hosts: ["emploisdutemps.uha.fr"],
    reader: univhautealsaceReader,
  },
  {
    school: "umontpellier",
    hosts: ["proseconsult.umontpellier.fr"],
    reader: univmontpellierReader,
  },
  {
    school: "univmontpellier3",
    hosts: ["mon-planning.univ-montp3.fr"],
    reader: univmontpellier3Reader,
  },
  {
    school: "inspebretagne",
    hosts: ["dionysos.espe-bretagne.fr"],
    reader: inspebretagneReader,
  },
  { school: "uco", hosts: ["adecampus.uco.fr"], reader: ucoReader },
  {
    school: "insastrasbourg",
    hosts: ["apps-int.insa-strasbourg.fr"],
    reader: insastrasbourgReader,
  },
  {
    school: "parisnanterre",
    hosts: ["ade.parisnanterre.fr", "cva.parisnanterre.fr"],
    reader: parisnanterreReader,
  },
  {
    school: "univreunion",
    hosts: ["emploidutemps.univ-reunion.fr"],
    reader: univreunionReader,
  },
  {
    school: "inptoulouse",
    hosts: ["edt.inp-toulouse.fr"],
    reader: toulouseinpReader,
  },
  {
    school: "enscrennes",
    hosts: ["planning.ensc-rennes.fr"],
    reader: enscrennesReader,
  },
  {
    school: "insarennes",
    hosts: ["ade.insa-rennes.fr", "ade-planning.insa-rennes.fr"],
    reader: insarennesReader,
  },
  {
    school: "agrosupdijon",
    hosts: ["edt.institut-agro-dijon.fr"],
    reader: institutagrodijonReader,
  },
  {
    school: "unistra",
    hosts: ["monemploidutemps.unistra.fr", "adecons.unistra.fr"],
    reader: univstrasbourgReader,
  },
  {
    school: "univrennes2",
    hosts: [
      "tempo.univ-rennes2.fr",
      "ade-rennes.univ-rennes2.fr",
      "ade-mazier.univ-rennes2.fr",
    ],
    reader: univrennes2Reader,
  },
  {
    school: "bordeauxinp",
    hosts: ["ade.bordeaux-inp.fr", "adeapp.bordeaux-inp.fr"],
    reader: bordeauxinpReader,
  },
  {
    school: "univparisdiderot",
    hosts: [
      "adeconsult.app.u-pariscite.fr",
      "adeconsult.app.u-paris.fr",
      "mescours.app.u-paris.fr",
      "www2.droit.univ-paris5.fr",
      "edt.math.univ-paris-diderot.fr",
    ],
    reader: univparisciteReader,
  },
  {
    school: "univlyon2",
    hosts: ["ade-edt.univ-lyon2.fr"],
    reader: univlyon2Reader,
  },
  {
    school: "univcotedazur",
    hosts: ["edtweb.univ-cotedazur.fr"],
    reader: univcotedazurReader,
  },
  {
    school: "univnantes",
    hosts: ["edt-v2.univ-nantes.fr", "edt.univ-nantes.fr"],
    reader: univnantesReader,
    fetcher: parisTimesFetcher,
  },
  { school: "uca", hosts: ["edt.uca.fr"], reader: univclermontReader },
  {
    school: "univubs",
    hosts: ["planning.univ-ubs.fr"],
    reader: univbretagnesudReader,
  },
  {
    school: "univartois",
    hosts: ["ade-consult.univ-artois.fr"],
    reader: univartoisReader,
  },
  {
    school: "univperpignan",
    hosts: ["ade.univ-perp.fr"],
    reader: univperpignanReader,
  },
  {
    school: "univlille",
    hosts: ["planning-*.univ-lille.fr"],
    reader: univlilleReader,
  },
  {
    school: "univtoulouse3",
    hosts: ["edt.univ-tlse3.fr", "edt.iut-tlse3.fr"],
    reader: univtoulouse3Reader,
  },
  {
    school: "ubordeaux",
    hosts: ["apogee.u-bordeaux.fr", "mescalendriers.u-bordeaux.fr"],
    reader: univbordeauxReader,
  },
  {
    school: "univlittoral",
    hosts: ["edt.univ-littoral.fr"],
    reader: univlittoralReader,
  },
  { school: "ulb", hosts: ["cloud.timeedit.net"], reader: ulbReader },
  {
    school: "univliege",
    hosts: ["horaires.uliege.be"],
    reader: univliegeReader,
  },
  { school: "univnamur", hosts: ["ade.unamur.be"], reader: univnamurReader },
  {
    school: "belgiancolleges",
    hosts: [
      "horaires.helha.be",
      "hpl.hech.be",
      "ical.vinci.be",
      "monhoraire.uclouvain.be",
    ],
    reader: belgiancollegesReader,
  },
  {
    school: "univfcomte",
    hosts: ["sedna.univ-fcomte.fr"],
    reader: univfranchecomteReader,
  },
  {
    school: "univlorraine",
    hosts: ["planning.univ-lorraine.fr"],
    reader: univlorraineReader,
  },
]
