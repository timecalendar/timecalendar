import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { SurfaceCard } from "@timecalendar/design/components"
import { ComparisonRowUI } from "./ComparisonRowUI"
import { LinkTextUI } from "./LinkTextUI"
import { useRecoveryTexts } from "./useRecoveryTexts"

/** What the student pasted, above what the right link looks like. */
export function LinkComparisonUI({
  pasted,
  linkHolds,
}: {
  /** Already shortened. */
  pasted: string
  /** A part of the right link, when we know the site of the school. */
  linkHolds: string | null
}) {
  const texts = useRecoveryTexts()
  return (
    <SurfaceCard tone="sunken" sx={{ p: 4 }}>
      <Stack spacing={3}>
        <ComparisonRowUI tone="danger" label={texts.comparison.pasted}>
          <LinkTextUI>{pasted}</LinkTextUI>
        </ComparisonRowUI>
        <ComparisonRowUI tone="success" label={texts.comparison.needed}>
          {linkHolds ? (
            <LinkTextUI>
              {linkHolds.startsWith("/")
                ? `…${linkHolds}…`
                : `https://…${linkHolds}`}
            </LinkTextUI>
          ) : (
            <Typography sx={{ fontWeight: 600 }}>
              {texts.comparison.neededAny}
            </Typography>
          )}
        </ComparisonRowUI>
      </Stack>
    </SurfaceCard>
  )
}
