import { SectionUI } from "@/modules/privacy-policy/components/SectionUI"
import { SubHeadingUI } from "@/modules/privacy-policy/components/SubHeadingUI"
import { AppLabelUI } from "@/modules/support/components/AppLabelUI"
import { StepsUI } from "@/modules/support/components/StepsUI"
import { SUPPORT_SECTIONS } from "@/modules/support/constants"

const sections = SUPPORT_SECTIONS.fr

/** Importing a timetable. */
export function GettingStartedFrUI() {
  return (
    <>
      <SectionUI id="importer" title={sections[0].title}>
        <p>
          TimeCalendar ne demande ni compte ni mot de passe. Au premier
          lancement, l’application vous guide jusqu’à votre emploi du temps.
        </p>
        <SubHeadingUI>Votre établissement est dans la liste</SubHeadingUI>
        <StepsUI>
          <li>
            Faites défiler les pages de bienvenue (ou touchez{" "}
            <AppLabelUI>Passer</AppLabelUI>).
          </li>
          <li>
            Cherchez votre école ou votre université par son nom, puis
            choisissez-la.
          </li>
          <li>
            Choisissez un ou plusieurs groupes (promotion, TD, TP…) et validez.
            Votre emploi du temps s’affiche dans l’onglet Calendrier.
          </li>
        </StepsUI>
        <SubHeadingUI>Votre établissement n’est pas dans la liste</SubHeadingUI>
        <StepsUI>
          <li>
            Dans la liste des établissements, touchez{" "}
            <AppLabelUI>Je ne trouve pas mon établissement</AppLabelUI> et
            saisissez son nom.
          </li>
          <li>
            Suivez le <AppLabelUI>Guide d’exportation</AppLabelUI> : choisissez
            le service utilisé par votre établissement (son ENT ou son logiciel
            d’emploi du temps) et suivez les étapes pour obtenir le lien de
            votre calendrier.
          </li>
          <li>
            Sur l’écran <AppLabelUI>Importer l’emploi du temps</AppLabelUI>,
            touchez <AppLabelUI>Scanner un QR code</AppLabelUI> si votre
            établissement affiche un QR code à côté de votre emploi du temps, ou{" "}
            <AppLabelUI>Coller un lien iCal</AppLabelUI> pour coller l’adresse
            du calendrier (elle se termine souvent par <code>.ics</code>).
          </li>
        </StepsUI>
        <p>
          Vous pouvez suivre plusieurs calendriers à la fois : ajoutez-en
          d’autres ou renommez-les depuis{" "}
          <AppLabelUI>Réglages → Calendriers</AppLabelUI>.
        </p>
      </SectionUI>
    </>
  )
}
