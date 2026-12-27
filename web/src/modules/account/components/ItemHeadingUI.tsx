import Box from "@mui/material/Box"
import Typography from "@mui/material/Typography"

export type ItemHeadingUIProps = {
  name: string
  /** What of the item is meant, on its own line. */
  detail?: string
}

/** The heading of an item in a list of the account. */
export function ItemHeadingUI({ name, detail }: ItemHeadingUIProps) {
  return (
    <Typography
      component="h3"
      variant="label"
      sx={{ overflowWrap: "anywhere" }}
    >
      {name}
      {detail && " "}
      {detail && (
        <Box
          component="span"
          sx={{
            display: "block",
            typography: "body2",
            color: "text.secondary",
          }}
        >
          {detail}
        </Box>
      )}
    </Typography>
  )
}
