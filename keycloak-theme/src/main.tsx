import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { KcPage } from "./kc.gen"

const root = document.getElementById("root")
if (root && window.kcContext) {
  createRoot(root).render(
    <StrictMode>
      <KcPage kcContext={window.kcContext} />
    </StrictMode>,
  )
}
