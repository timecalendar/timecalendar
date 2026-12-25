import Box from "@mui/material/Box"
import {
  type GuidePicture,
  pictureSize,
} from "@timecalendar/client-core/import-recovery"
import { GUIDE_PICTURES } from "./guidePictures"
import { useRecoveryTexts } from "./useRecoveryTexts"

const SCHEMES = ["light", "dark"] as const

/** One drawing of a school's screen. Next to a caption it is decorative. */
export function GuidePictureUI({
  picture,
  decorative = false,
}: {
  picture: GuidePicture
  decorative?: boolean
}) {
  const texts = useRecoveryTexts()
  return SCHEMES.map((scheme) => (
    <Box
      key={scheme}
      component="img"
      src={GUIDE_PICTURES[picture][scheme]}
      alt={decorative ? "" : texts.pictures[picture]}
      {...pictureSize(picture)}
      // The one of the other scheme is not displayed, so never downloaded.
      loading="lazy"
      sx={(theme) => ({
        display: scheme === "light" ? "block" : "none",
        width: "100%",
        height: "auto",
        border: 1,
        borderColor: "border.default",
        borderRadius: `${theme.design.radius.lg}px`,
        ...theme.applyStyles("dark", {
          display: scheme === "dark" ? "block" : "none",
        }),
      })}
    />
  ))
}
