import Box from "@mui/material/Box"
import type { PropsWithChildren } from "react"
import { Navbar } from "@/modules/shared/components/navigation/Navbar"
import { Footer } from "./Footer"

type HomeLayoutProps = PropsWithChildren<{
  transparentNavbar?: boolean
}>

/** The public site frame: sticky navigation, the page, the footer. */
export function HomeLayout({
  children,
  transparentNavbar = false,
}: HomeLayoutProps) {
  return (
    <Box sx={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <Navbar transparent={transparentNavbar} />
      <Box component="main" sx={{ flexGrow: 1 }}>
        {children}
      </Box>
      <Footer />
    </Box>
  )
}
