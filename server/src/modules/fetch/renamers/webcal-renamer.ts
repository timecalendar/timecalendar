import { ReplaceUrlRenamer } from "modules/fetch/renamers/replace-url-renamer"

/**
 * Replace the webcal protocol with https.
 */
const webcalRenamer = new ReplaceUrlRenamer(/^webcal:/i, "https:")

export default webcalRenamer
