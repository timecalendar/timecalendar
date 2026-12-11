import { ContactEmailUI } from "@/modules/privacy-policy/components/ContactEmailUI"
import { ExternalLinkUI } from "@/modules/privacy-policy/components/ExternalLinkUI"
import { ListUI } from "@/modules/privacy-policy/components/ListUI"
import { SectionUI } from "@/modules/privacy-policy/components/SectionUI"
import { TextLink } from "@/modules/shared/components/TextLink"
import { AppLabelUI } from "@/modules/support/components/AppLabelUI"
import { PRIVACY_POLICY_PATHS } from "@/modules/privacy-policy/constants"
import {
  GITHUB_ISSUES_URL,
  SUPPORT_SECTIONS,
} from "@/modules/support/constants"

const sections = SUPPORT_SECTIONS.fr

/** Version 4 upgrade, reporting a problem and contact. */
export function FeedbackFrUI() {
  return (
    <>
      <SectionUI id="version-4" title={sections[4].title}>
        <p>
          TimeCalendar 4 est une réécriture complète de l’application. La mise à
          jour se fait depuis l’App Store ou Google Play, comme d’habitude.
        </p>
        <ListUI>
          <li>
            Au premier lancement après la mise à jour, vos calendriers, vos
            événements personnels et vos réglages de la version 3 sont repris
            automatiquement. Vous n’avez rien à réimporter.
          </li>
          <li>
            Laissez l’application ouverte quelques secondes lors de ce premier
            lancement, avec une connexion Internet, pour qu’elle récupère votre
            emploi du temps.
          </li>
          <li>
            Il manque un calendrier ou un événement après la mise à jour ?
            Écrivez-nous en précisant le modèle de votre appareil : nous pouvons
            vous aider à le retrouver.
          </li>
        </ListUI>
      </SectionUI>

      <SectionUI id="signaler" title={sections[5].title}>
        <ListUI>
          <li>
            <strong>Depuis l’application</strong> : ouvrez{" "}
            <AppLabelUI>Réglages → Retours et suggestions</AppLabelUI> et
            décrivez le problème. Le formulaire joint une description technique
            de l’appareil pour nous aider à le reproduire.
          </li>
          <li>
            <strong>Quand un import échoue</strong> : touchez{" "}
            <AppLabelUI>Signaler un problème</AppLabelUI> sous le message
            d’erreur. Le lien du calendrier et le nom de l’établissement sont
            joints à votre message.
          </li>
          <li>
            <strong>Établissement manquant</strong> : envoyez-nous son nom et,
            si possible, le lien de son emploi du temps. Nous l’ajoutons à la
            liste pour tous ses étudiants.
          </li>
          <li>
            <strong>Sur GitHub</strong> : le code de TimeCalendar est public.
            Vous pouvez ouvrir un ticket sur{" "}
            <ExternalLinkUI href={GITHUB_ISSUES_URL}>
              github.com/timecalendar/timecalendar
            </ExternalLinkUI>
            . Ne publiez pas de lien de calendrier personnel dans un ticket
            public.
          </li>
        </ListUI>
      </SectionUI>

      <SectionUI id="contact" title={sections[6].title}>
        <p>
          Écrivez-nous à <ContactEmailUI />, en français ou en anglais. Nous
          répondons en général sous quelques jours. Indiquez votre
          établissement, la version de l’application (
          <AppLabelUI>Réglages → À propos</AppLabelUI>) et le modèle de votre
          appareil.
        </p>
        <p>
          Pour savoir quelles données l’application traite, consultez notre{" "}
          <TextLink to={PRIVACY_POLICY_PATHS.fr}>
            politique de confidentialité
          </TextLink>
          .
        </p>
      </SectionUI>
    </>
  )
}
