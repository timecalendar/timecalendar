"""How long a touch waits, on one emulator. Proof only, never merged.
Usage: speed.py OUT APPS try|forwards|backwards STARTS
Of the builds in APPS, takes the first one that starts, and keeps what the others said."""
import json
import re
import sqlite3
import statistics
import subprocess
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

out, apps, order, starts = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3], int(sys.argv[4])
APP = "fr.samuelprak.timecalendar.dev"
DATA = f"/data/data/{APP}/files/SQLite"
out.mkdir(parents=True, exist_ok=True)


def adb(*args, check=True):
    done = subprocess.run(["adb", *args], capture_output=True, text=True, timeout=300)
    if check and done.returncode:
        raise SystemExit(f"adb {args}: {done.stdout} {done.stderr}")
    return done.stdout


shell = lambda command, check=True: adb("shell", command, check=check)
stop = lambda: shell(f"am force-stop {APP}")
iso = lambda at: at.strftime("%Y-%m-%dT%H:%M:%S.000Z")


def read_seed():
    """The database of the app, once its classes are in it."""
    to = out / "seed"
    to.mkdir(exist_ok=True)
    for name in ("db", "db-wal", "db-shm"):
        (to / f"timecalendar.{name}").unlink(missing_ok=True)
        adb("pull", f"{DATA}/timecalendar.{name}", str(to), check=False)
    if not (to / "timecalendar.db").exists():
        return None
    db = sqlite3.connect(to / "timecalendar.db")
    try:
        db.execute("PRAGMA wal_checkpoint(TRUNCATE)")
        return to / "timecalendar.db" if db.execute("SELECT count(*) FROM calendar_events").fetchone()[0] else None
    except sqlite3.DatabaseError:
        return None
    finally:
        db.close()


def seed(kind, apk):
    """The data of the developer screen, which also sets the clock of the app. None when
    this build does not start: its log says why."""
    adb("uninstall", APP, check=False)
    adb("install", "-r", str(apk))
    adb("logcat", "-c")
    shell(f"am start -W -a android.intent.action.VIEW -d 'timecalendar-dev://dev-screenshot?locale=fr&theme=light&screen=home' {APP}")
    for _ in range(12):
        time.sleep(10)
        if read_seed():
            time.sleep(15)
            stop()
            return read_seed()
    log = adb("logcat", "-d", "-v", "epoch")
    (out / f"{kind}-does-not-start.log").write_text(log)
    (out / f"{kind}-does-not-start.png").write_bytes(subprocess.run(["adb", "exec-out", "screencap", "-p"], capture_output=True).stdout)
    print(f"{kind}: no classes after 120 s. Files:", shell(f"ls -l {DATA}", check=False), "process:", shell(f"pidof {APP}", check=False), flush=True)
    said = [line for line in log.splitlines() if re.search(r"ReactNativeJS|AndroidRuntime|FATAL|JavascriptException|hermes|DEBUG  *:|libc  *:", line)]
    print("\n".join(line[:600] for line in said[:80]), flush=True)
    return None


def push(file):
    owner = shell(f"stat -c %u:%g {DATA}").strip()
    shell(f"rm -f {DATA}/timecalendar.db-wal {DATA}/timecalendar.db-shm")
    adb("push", str(file), f"{DATA}/timecalendar.db")
    shell(f"chown {owner} {DATA}/timecalendar.db; restorecon -R {DATA}")


