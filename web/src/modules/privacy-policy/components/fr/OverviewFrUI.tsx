import { ContactEmailUI } from "@/modules/privacy-policy/components/ContactEmailUI"
import { ListUI } from "@/modules/privacy-policy/components/ListUI"
import { SectionUI } from "@/modules/privacy-policy/components/SectionUI"

/** Summary and the data kept on the device. */
export function OverviewFrUI() {
  return (
    <>
      <SectionUI id="resume" title="En bref">
        <p>
          TimeCalendar affiche l’emploi du temps de votre établissement et vous
          prévient quand un cours change. L’application est fournie gratuitement
          par son éditeur, responsable du traitement des données décrites ici,
          que vous pouvez joindre à <ContactEmailUI />.
        </p>
        <ListUI>
          <li>
            Aucun compte : l’application ne vous demande ni nom, ni prénom, ni
            mot de passe.
          </li>
          <li>
            Aucune publicité, aucun suivi publicitaire, aucune revente de
            données.
          </li>
          <li>
            Vos événements personnels, checklists, événements masqués et
            préférences restent sur votre appareil.
          </li>
          <li>
            Nos serveurs ne reçoivent que ce qui est nécessaire pour
            synchroniser vos calendriers et vous envoyer des notifications.
          </li>
        </ListUI>
        <p>
          Cette politique s’applique à l’application TimeCalendar (iPhone, iPad
          et Android) et au site timecalendar.app.
        </p>
      </SectionUI>

      <SectionUI
        id="donnees-appareil"
        title="Données stockées sur votre appareil"
      >
        <p>
          Les données suivantes sont enregistrées uniquement dans le stockage
          local de l’application. Elles ne sont pas envoyées à nos serveurs et
          sont supprimées quand vous désinstallez l’application :
        </p>
        <ListUI>
          <li>
            l’établissement et les groupes que vous avez choisis, et la liste de
            vos calendriers ;
          </li>
          <li>
            une copie de votre emploi du temps, pour le consulter hors ligne ;
          </li>
          <li>
            vos événements personnels, vos checklists d’événements et les
            événements que vous avez masqués ;
          </li>
          <li>
            vos préférences : thème, langue, fuseau horaire, réglages des
            notifications ;
          </li>
          <li>
            l’adresse e-mail saisie dans le formulaire de contact, si vous
            l’avez utilisé, pour ne pas avoir à la retaper.
          </li>
        </ListUI>
      </SectionUI>
    </>
  )
}
