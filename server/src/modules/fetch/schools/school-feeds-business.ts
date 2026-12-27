import { hyperplanningReader } from "modules/fetch/readers/hyperplanning"
import { ypareoReader } from "modules/fetch/readers/ypareo"
import { aimairaReader } from "modules/fetch/schools/aimaira/aimaira-reader"
import { alcuinReader } from "modules/fetch/schools/alcuin/alcuin-reader"
import { ecamReader } from "modules/fetch/schools/ecam/ecam-reader"
import { emlyonReader } from "modules/fetch/schools/emlyon/emlyon-reader"
import { estaReader } from "modules/fetch/schools/esta/esta-reader"
import { icamReader } from "modules/fetch/schools/icam/icam-reader"
import {
  parisTimesFetcher,
  type SchoolFeed,
  slowSchoolFetcher,
} from "modules/fetch/schools/school-feeds"

export const businessFeeds: SchoolFeed[] = [
  {
    school: "omnes",
    hosts: [
      "planning-paris.omneseducation.com",
      "planning-marseille.omneseducation.com",
    ],
    reader: hyperplanningReader,
  },
  {
    school: "icam",
    hosts: ["planning.icam.fr"],
    reader: icamReader,
  },
  {
    school: "campustours",
    hosts: ["tours-planning*.oxymis.fr"],
    reader: hyperplanningReader,
  },
  {
    school: "aimaira",
    hosts: ["ical.aimaira.com"],
    reader: aimairaReader,
  },
  {
    school: "pfe74",
    hosts: ["ypareo.pfe74.fr"],
    reader: ypareoReader,
  },
  {
    school: "cfaieure",
    hosts: ["www.cfai-eure.net"],
    reader: ypareoReader,
  },
  {
    school: "lidem",
    hosts: ["lidem.ymag.cloud"],
    reader: ypareoReader,
  },
  {
    school: "cciparis",
    hosts: ["formations.cci-paris-idf.fr"],
    reader: ypareoReader,
    fetcher: slowSchoolFetcher,
  },
  {
    school: "cfadescartes",
    hosts: ["netypareo.cfadescartes.fr"],
    reader: ypareoReader,
  },
  {
    school: "ecam",
    hosts: ["calendar.ecam.fr"],
    reader: ecamReader,
  },
  {
    school: "esta",
    hosts: ["campus.esta-groupe.fr"],
    reader: estaReader,
  },
  {
    school: "alcuin",
    hosts: ["connecteur.alcuin.com"],
    reader: alcuinReader,
  },
  {
    school: "emlyon",
    hosts: ["cdm.makersboard.me"],
    reader: emlyonReader,
    fetcher: parisTimesFetcher,
  },
]
