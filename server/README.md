# TimeCalendar server

The NestJS API. To run it on your machine, see the [root README](../README.md).

## Delete a calendar on request

Nothing the server exposes over HTTP deletes a calendar. Several devices can hold the same one, so removing it in an
app only takes it off that device. A calendar that nobody opens is deleted after 365 days. Before that, support deletes
one with a command, when the person asks for it in writing.

1. The person must hold the calendar. What shows it is the id or the token of the calendar, taken from a message they
   sent. The contact form of the apps adds the ids of all their calendars, so ask which one they mean when there are
   several. Never look an id or a token up in our database or logs for them: that would delete somebody else's calendar
   on a name, a school or an email address.
2. Open a terminal in a running server container, in the server's folder, and start the command:

   ```sh
   npm run calendar:delete
   ```

   On your machine, run `npm run build` first. The command uses the database of `DATABASE_URL`.

3. Paste the whole id or token when the command asks for it, one calendar at a time. Do not put it on the command line,
   where the shell would keep it.
4. Read the day the calendar was last opened. A recent day means that a device still uses it, perhaps not this
   person's: ask them before you go on.
5. Type `delete` to confirm. Any other answer deletes nothing.

The classes, the subject colours, the change log and the notification links of the calendar go with it, and nothing can
bring them back. A device that still holds the calendar no longer receives its changes.

The command never prints the token, the id, the name or the school address of the calendar. Do not copy the token into
a ticket or a message.
