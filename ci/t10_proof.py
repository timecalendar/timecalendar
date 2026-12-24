"""Temporary: plays "a cancelled exam that later returns" and takes pictures."""
import json, os, re, subprocess, sys, time, urllib.request
import xml.etree.ElementTree as ET

OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
API = "http://127.0.0.1:3005"
APP = "fr.samuelprak.timecalendar.dev"
FEED = f"t10-{int(time.time())}"
WEEK = (int(time.time()) - 4 * 86400) // (7 * 86400) + 1
UID = f"test-feed-physics-{WEEK}"


def adb(*args, limit=60):
    return subprocess.run(["timeout", str(limit), "adb", *args], capture_output=True).stdout


def sh(cmd, limit=60):
    return adb("shell", cmd, limit=limit).decode(errors="replace")


def call(method, path, body=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(API + path, data, {"content-type": "application/json"}, method=method)
    with urllib.request.urlopen(req, timeout=60) as r:
        text = r.read().decode()
    print(method, path, text[:200], flush=True)
    return json.loads(text) if text else None


def nodes():
    sh("uiautomator dump /sdcard/u.xml")
    raw = adb("exec-out", "cat", "/sdcard/u.xml")
    try:
        root = ET.fromstring(raw)
    except ET.ParseError:
        return []
    found = []
    for n in root.iter("node"):
        a = list(map(int, re.findall(r"-?\d+", n.get("bounds"))))
        found.append((n.get("text") or "", n.get("content-desc") or "", n.get("resource-id").split("/")[-1],
                      (a[0] + a[2]) // 2, (a[1] + a[3]) // 2, a))
    # Android itself is slow on this runner: "Pixel Launcher isn't responding".
    for n in found:
        if n[2] == "aerr_wait":
            print("closed a dialog of Android", flush=True)
            sh(f"input tap {n[3]} {n[4]}")
            return []
    return found


def match(what, all_nodes):
    exact = [n for n in all_nodes if what in n[:3]]
    return exact or [n for n in all_nodes if any(what.lower() in s.lower() for s in n[:3])]


def shot(name):
    with open(f"{OUT}/{name}.png", "wb") as f:
        f.write(adb("exec-out", "screencap", "-p"))
    print("picture", name, flush=True)


def fail(why):
    shot("FAILED")
    with open(f"{OUT}/FAILED.txt", "w") as f:
        f.write(why + "\n" + "\n".join(map(str, (n for n in nodes() if any(n[:3])))))
    with open(f"{OUT}/logcat.txt", "wb") as f:
        f.write(adb("logcat", "-d", "-t", "3000"))
    sys.exit("FAILED: " + why)


def see(what, limit=60, absent=False):
    end = time.time() + limit
    while time.time() < end:
        all_nodes = nodes()
        hits = match(what, all_nodes)
        if all_nodes and bool(hits) != absent:
            print("ok:", "not on screen:" if absent else "on screen:", what, flush=True)
            return hits[0] if hits else None
        time.sleep(0.5)
    fail(("still there: " if absent else "never seen: ") + what)


def tap(what, limit=60):
    n = see(what, limit)
    sh(f"input tap {n[3]} {n[4]}")


def go(path):
    sh(f"am start -W -a android.intent.action.VIEW -d 'timecalendar-dev://{path}' {APP}")
    time.sleep(3)


def restart(path):
    sh(f"am force-stop {APP}")
    go(path)


def lang(tag):
    sh(f"cmd locale set-app-locales {APP} --user 0 --locales {tag}")


for s in ("window_animation_scale", "transition_animation_scale", "animator_duration_scale"):
    sh(f"settings put global {s} 0")
sh("settings put global hide_error_dialogs 1")
sh(f"pm grant {APP} android.permission.POST_NOTIFICATIONS")
sh("settings put system time_12_24 24")
sh("cmd uimode night no")
lang("fr-FR")

for _ in range(40):  # after its boot Android is busy for some minutes
    if float(open("/proc/loadavg").read().split()[0]) < os.cpu_count():
        break
    time.sleep(5)

# --- The journey -------------------------------------------------------------
made = call("POST", "/calendars", {
    "url": f"http://127.0.0.1:3005/__e2e/ical/feeds/{FEED}.ics",
    "schoolName": "Test", "name": "Test", "customData": None})
go(f"dev-import?token={made['token']}")
time.sleep(12)
go(f"event-details/{UID}")
tap("event-details-more", 90)
tap("Marquer comme examen")
time.sleep(1)
if match("Cette séance", nodes()):
    tap("OK")
time.sleep(2)
go("tasks")
see("Physique TD")
see("Examens sans cours", 5, absent=True)
shot("1-before-under-upcoming-exams")

call("PUT", f"/__e2e/ical/feeds/{FEED}/version/cancelled")
restart("tasks")
see("Examens sans cours", 120)
see("Physique TD")
time.sleep(4)
shot("2-class-gone-listed-apart")
go(f"task-add?eventUid=test-feed-maths-{WEEK}")
see("task-add-content-input")
sh("input text 'Fiche%sde%srevision'")
time.sleep(1)
tap("task-add-save")
see("Fiche de revision")
see("Examens sans cours")
time.sleep(1)
chip = next((n for n in nodes() if re.fullmatch(r"Examens \d+.*", n[0] or n[1])), None) or fail("no filter")
sh(f"input tap {chip[3]} {chip[4]}")
time.sleep(1)
see("Examens sans cours", 10)
see("Fiche de revision", 10, absent=True)
shot("3a-filter-exams")
chip = next(n for n in nodes() if re.fullmatch(r"Tâches \d+.*", n[0] or n[1]))
sh(f"input tap {chip[3]} {chip[4]}")
time.sleep(1)
see("Fiche de revision", 10)
see("Examens sans cours", 10, absent=True)
shot("3b-filter-tasks")
tap("Tout")
see("Examens sans cours", 10)
shot("3c-filter-all")

go("")
time.sleep(4)
if any("Physique TD" in n[0] + n[1] for n in nodes()):
    print("NOTE: Home shows a Physique TD, look at the picture")
shot("4-home-says-nothing")
go("tasks")

tap("tasks-hub-lost-exam-remove")
undo = see("Annuler", 5)
shot("5-removed-with-undo")
sh(f"input tap {undo[3]} {undo[4]}")
see("Examens sans cours", 20)
shot("6-after-undo")

restart("tasks")
see("Examens sans cours")
call("PUT", f"/__e2e/ical/feeds/{FEED}/version/back")
restart("tasks")
see("Examens sans cours", 120, absent=True)
see("Physique TD")
time.sleep(4)
shot("7-class-back-under-upcoming-exams")

# --- The stories: both languages, dark, large text ---------------------------
for tag, short, title in (("fr-FR", "fr", "Examens sans cours"), ("en-US", "en", "Exams without a class")):
    lang(tag)
    for look, night, scale in (("light", "no", "1.0"), ("dark", "yes", "1.0"), ("large-text", "no", "2.0")):
        sh(f"cmd uimode night {night}")
        sh(f"settings put system font_scale {scale}")
        for story in ("usual", "long-strings"):
            restart(f"developer/gallery/exams-without-class--{story}")
            see(title)
            time.sleep(1)
            shot(f"story-{story}-{short}-{look}")
sh("settings put system font_scale 1.0")
sh("cmd uimode night no")
print("DONE")
