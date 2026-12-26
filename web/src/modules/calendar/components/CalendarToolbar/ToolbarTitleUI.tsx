import Typography from "@mui/material/Typography"

/** The visible period, announced politely when it changes. */
export function ToolbarTitleUI({ title }: { title: string }) {
  return (
    <Typography
      component="h1"
      aria-live="polite"
      sx={{
        flex: 1,
        minWidth: 0,
        ml: { md: 2 },
        fontSize: { xs: "1rem", md: "1.125rem" },
        fontWeight: 750,
        letterSpacing: "-0.01em",
        // Two lines rather than a date that is cut.
        lineHeight: 1.2,
        textWrap: "balance",
      }}
    >
      {title}
    </Typography>
  )
}
