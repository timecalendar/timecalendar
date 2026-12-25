import { hyperplanningReader } from "modules/fetch/readers/hyperplanning"
import { ipacReader } from "modules/fetch/schools/ipac/ipac-reader"
import { SchoolFeed } from "modules/fetch/schools/school-feeds"

const reader = hyperplanningReader

/*
 * Schools on Hyperplanning. Some change their address each year: a new one is
 * still read, because the generic strategy recognises the software.
 */
export const hyperplanningFeeds: SchoolFeed[] = [
  {
    school: "univtoulon",
    hosts: ["hyperplanning-2025.univ-tln.fr", "hyperplanning-2026.univ-tln.fr"],
    reader,
  },
  {
    school: "bdxmontaigne",
    hosts: ["flaubert2.u-bordeaux-montaigne.fr"],
    reader,
  },
  {
    school: "escom",
    hosts: [
      "escom-annee-en-cours.pronote-campus.net",
      "hyperplanning2.escom.fr",
    ],
    reader,
  },
  { school: "univparis1", hosts: ["hyperplanning.univ-paris1.fr"], reader },
  { school: "univevry", hosts: ["edt-univ-evry.pronote-campus.net"], reader },
  {
    school: "ipac",
    hosts: ["ipac-france-26-27.pronote-campus.net"],
    reader: ipacReader,
  },
  { school: "univparis13", hosts: ["hyperplanning.univ-paris13.fr"], reader },
  { school: "ecv", hosts: ["2627ecv.pronote-campus.net"], reader },
  { school: "cdschools", hosts: ["cd-2627.hyperplanning.fr"], reader },
]
