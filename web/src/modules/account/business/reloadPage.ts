let isReloading = false

/** The student has just said so: the browser must not ask a second time. */
export const isReloadAccepted = () => isReloading

export function reloadPage() {
  isReloading = true
  window.location.reload()
}
