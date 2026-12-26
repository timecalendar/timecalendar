import RepeatRounded from "@mui/icons-material/RepeatRounded"
import Typography from "@mui/material/Typography"
import { DetailRow } from "./DetailRow"

export type RepeatRowProps = {
  /** The rule in words, with its end. */
  text: string
  /** What sets this date apart from the others. */
  note?: string | undefined
}

/** When an event repeats, under its time in the details. */
export const RepeatRow = ({ text, note }: RepeatRowProps) => (
  <DetailRow icon={<RepeatRounded />}>
    <Typography sx={{ textWrap: "balance" }}>{text}</Typography>
    {note && (
      <Typography variant="body2" sx={{ color: "text.secondary" }}>
        {note}
      </Typography>
    )}
  </DetailRow>
)
