import Apple from "@mui/icons-material/Apple"
import MailOutlineRounded from "@mui/icons-material/MailOutlineRounded"
import { GoogleLogo } from "@timecalendar/design/components"
import type { SignInMethod } from "../data/accountSource"

/** The mark of a way to sign in, before an address. */
export function ProviderIconUI({ method }: { method: SignInMethod }) {
  if (method === "google") return <GoogleLogo />
  return method === "apple" ? <Apple /> : <MailOutlineRounded />
}
