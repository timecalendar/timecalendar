let isReloading = false

/** The student has just said so: the browser must not ask a second time. */
export const isReloadAccepted = () => isReloading

/**
 * Loads this page again, or `href` in its place: the browser's Back button does
 * not find this one. Never ends: the button that waits stays off until it goes.
 */
export function reloadPage(href?: string): Promise<never> {
  isReloading = true
  if (href) window.location.replace(href)
  else window.location.reload()
  return new Promise(() => undefined)
}
