import { render, screen } from "@testing-library/react"
import { PagePreview, type PagePreviewProps } from "./PagePreview"

/** French texts load after the first render, so this waits for the title. */
export const renderPage = async (
  state: PagePreviewProps["state"],
  language: PagePreviewProps["language"] = "fr",
) => {
  render(<PagePreview state={state} language={language} />)
  return screen.findByRole("heading", { level: 1 })
}
