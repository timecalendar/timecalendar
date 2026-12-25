import type { GuidePicture } from "@timecalendar/client-core/import-recovery"
import adeCopy from "@timecalendar/client-core/pictures/ade-copy.png"
import adeCopyDark from "@timecalendar/client-core/pictures/ade-copy-dark.png"
import adeExport from "@timecalendar/client-core/pictures/ade-export.png"
import adeExportDark from "@timecalendar/client-core/pictures/ade-export-dark.png"
import adeGenerate from "@timecalendar/client-core/pictures/ade-generate.png"
import adeGenerateDark from "@timecalendar/client-core/pictures/ade-generate-dark.png"
import adeShare from "@timecalendar/client-core/pictures/ade-share.png"
import adeShareDark from "@timecalendar/client-core/pictures/ade-share-dark.png"
import celcatListSteps from "@timecalendar/client-core/pictures/celcat-list.png"
import celcatMail from "@timecalendar/client-core/pictures/celcat-mail.png"
import celcatListStepsDark from "@timecalendar/client-core/pictures/celcat-list-dark.png"
import celcatMailDark from "@timecalendar/client-core/pictures/celcat-mail-dark.png"
import hyperplanning from "@timecalendar/client-core/pictures/hyperplanning.png"
import hyperplanningDark from "@timecalendar/client-core/pictures/hyperplanning-dark.png"
import other from "@timecalendar/client-core/pictures/other.png"
import otherDark from "@timecalendar/client-core/pictures/other-dark.png"
import screenAdeExport from "@timecalendar/client-core/pictures/screen-ade-export.png"
import screenAdeExportDark from "@timecalendar/client-core/pictures/screen-ade-export-dark.png"
import screenAdeShare from "@timecalendar/client-core/pictures/screen-ade-share.png"
import screenAdeShareDark from "@timecalendar/client-core/pictures/screen-ade-share-dark.png"
import screenCelcat from "@timecalendar/client-core/pictures/screen-celcat.png"
import screenCelcatDark from "@timecalendar/client-core/pictures/screen-celcat-dark.png"
import screenCelcatList from "@timecalendar/client-core/pictures/screen-celcat-list.png"
import screenCelcatListDark from "@timecalendar/client-core/pictures/screen-celcat-list-dark.png"
import screenHyperplanning from "@timecalendar/client-core/pictures/screen-hyperplanning.png"
import screenHyperplanningDark from "@timecalendar/client-core/pictures/screen-hyperplanning-dark.png"
import screenYpareo from "@timecalendar/client-core/pictures/screen-ypareo.png"
import screenYpareoDark from "@timecalendar/client-core/pictures/screen-ypareo-dark.png"
import ypareo from "@timecalendar/client-core/pictures/ypareo.png"
import ypareoDark from "@timecalendar/client-core/pictures/ypareo-dark.png"

/** The files of the pictures, one per scheme. */
export const GUIDE_PICTURES: Readonly<
  Record<GuidePicture, { light: string; dark: string }>
> = {
  "ade-copy": { light: adeCopy, dark: adeCopyDark },
  "ade-export": { light: adeExport, dark: adeExportDark },
  "ade-generate": { light: adeGenerate, dark: adeGenerateDark },
  "ade-share": { light: adeShare, dark: adeShareDark },
  "celcat-list": { light: celcatListSteps, dark: celcatListStepsDark },
  "celcat-mail": { light: celcatMail, dark: celcatMailDark },
  hyperplanning: { light: hyperplanning, dark: hyperplanningDark },
  other: { light: other, dark: otherDark },
  "screen-ade-export": { light: screenAdeExport, dark: screenAdeExportDark },
  "screen-ade-share": { light: screenAdeShare, dark: screenAdeShareDark },
  "screen-celcat": { light: screenCelcat, dark: screenCelcatDark },
  "screen-celcat-list": {
    light: screenCelcatList,
    dark: screenCelcatListDark,
  },
  "screen-hyperplanning": {
    light: screenHyperplanning,
    dark: screenHyperplanningDark,
  },
  "screen-ypareo": { light: screenYpareo, dark: screenYpareoDark },
  ypareo: { light: ypareo, dark: ypareoDark },
}
