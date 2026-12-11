import StarRounded from "@mui/icons-material/StarRounded"
import Stack from "@mui/material/Stack"

/** A five-star rating, read out once as a whole. */
export function StarsUI({ size }: { size: number }) {
  return (
    <Stack
      direction="row"
      spacing={0.5}
      aria-label="5 étoiles sur 5"
      role="img"
    >
      {Array.from({ length: 5 }, (_, i) => (
        <StarRounded
          key={i}
          aria-hidden
          sx={{ fontSize: size, color: "#FFE082" }}
        />
      ))}
    </Stack>
  )
}
