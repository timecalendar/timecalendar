import { inspect } from "node:util"

import { OutsideError } from "modules/account/deletion/outside/outside-error"
import {
  AddressRefused,
  MailboxUnavailable,
  UnusedAccountMail,
} from "modules/account/deletion/outside/unused-account-mail"
import { DeletionOutside } from "test-utils/account/deletion-outside"

const ADDRESS = "someone@example.test"

/** Against a mail server on this computer, never an error made by hand. */
describe.each([
  ["one command at a time", false],
  ["the whole envelope at once", true],
])("the email about an unused account, %s", (_, hasPipelining) => {
  const outside = new DeletionOutside()

  beforeAll(() => outside.start())
  afterAll(() => outside.stop())
  beforeEach(() => {
    outside.reset()
    outside.hasPipelining = hasPipelining
  })

  const send = (address = ADDRESS) =>
    new UnusedAccountMail(outside.settings).send(address)
  const failure = (address?: string) =>
    send(address).then(
      () => null,
      (error: Error) => error,
    )

  it("leaves for the address", async () => {
    await send()
    expect(outside.mails).toEqual([{ to: ADDRESS, text: expect.any(String) }])
  })

  it.each([
    "550 5.1.1 the mailbox does not exist",
    "550-5.1.1 the mailbox does not exist.\r\n550 5.1.1 Look for a mistake",
    "550 5.1.2 the domain does not exist",
    "553 5.1.3 bad address syntax",
    "551 5.1.6 the mailbox has moved",
    "550 5.1.10 the domain accepts no email",
    "501 5.1.3 bad address syntax",
    "550 5.1.1",
  ])("knows that the address is refused for good: %s", async (reply) => {
    outside.mailReplies.set("RCPT TO", reply)
    const error = await failure()
    expect(error).toBeInstanceOf(AddressRefused)
    expect(String(error)).not.toContain(ADDRESS)
  })

  it.each([
    "552 5.2.2 the mailbox is full",
    "552-5.2.2 the inbox is out of storage space and\r\n552 5.2.2 unavailable now",
    "452 4.2.2 the inbox is out of storage space",
    "452-4.2.2 the inbox is out of storage space and\r\n452 4.2.2 unavailable now",
    "550 5.2.1 the account is inactive",
    // Of a mailbox that somebody uses.
    "550 5.2.1 the user receives email at a rate that prevents more",
  ])(
    "knows that the mailbox is full or disabled, which can end: %s",
    async (reply) => {
      outside.mailReplies.set("RCPT TO", reply)
      const error = await failure()
      expect(error).toBeInstanceOf(MailboxUnavailable)
      expect(error).not.toBeInstanceOf(AddressRefused)
      expect(String(error)).not.toContain(ADDRESS)
    },
  )

  it.each([
    ["MAIL FROM", "550 5.1.1 no such sender"],
    ["MAIL FROM", "552 5.2.2 the mailbox of the sender is full"],
    ["MAIL FROM", "553 5.1.8 unknown sender"],
    ["MAIL FROM", "451 4.3.0 try again later"],
    ["RCPT TO", "450 4.2.1 the mailbox is busy"],
    ["RCPT TO", "451 4.7.1 try again later"],
    ["RCPT TO", "421 4.3.2 closing"],
    // The servers that judge the sender, or our rights, at this command.
    ["RCPT TO", "550 5.1.0 sender address rejected: user unknown"],
    ["RCPT TO", "550 5.1.8 sender address rejected: domain not found"],
    ["RCPT TO", "553 5.7.1 sender address rejected: not yours"],
    ["RCPT TO", "554 5.7.1 relay access denied"],
    ["RCPT TO", "550 5.7.1 your network is on a block list"],
    ["RCPT TO", "552 5.2.3 the message is too long"],
    // The address of a network, and no code of RFC 3463.
    ["RCPT TO", "550 5.1.1.23 is on a block list"],
    ["RCPT TO", "550 5.1.10.4 is on a block list"],
    ["RCPT TO", "552 5.2.2.10 sends too much"],
    ["RCPT TO", "550 5.2.1.10 sends too much"],
    ["RCPT TO", "452 4.2.2.10 sends too much"],
    ["RCPT TO", "501 5.1.3.7 is on a block list"],
    // A 501 is about a wrong command, except with the code of a wrong address.
    ["RCPT TO", "501 5.1.1 wrong command"],
    ["RCPT TO", "501 5.5.4 wrong command"],
    // Without a code of RFC 3463, nothing says who was refused.
    ["RCPT TO", "550 relay not permitted"],
    // Only the start of a reply counts: the rest can be about somebody else.
    ["RCPT TO", "550 refused, the next server said 550 5.1.1 unknown"],
    ["RCPT TO", "550-refused, the next server said\r\n550 5.1.1 unknown"],
    ["RCPT TO", "451 try later, the next server said 452 4.2.2 full"],
    ["RCPT TO", "451-try later, the next server said\r\n451 4.2.2 full"],
    ["RCPT TO", "550 blocked, see our website"],
    ["RCPT TO", "530 authentication required"],
    ["RCPT TO", "503 bad sequence of commands"],
    ["DATA", "550 5.1.1 not now"],
    ["DATA", "554 5.7.1 the message is refused"],
    [".", "550 5.1.1 the message is refused"],
  ])("takes it as a failure of ours: %s, %s", async (command, reply) => {
    outside.mailReplies.set(command, reply)
    const error = await failure()
    expect(error?.name).toBe("OutsideError")
    expect(error).not.toBeInstanceOf(AddressRefused)
    expect(error).not.toBeInstanceOf(MailboxUnavailable)
    expect(String(error)).toMatch(/The mail server failed: E[A-Z]+/)
    expect(String(error)).not.toContain(ADDRESS)
  })

  it.each([
    ["RCPT TO", `553 <${ADDRESS}> address unknown`, "RCPT TO, 553"],
    ["RCPT TO", `550-${ADDRESS} is\r\n550 unknown`, "RCPT TO, 550"],
    ["RCPT TO", `554 5.7.1 <${ADDRESS}>: denied`, "RCPT TO, 554 5.7.1"],
    ["RCPT TO", "550 5.1.1.23 is on a block list", "RCPT TO, 550"],
    ["MAIL FROM", `550 5.1.1 no ${ADDRESS}`, "MAIL FROM, 550 5.1.1"],
    ["DATA", `451 4.3.0 not for ${ADDRESS}`, "DATA, 451 4.3.0"],
  ])(
    "says at which command and with which numbers, never the reply: %s, %s",
    async (command, reply, said) => {
      outside.mailReplies.set(command, reply)
      expect((await failure())?.message).toBe(
        `The mail server failed: EENVELOPE, ${said}`,
      )
    },
  )

  it.each([
    `550 5.1.1 <${ADDRESS}> is unknown`,
    `552 5.2.2 <${ADDRESS}> is full`,
    `553 <${ADDRESS}> address unknown`,
  ])(
    "does not carry the error of the mail server, which holds the address: %s",
    async (reply) => {
      outside.mailReplies.set("RCPT TO", reply)
      const error = await failure()
      expect(error).toBeInstanceOf(OutsideError)
      expect(error).not.toHaveProperty("cause")
      expect(inspect(error, { depth: null })).not.toContain(ADDRESS)
    },
  )

  it("takes a server that does not answer as a failure of ours", async () => {
    outside.down.add("mail")
    expect(await failure()).not.toBeInstanceOf(AddressRefused)
    expect(await failure()).not.toBeNull()
  })

  it.each([
    " ",
    " @example.test",
    " someone@example.test",
    "someone @example.test",
    "someone",
    "@example.test",
    "someone@",
    "some\u0000one@a.test",
  ])(
    "does not ask the mail server about %j, which is no address",
    async (address) => {
      expect(await failure(address)).toBeInstanceOf(AddressRefused)
      expect(outside.mailCommands).toEqual([])
    },
  )

  it("still writes to a quoted name with a space", async () => {
    await send('"some one"@example.test')
    expect(outside.mails).toHaveLength(1)
  })

  // Nodemailer takes these characters out, and would write to somebody else.
  it("never writes to an address made from another one", async () => {
    expect(await failure("some<one>@a.test")).toBeInstanceOf(AddressRefused)
    expect(outside.mailCommands).toEqual([])
  })
})