def fill(source, to, classes, series):
    """`classes` classes, 18 a week, so that the screens show the same ones whatever the
    number; 300 events and 10 in the week on screen; the weekly series."""
    to.write_bytes(source.read_bytes())
    db = sqlite3.connect(to)
    db.row_factory = sqlite3.Row
    first = [dict(row) for row in db.execute("SELECT * FROM calendar_events")]
    move = lambda text, weeks: iso(datetime.fromisoformat(text.replace("Z", "+00:00")) + timedelta(weeks=weeks))
    after = 22
    before = round(classes / len(first)) - after - 1
    for weeks in [*range(-before, 0), *range(1, after + 1)]:
        for row in first:
            new = {**row, "uid": f"{row['uid']}-{weeks}", "starts_at": move(row["starts_at"], weeks), "ends_at": move(row["ends_at"], weeks)}
            db.execute(f"INSERT INTO calendar_events ({','.join(new)}) VALUES ({','.join('?' * len(new))})", list(new.values()))
    db.execute("DELETE FROM personal_events")

    def event(uid, title, at, repeat=None):
        db.execute(
            "INSERT INTO personal_events (uid, title, color, starts_at, ends_at, exported_at, repeat) VALUES (?,?,'#1E88E5',?,?,?,?)",
            (uid, title, iso(at), iso(at + timedelta(hours=1)), "2026-10-01T08:00:00.000Z", repeat),
        )

    start = datetime(2026, 3, 1, 8, tzinfo=timezone.utc)
    for i in range(300):
        event(f"event-{i}", f"Rendez-vous {i}", start + timedelta(days=i, hours=i % 9))
    for i in range(10):
        event(f"week-{i}", f"Semaine {i}", datetime(2026, 10, 12 + i % 5, 8 if i < 5 else 14, tzinfo=timezone.utc))
    for i in range(series):
        at = datetime(2026, 9, 7, 6, tzinfo=timezone.utc) + timedelta(days=i % 5, hours=i % 12)
        rule = {"from": iso(at)[:10], "shift": 0, "every": 1, "unit": "week", "weekdays": None, "until": "2027-06-30", "zone": "Europe/Paris"}
        event(f"series-{i}", f"Chaque semaine {i}", at, json.dumps(rule))
    db.commit()
    count = lambda table: db.execute(f"SELECT count(*) FROM {table}").fetchone()[0]
    print(to.name, {table: count(table) for table in ("calendar_events", "personal_events", "checklist_items")}, flush=True)
    db.close()


def launch(activity, file):
    """One cold start on a fresh database, and what the app says."""
    stop()
    time.sleep(1)
    push(file)
    adb("logcat", "-c")
    shell(f"am start -W -n {activity}")
    for _ in range(120):
        time.sleep(1)
        log = adb("logcat", "-d", "-v", "epoch")
        if "PROOF done" in log or "PROOF failed" in log:
            break
    lines = []
    for line in log.splitlines():
        if "PROOF failed" in line:
            print(line, flush=True)
        found = re.search(r"PROOF (\[.*\])", line)
        if found:
            lines.append(json.loads(found[1]))
    return lines


def grouped(launches):
    by_name = {}
    for lines in launches:
        for _, name, kind, value in lines:
            if kind == "found":
                by_name.setdefault(name, []).append(value)
    return by_name


adb("root"); adb("wait-for-device")
time.sleep(3)
shell("settings put global hide_error_dialogs 1")
seeded = None
for kind in ("plain", "counting", "profiling", "wrapped"):
    for apk in (apps / kind).glob("*.apk"):
        seeded = seeded or seed(kind, apk)
        if seeded and not (out / "build.txt").exists():
            (out / "build.txt").write_text(kind)
            print("Measured build:", kind, flush=True)
if not seeded:
    raise SystemExit("No build starts")
files = {"few": (500, 0), "series": (500, 60), "many": (5000, 0)}
for case, (classes, series) in files.items():
    files[case] = out / f"with-{case}.db"
    fill(seeded, files[case], classes, series)
shell("svc wifi disable; svc data disable")
shell(f"pm grant {APP} android.permission.POST_NOTIFICATIONS", check=False)
shell("logcat -G 8M", check=False)

activity = shell(f"cmd package resolve-activity --brief {APP}").split()[-1]
if order == "try":
    launch(activity, files["few"])
    lines = launch(activity, files["few"])
    (out / "try.json").write_text(json.dumps(lines))
    print(len(lines), "lines, the last one:", str(lines[-1:])[:200])
    raise SystemExit(0 if lines and lines[-1][1] == "add-task-sheet" else "It did not say everything")
results = {}
for case in files if order == "forwards" else reversed(files):
    # The first start is not counted: Android still prepares the app.
    launch(activity, files[case])
    results[case] = [launch(activity, files[case]) for _ in range(starts)]
    (out / f"{case}.png").write_bytes(subprocess.run(["adb", "exec-out", "screencap", "-p"], capture_output=True).stdout)
    (out / "results.json").write_text(json.dumps(results))
    print(f"\n{case}: median (worst) of the longest wait, of all the work, of the write", flush=True)
    for name, values in grouped(results[case]).items():
        cells = [f"{statistics.median(v[key] for v in values):7.1f} ({max(v[key] for v in values):.0f})" for key in ("longest", "ready", "write")]
        print(f"{name:22} {len(values):3}", *cells, flush=True)
if not all(lines and lines[-1][1] == "add-task-sheet" for case in results for lines in results[case]):
    raise SystemExit("A start did not say everything")
