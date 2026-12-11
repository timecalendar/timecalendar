import Box from "@mui/material/Box"

/** The school's logo on a white tile, so transparent logos read in dark mode. */
export function SchoolHeroLogoUI({
  name,
  imageUrl,
}: {
  name: string
  imageUrl: string
}) {
  return (
    <Box
      sx={{
        width: 96,
        height: 96,
        borderRadius: "20px",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
        backgroundColor: "#FFFFFF",
        border: 1,
        borderColor: "border.default",
      }}
    >
      {imageUrl && (
        <img
          src={imageUrl}
          alt={`Logo ${name}`}
          width={96}
          height={96}
          style={{ objectFit: "contain" }}
        />
      )}
    </Box>
  )
}
