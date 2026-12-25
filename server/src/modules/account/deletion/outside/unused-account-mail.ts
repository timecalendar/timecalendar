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
import { z } from "zod"

const TIMEOUT_MS = 20_000

/** Nobody can be written to at this address, now or later. */
export class AddressRefused extends OutsideError {}

/** Full or disabled, only for now: an email can arrive later. */
export class MailboxUnavailable extends OutsideError {}

/** Nodemailer changes any other address, and would write to somebody else. */
const ADDRESS = /^(?!\s)[^\p{Cc}<>]*[^\p{Cc}<>\s]@[^\p{Cc}<>\s]+$/u

/**
 * What a mail server says of a recipient that does not exist, has moved or is
 * not an address (RFC 3463). A 5xx alone is not enough: at the same command,
 * servers also refuse the sender, our network or our right to send. Nothing
 * follows the code directly: "550 5.1.1.23 is blocked" is about a network.
 */
const REFUSED_FOR_GOOD =
  /^(?:55\d[ -]5\.1\.(?:1|2|3|6|10)|501[ -]5\.1\.3)(?=\s|$)/

/**
 * Full or disabled. Both can end: Gmail also says 5.2.1 of a mailbox that
 * receives too much email, and 4.2.2 of one that is full.
 */
const FULL = /^(?:55\d[ -]5\.2\.[12]|45\d[ -]4\.2\.2)(?=\s|$)/

/** Numbers alone: they name nobody. */
const REPLY_NUMBERS = /^\d{3}(?:[ -]\d\.\d{1,3}\.\d{1,3}(?=\s|$))?/

/** The error of Nodemailer when the mail server refused the recipient. */
const RECIPIENT_ERROR = z.object({
  code: z.literal("EENVELOPE"),
  command: z.literal("RCPT TO"),
  response: z.string(),
})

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

  /**
   * Returns once the mail server accepted it. `AddressRefused` and
   * `MailboxUnavailable` are about this address alone: every other failure is one
   * of ours.
   */
  async send(address: string): Promise<void> {
    const { mail } = this.settings
    if (!mail) throw new OutsideError("The email is not configured")
    if (!ADDRESS.test(address)) throw new AddressRefused("Not an address")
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
      if (accepted.length === 0)
        throw new OutsideError("The mail server accepted no address")
    } catch (error) {
      if (error instanceof OutsideError) throw error
      // The message repeats the address.
      const refusal = RECIPIENT_ERROR.safeParse(error).data?.response ?? ""
      if (REFUSED_FOR_GOOD.test(refusal))
        throw new AddressRefused("The mail server refused the address")
      if (FULL.test(refusal))
        throw new MailboxUnavailable("The mailbox is full or disabled")
      throw new OutsideError(
        `The mail server failed: ${describeFailure(error)}`,
      )
    } finally {
      transport.close()
    }
  }
}

/**
 * What a person needs to look it up: "EENVELOPE, RCPT TO, 553". The rest of a
 * reply often repeats the address.
 */
const describeFailure = (error: unknown): string => {
  const read = (field: string, pattern: RegExp) => {
    const value: unknown =
      error instanceof Error ? Reflect.get(error, field) : undefined
    return typeof value === "string" ? pattern.exec(value)?.[0] : undefined
  }
  return [
    // Of Nodemailer, or of the network: `EAUTH`, `ECONNECTION`.
    read("code", /^[A-Z_]{1,30}$/) ?? "unknown",
    read("command", /^[A-Z ]{1,20}$/),
    read("response", REPLY_NUMBERS),
  ]
    .filter((part) => part !== undefined)
    .join(", ")
}
