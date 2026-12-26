"""Puts the timers in the app of this branch. Proof only, never merged. Every anchor must be there."""
import re
from pathlib import Path

SRC = Path(__file__).resolve().parent.parent / "src"
IMPORT = 'import { Draws, spent } from "@/proof/spent"\n'


def edit(name, *pairs, head=IMPORT):
    file = SRC / name
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f"{name}: {text.count(old)} times {old!r}")
        text = text.replace(old, new)
    file.write_text(head + text)


def timed(name, *functions):
    """`export function x(` becomes a function that counts the time of the one there was."""
    file = SRC / name
    text = file.read_text()
    for function in functions:
        found = re.findall(rf"^export function {function}\b", text, re.M)
        if len(found) != 1:
            raise SystemExit(f"{name}: {function}")
        text = re.sub(rf"^export function {function}\b", f"function {function}Untimed", text, flags=re.M)
        text += f'\nexport function {function}(...args: any[]): any {{\n  return spent("{function}", () => ({function}Untimed as any)(...args))\n}}\n'
    file.write_text(IMPORT + text)


edit("db/index.ts", ("export const db = drizzle(expoDb)", "timeDatabase(expoDb)\nexport const db = drizzle(expoDb)"),
     head='import { timeDatabase } from "@/proof/spent"\n')
edit("db/table-changes.ts", ("      follower.onSettled?.()", '      spent(`tell:${[...follower.names].join("+")}`, () => follower.onSettled?.())'))
edit("features/calendar/data/calendar-window-reader.ts",
     ("import { intersectsRange, uniqueByUid }", "import { intersectsRange, uniqueByUid }"),
     ("}: Parameters<CalendarWindowReader>[0]): CalendarWindowRead => {", '}: Parameters<CalendarWindowReader>[0]): CalendarWindowRead => spent("window-read", () => {'),
     ("  return read\n}\n", "  return read\n})\n"))
edit("features/calendar/data/calendar-window-store.ts",
     ("        sameValue(entry.events, events) &&", '        spent("window-compare", () => sameValue(entry.events, events)) &&'))
timed("features/calendar/data/page-presentation.ts", "buildPagePresentation")
timed("features/calendar/data/target-conflicts.ts", "planTargetConflicts")
timed("features/calendar/data/event-decoder.ts", "decodeSyncedEventRows", "decodePersonalEventRows")
timed("features/personal-events/data/dates.ts", "datesInRange", "nextDates", "listDates", "firstDates", "datesForTasks")
timed("features/widgets/data/snapshot.ts", "selectWidgetEvents", "buildWidgetSnapshot")
timed("features/class-reminders/data/planner.ts", "planClassReminders")
timed("features/event-checklists/data/timetable.ts", "loadTimetable")

edit("features/calendar/renderer/owned-calendar-shell.tsx",
     ("      <CalendarPage\n", '      <Draws id={page.committed ? "page-shown" : "page-beside"}>\n      <CalendarPage\n'),
     ("        handlers={handlers}\n        t={t}\n      />\n", "        handlers={handlers}\n        t={t}\n      />\n      </Draws>\n"),
     ("      <OwnedCalendarDateHeader\n", '      <Draws id="calendar-dates">\n      <OwnedCalendarDateHeader\n'),
     ('        todayLabel={t("calendar.today")}\n      />\n', '        todayLabel={t("calendar.today")}\n      />\n      </Draws>\n'),
     ("      <OwnedCalendarAllDayOverlay\n", '      <Draws id="calendar-all-day">\n      <OwnedCalendarAllDayOverlay\n'),
     ("          setChooser(tiles)\n        }}\n      />\n", "          setChooser(tiles)\n        }}\n      />\n      </Draws>\n"))

for route, screen, path in (("(home)", "HomeScreen", "home"), ("calendar", "CalendarScreen", "calendar"), ("settings", "SettingsScreen", "settings")):
    (SRC / "app/(tabs)" / route / "index.tsx").write_text(
        f'{IMPORT}import {{ {screen} }} from "@/features/{path}/ui"\n\n'
        f'export default function Tab() {{\n  return (\n    <Draws id="{path}">\n      <{screen} />\n    </Draws>\n  )\n}}\n')

runtimes = ["OtaUpdateRuntime", "MigrationReportRuntime", "StartupSync", "PendingCalendarDeletesRuntime",
            "ActivityRuntime", "WidgetRuntime", "NotificationRuntime", "NotificationTapRouting", "ClassRemindersRuntime"]
edit("app/_layout.tsx",
     *[(f"                <{name} />\n", f'                <Draws id="{name}"><{name} /></Draws>\n') for name in runtimes],
     ("      <KeyboardProvider>{children}</KeyboardProvider>", '      <KeyboardProvider><Draws id="app">{children}</Draws></KeyboardProvider>'),
     head='import "@/proof/journey"\n' + IMPORT)
