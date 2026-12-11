import Box from "@mui/material/Box"
import Typography from "@mui/material/Typography"
import type { ReactNode } from "react"

type Props = {
  children?: ReactNode
  image?: string
  legend?: ReactNode
}

/** The assistant frame: the step on the left, its screenshot on the right (md+). */
const AssistantLayoutUI = ({ children, image, legend }: Props) => (
  <Box sx={{ display: "flex", minHeight: "100vh" }}>
    <Box
      sx={{
        width: { xs: "100%", md: "50%" },
        backgroundColor: "bg.surface",
        borderRight: { md: 1 },
        borderColor: { md: "border.subtle" },
        overflow: "auto",
      }}
    >
      <Box sx={{ maxWidth: 480, mx: "auto", px: 5 }}>{children}</Box>
    </Box>
    <Box
      sx={{
        display: { xs: "none", md: "flex" },
        width: "50%",
        alignItems: "center",
        backgroundColor: "bg.canvas",
      }}
    >
      <Box sx={{ maxWidth: 480, mx: "auto", px: 5 }}>
        {image ? (
          <Box
            component="img"
            src={image}
            alt=""
            sx={(theme) => ({
              display: "block",
              width: "100%",
              height: "auto",
              borderRadius: `${theme.design.radius.lg}px`,
              border: 1,
              borderColor: "border.default",
              boxShadow: (theme.vars ?? theme).palette.elevation.md,
            })}
          />
        ) : null}
        {legend ? (
          <Typography
            component="div"
            variant="body2"
            sx={{ mt: 3, textAlign: "center", color: "text.secondary" }}
          >
            {legend}
          </Typography>
        ) : null}
      </Box>
    </Box>
  </Box>
)

export default AssistantLayoutUI
