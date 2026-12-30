"""The made-up timetable of the Apple Watch trial.

python3 change.py          changes the next class (room, or room and hour) and writes timetable.ics
python3 change.py --write  writes timetable.ics without a change
"""
import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

HERE = Path(__file__).parent
PARIS = timezone(timedelta(hours=1))  # winter time, the trial ends in January
FIRST_DAY = datetime(2026, 12, 31, tzinfo=PARIS)
DAYS = 21
HOURS = (9, 13, 17)
NAMES = ("Algorithmique", "Bases de données", "Anglais", "Réseaux", "Statistiques")
ROOMS = ("B204", "A112", "C301", "Amphi 2", "D018", "B107", "A215")
# The server looks every 30 minutes: a class that starts sooner could be missed.
MARGIN = timedelta(minutes=75)


def classes(changes):
    for i in range(DAYS * len(HOURS)):
        day, slot = divmod(i, len(HOURS))
        uid = f"trial-{i:03d}@example.com"
        start = FIRST_DAY + timedelta(days=day, hours=HOURS[slot])
        room = ROOMS[i % len(ROOMS)]
        for change in changes:
            if change["uid"] == uid:
                room = change["room"]
                start += timedelta(minutes=change["later"])
        yield uid, NAMES[i % len(NAMES)], start, room


def write(changes, now):
    stamp = lambda d: d.astimezone(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//TimeCalendar//Watch trial//EN"]
    for uid, name, start, room in classes(changes):
        lines += ["BEGIN:VEVENT", f"UID:{uid}", f"DTSTAMP:{stamp(now)}", f"DTSTART:{stamp(start)}",
                  f"DTEND:{stamp(start + timedelta(minutes=90))}", f"SUMMARY:{name}", f"LOCATION:{room}", "END:VEVENT"]
    lines.append("END:VCALENDAR")
    (HERE / "timetable.ics").write_bytes(("\r\n".join(lines) + "\r\n").encode())


def main():
    log = HERE / "changes.json"
    changes = json.loads(log.read_text()) if log.exists() else []
    now = datetime.now(timezone.utc)
    if "--write" not in sys.argv:
        uid, name, start, room = next(c for c in classes(changes) if c[2] > now + MARGIN)
        n = len(changes) + 1
        new_room = ROOMS[(ROOMS.index(room) + 1 + n % 3) % len(ROOMS)]
        later = 30 if n % 3 == 0 else 0
        changes.append({"n": n, "at": now.isoformat(timespec="seconds"), "uid": uid, "name": name,
                        "start": start.isoformat(), "from": room, "room": new_room, "later": later})
        log.write_text(json.dumps(changes, indent=2, ensure_ascii=False) + "\n")
        print(f"change {n}: {name} {start:%d/%m %H:%M}, {room} -> {new_room}, {later} min later")
    write(changes, now)


main()
