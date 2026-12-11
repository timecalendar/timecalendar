import MuiLink from "@mui/material/Link"
import { CONTACT_EMAIL } from "@/modules/privacy-policy/constants"

/** The contact address as a mailto link. */
export function ContactEmailUI() {
  return <MuiLink href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</MuiLink>
}
