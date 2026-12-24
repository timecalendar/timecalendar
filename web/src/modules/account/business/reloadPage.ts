let isReloading = false

/** The student has just said so: the browser must not ask a second time. */
export const isReloadAccepted = () => isReloading

/** Never ends: the button that waits for it stays off until the page goes. */
export function reloadPage(): Promise<never> {
  isReloading = true
  window.location.reload()
  return new Promise(() => undefined)
}
