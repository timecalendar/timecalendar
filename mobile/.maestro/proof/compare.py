"""Compares the rows of the phone's database after each journey of the proof."""
import json
import sqlite3
import sys
from pathlib import Path

root = Path(sys.argv[1])
failures = []


def rows(journey, table):
    db = sqlite3.connect(root / journey / "timecalendar.db")
    db.row_factory = sqlite3.Row
    found = [dict(row) for row in db.execute(f"select * from {table} order by 1")]
    db.close()
    return found


def check(name, ok):
    print(("ok      " if ok else "DIFFERS ") + name)
    if not ok:
        failures.append(name)


first = None
for journey in ("1-created", "2-tasks", "3-home", "4-after-restart"):
    print(f"== {journey}")
    try:
        events, tasks = rows(journey, "personal_events"), rows(journey, "checklist_items")
    except sqlite3.Error as error:
        check(f"{journey}: {error}", False)
        continue
    for row in events + tasks:
        print("  ", json.dumps(row, ensure_ascii=False))
    texts = sorted(task["content"] for task in tasks)
    check(f"{journey}: one event", [e["title"] for e in events] == ["Study group"])
    check(f"{journey}: two tasks", texts == ["Book the room", "Print the plan"])
    first = first or (events, tasks)
    check(f"{journey}: every row as at the start", (events, tasks) == first)
print("RESULT", "as expected" if not failures else f"{len(failures)} differ")
sys.exit(1 if failures else 0)
