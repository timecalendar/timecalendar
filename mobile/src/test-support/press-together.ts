import { act, type RenderResult } from "@testing-library/react-native"

/**
 * Fingers that come before the screen is drawn again: each press calls what was on the
 * screen at first.
 */
export function pressTogether(
  ...elements: ReturnType<RenderResult["getByTestId"]>[]
) {
  const handlers = elements.map(
    ({ props }) => (props as { onClick: (event: object) => void }).onClick,
  )
  return act(async () => {
    for (const press of handlers) press({})
  })
}
