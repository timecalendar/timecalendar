import { Inject, Injectable } from "@nestjs/common"
import {
  RETENTION_UNUSED_ACCOUNT_MONTHS,
  RETENTION_UNUSED_ACCOUNT_WARNING_DAYS,
} from "config/constants"
import {
  DELETION_SETTINGS,
  type DeletionSettings,
} from "modules/account/deletion/deletion-settings"
import { OutsideError } from "modules/account/deletion/outside/outside-error"
import { createTransport } from "nodemailer"

const TIMEOUT_MS = 20_000

/** This address was refused, and the next one may be accepted. */
export class AddressRefused extends OutsideError {}

const months = RETENTION_UNUSED_ACCOUNT_MONTHS
const days = RETENTION_UNUSED_ACCOUNT_WARNING_DAYS

const SUBJECT =
  "Votre compte TimeCalendar est inutilisé / Your TimeCalendar account is unused"

// A session ends before that: the student may have to sign in again.
const TEXT = `Bonjour,

Votre compte TimeCalendar n’a pas été utilisé depuis ${months - 1} mois. Après ${months} mois, nous le supprimons avec tout ce qu’il contient.

Pour le garder, ouvrez TimeCalendar dans les ${days} jours. Si l’application vous le demande, reconnectez-vous.

Si vous n’en avez plus besoin, vous n’avez rien à faire. Vos téléphones et tablettes gardent leurs données.

Une question ? Écrivez à hello@timecalendar.app.

----

Hello,

Your TimeCalendar account has not been used for ${months - 1} months. After ${months} months, we delete it with everything in it.

To keep it, open TimeCalendar within ${days} days. If the app asks you to, sign in again.

If you no longer need it, you have nothing to do. Your phones and tablets keep their data.

A question? Write to hello@timecalendar.app.
`

/**
 * The email about an unused account. It has its own sender, registered with
 * Apple: Apple refuses any other for its hidden addresses. `MailerService` does
 * not fit: it writes the address in the log, and hides a failure.
 */
@Injectable()
export class UnusedAccountMail {
  constructor(
    @Inject(DELETION_SETTINGS) private readonly settings: DeletionSettings,
  ) {}

  get isConfigured(): boolean {
    return this.settings.mail !== null
  }

  /** Returns once the mail server accepted it. */
  async send(address: string): Promise<void> {
    const { mail } = this.settings
    if (!mail) throw new OutsideError("The email is not configured")
    const transport = createTransport({
      url: mail.url,
      connectionTimeout: TIMEOUT_MS,
      greetingTimeout: TIMEOUT_MS,
      socketTimeout: TIMEOUT_MS,
    })
    try {
      const { accepted } = await transport.sendMail({
        from: mail.from,
        // As an object: a text would be read as a list of addresses.
        to: { name: "", address },
        subject: SUBJECT,
        text: TEXT,
        headers: { "Auto-Submitted": "auto-generated" },
      })
      if (accepted.length === 0) throw new AddressRefused("Address refused")
    } catch (error) {
      if (error instanceof OutsideError) throw error
      // The message repeats the address.
      if (codeOf(error) === "EENVELOPE")
        throw new AddressRefused("The mail server refused an address")
      throw new OutsideError(`The mail server failed: ${codeOf(error)}`)
    } finally {
      transport.close()
    }
  }
}

/** Of Nodemailer, or of the network: `EAUTH`, `ECONNECTION`. */
const codeOf = (error: unknown): string => {
  const code =
    error instanceof Error && "code" in error ? error.code : undefined
  return typeof code === "string" && /^[A-Z_]{1,30}$/.test(code)
    ? code
    : "unknown"
}
