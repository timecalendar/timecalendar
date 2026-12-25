import { CAPITALS, fold, squeeze } from "modules/fetch/readers/text"

/*
 * Some ADE feeds write a teacher as one line of capitals without a label,
 * "DUPONT JEAN PIERRE". Names of courses, rooms and remarks come in capitals
 * too: they are told apart by the words that no name of a person has.
 */

const CAPITAL_NAME = new RegExp(
  `^[${CAPITALS}][${CAPITALS}'’-]*(?: [${CAPITALS}][${CAPITALS}.'’-]*)+$`,
)
const MAX_WORDS = 6

const NOT_A_NAME = new Set(
  // Kinds of classes, groups and levels.
  (
    "TD TP CM CC CT DS ED UE EC UEO CMI LAS PASS PPPE PROMO GROUPE GROUPES LICENCE MASTER BUT DU DIU DUT PARCOURS OPTION SEMESTRE SESSION " +
    "GEA GPRH GEII GMP ISAT POLYTECH INSPE STAPS APAS IUT UFR " +
    // Tests and what surrounds a class.
    "EXAMEN EXAMENS PARTIEL PARTIELS EVALUATION EVAL CONTROLE DEVOIR DEVOIRS RATTRAPAGE ORAL ORAUX ECRIT EPREUVE CERTIFICATION PIX SOUTENANCE " +
    "COURS SEANCE STAGE STAGES REUNION PROJET PROJETS TUTORAT AUTONOMIE TRAVAIL TRAVAUX ACTIVITE ACTIVITES ATTENTION ANNULE ANNULEE REPORTE REPORTEE " +
    "OBLIGATOIRE FACULTATIF OUVERT RESERVE RESERVEE BANALISE BANALISEE BANALISÉE CONFIRME VISIO DISTANCIEL PRESENTIEL MEETING " +
    "APPORTER VOTRE VOS PAS TOUS TOUTE TOUTES POUR AVEC SANS SUR PAR EN ET AU AUX PC PORTABLE PERSO CALCULATRICE ENSEIGNANT ENSEIGNANTS INTERVENANT RED PP SUP FD MP ICM LMC " +
    // Places.
    "SALLE AMPHI BUREAU GYMNASE STADE PISCINE RUE AVENUE ECOLE BATIMENT EXTENSION BIBLIOTHEQUE " +
    // Subjects.
    "ANGLAIS ESPAGNOL ALLEMAND LANGUE LANGUES DROIT CHIMIE BIO BIOLOGIE HISTOIRE HIST MUSIQUE SPORT SPORTS COLLECTIFS SANTE ETHIQUE RECHERCHE ENJEUX POP CELLULE CELLULES " +
    "SYSTEME SYSTEMES PROCEDES TRADITIONNELS VIDEO USINAGE COMMANDE NUMERIQUE IMAGERIE DEVELOPPEMENT HEMATO PHARMA PHARMACIE PHYSIOPATHO STRUCTURE STRUCTURES GESTION MARKETING STATISTIQUES"
  ).split(" "),
)
// "INFORMATIQUE", "SIGNALISATION", "TOXICOLOGIE".
const ENDING_OF_A_SUBJECT =
  /(?:[ACIS]TIONS?|LOGIES?|METRIES?|ISMES?|MATIQUES?|ISTIQUES?|LOGIQUES?)$/

/** The name of a teacher, surname first, or null for anything else. */
export const readCapitalName = (line: string): string | null => {
  const name = squeeze(line)
  if (!CAPITAL_NAME.test(name)) return null
  const words = name.split(/[ .]+/).filter(Boolean)
  const isSomethingElse = words.some(
    (word) =>
      NOT_A_NAME.has(word) ||
      word.endsWith("-") ||
      ENDING_OF_A_SUBJECT.test(word) ||
      word.split("-").some((part) => part.length > 2 && NOT_A_NAME.has(part)),
  )
  if (isSomethingElse || words.length > MAX_WORDS) return null
  return words.some((word) => word.length > 3) ? name : null
}

/**
 * "Mathématiques TDA Martin" without the end that only names a teacher shown
 * apart, or the title as it is.
 */
export const cutTeacher = (title: string, teachers: string[]): string => {
  const words = title.split(" ")
  for (const teacher of teachers) {
    const names = fold(teacher).split(" ")
    const isName = (word: string) =>
      word.length > 2 && names.includes(fold(word))
    let end = words.length
    while (end > 1 && isName(words[end - 1])) end--
    if (end === words.length) continue
    // "S. MARTIN"
    if (
      end > 1 &&
      /^[A-Z]\.?$/.test(words[end - 1]) &&
      names.some((name) => name[0] === words[end - 1][0].toLowerCase())
    )
      end--
    return words
      .slice(0, end)
      .join(" ")
      .replace(/[\s:_-]+$/, "")
  }
  return title
}
