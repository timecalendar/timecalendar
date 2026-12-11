import { ExternalLinkUI } from "@/modules/privacy-policy/components/ExternalLinkUI"
import { ListUI } from "@/modules/privacy-policy/components/ListUI"
import { SectionUI } from "@/modules/privacy-policy/components/SectionUI"
import { AppLabelUI } from "@/modules/support/components/AppLabelUI"
import { STATUS_URL, SUPPORT_SECTIONS } from "@/modules/support/constants"

const sections = SUPPORT_SECTIONS.fr

/** Updates, notifications and QR code scanning. */
export function TroubleshootingFrUI() {
  return (
    <>
      <SectionUI id="mise-a-jour" title={sections[1].title}>
        <p>
          Nos serveurs relisent régulièrement le calendrier de votre
          établissement et l’application garde une copie pour l’affichage hors
          ligne. Si un changement n’apparaît pas :
        </p>
        <ListUI>
          <li>
            Tirez l’emploi du temps vers le bas, ou touchez{" "}
            <AppLabelUI>Actualiser</AppLabelUI>, pour forcer une mise à jour.
            Vérifiez que l’appareil est connecté à Internet.
          </li>
          <li>
            Consultez la{" "}
            <ExternalLinkUI href={STATUS_URL}>page de statut</ExternalLinkUI> :
            elle indique si le service TimeCalendar rencontre un problème.
          </li>
          <li>
            Votre établissement a pu changer le lien de votre calendrier (à la
            rentrée ou en changeant de groupe). Importez-le de nouveau, puis
            supprimez l’ancien depuis{" "}
            <AppLabelUI>Réglages → Calendriers</AppLabelUI>.
          </li>
          <li>
            Un cours manque alors qu’il apparaît sur l’emploi du temps officiel
            ? Vérifiez qu’il n’est pas masqué dans{" "}
            <AppLabelUI>Réglages → Événements masqués</AppLabelUI>.
          </li>
        </ListUI>
      </SectionUI>

      <SectionUI id="notifications" title={sections[2].title}>
        <p>
          TimeCalendar vous prévient quand un cours est ajouté, déplacé ou
          annulé. L’application fonctionne sans notifications :{" "}
          <AppLabelUI>Réglages → Activité</AppLabelUI> liste toujours les
          changements récents.
        </p>
        <ListUI>
          <li>
            Ouvrez <AppLabelUI>Réglages → Notifications</AppLabelUI> et touchez{" "}
            <AppLabelUI>Autoriser les notifications</AppLabelUI>. Si vous les
            avez refusées, l’écran propose d’ouvrir les réglages de l’appareil
            pour les réactiver.
          </li>
          <li>
            Vérifiez que l’option{" "}
            <AppLabelUI>
              S’abonner aux notifications de modifications du calendrier
            </AppLabelUI>{" "}
            est activée.
          </li>
          <li>
            La <AppLabelUI>Fréquence des notifications</AppLabelUI> règle le
            moment de l’envoi : les changements immédiats sont traités toutes
            les cinq minutes, le résumé quotidien à 19 h (heure de Paris). Le
            nombre de jours à l’avance limite les changements signalés à la
            période choisie.
          </li>
          <li>
            Les modes Concentration, Ne pas déranger ou l’économiseur de
            batterie de votre appareil peuvent retarder ou masquer les
            notifications.
          </li>
        </ListUI>
      </SectionUI>

      <SectionUI id="qr-code" title={sections[3].title}>
        <p>
          La caméra sert uniquement à lire le QR code d’un calendrier : l’image
          n’est ni enregistrée ni envoyée. Si l’accès à la caméra a été refusé,
          l’écran de scan propose d’ouvrir les réglages de l’appareil pour
          l’autoriser. Vous pouvez aussi toujours coller le lien iCal à la
          place.
        </p>
      </SectionUI>
    </>
  )
}
