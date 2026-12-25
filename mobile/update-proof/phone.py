"""Temporary proof: one phone, driven through adb."""
import html, json, os, re, sqlite3, subprocess, time, shutil
OUT = os.environ.get("OUT", "/tmp/out"); os.makedirs(OUT, exist_ok=True)
P = "fr.samuelprak.timecalendar.dev"; CH = "com.android.chrome"; API = "/tmp/api.log"; HERE = os.path.dirname(__file__)
FIRST = "onboarding-next|onboarding-welcome-cta|onboarding-school-account"
class Missing(Exception): pass
def say(*a): print("   ", *a, flush=True)
def check(ok, what):
    say("OK " if ok else "KO ", what)
    if not ok: raise AssertionError(what)
def mode(m): open(API + ".mode", "w").write(m)
def requests(since=0): # by the clock of the runner, in ms
    return [r for r in map(json.loads, open(API).read().split("\n")[:-1]) if r["from"] >= since]
now = lambda: int(time.time() * 1000)
def until(what, f, s=60, every=.2):
    began = time.time()
    while time.time() - began < s:
        v = f()
        if v: return v
        time.sleep(every)
    raise Missing(f"waited {s} s in vain for: {what}")
def student(*a):
    r = subprocess.run(["node", f"{HERE}/student.mjs", *map(str, a)], capture_output=True, text=True, timeout=120)
    if r.returncode: raise Exception(r.stderr[-900:])
    return r.stdout
class Phone:
    def __init__(self, serial, name=""):
        self.s, self.name = serial, name or serial
        self.adb("root"); time.sleep(3); self.adb("wait-for-device", t=60)
        self.sh("settings put global hide_error_dialogs 1"); self.sh("echo 'chrome --disable-fre --no-default-browser-check --no-first-run' > /data/local/tmp/chrome-command-line")
        self.sh(f"am set-debug-app --persistent {CH}"); self.sh(f"pm grant {CH} android.permission.POST_NOTIFICATIONS"); self.adb("logcat", "-G", "16M"); self.reverse()
    def adb(self, *a, t=30, b=False):
        try: r = subprocess.run(["adb", "-s", self.s, *a], capture_output=True, timeout=t)
        except subprocess.TimeoutExpired: return b"" if b else ""
        return r.stdout if b else (r.stdout + r.stderr).decode("utf8", "replace")
    def sh(self, c, t=30): return self.adb("shell", c, t=t)
    def reverse(self):
        for p in (37293, 37295): self.adb("reverse", f"tcp:{p}", f"tcp:{p}")
    def dump(self):
        self.sh("rm -f /sdcard/w.xml; uiautomator dump /sdcard/w.xml >/dev/null 2>&1", 25); x = self.sh("cat /sdcard/w.xml"); out = []
        for n in re.findall(r"<node [^>]*>", x):
            g = lambda k: html.unescape((re.search(rf' {k}="([^"]*)"', n) or [0, ""])[1])
            out.append(dict(id=g("resource-id"), text=g("text"), desc=g("content-desc"), b=[int(v) for v in re.findall(r"\d+", g("bounds"))] or [0]*4))
        return out
    def find(self, p, ns=None):
        for n in ns if ns is not None else self.dump():
            if any(re.search(p, n[k]) for k in ("id", "text", "desc")) and n["b"][2] > n["b"][0] and n["b"][3] > n["b"][1]: return n
    def seen(self): return [n['id'].split('/')[-1] or n['text'] or n['desc'] for n in self.dump() if n['id'] or n['text'] or n['desc']][:60]
    def wait(self, p, s=40):
        end = time.time() + s
        while time.time() < end:
            n = self.find(p)
            if n: return n
            time.sleep(.3)
        raise Missing(f"{self.name}: {p} not in {self.seen()}")
    def gone(self, p, s=20):
        end = time.time() + s
        while time.time() < end:
            if not self.find(p): return
            time.sleep(.3)
        raise Missing(f"{self.name}: {p} is still there")
    def at(self, n): b = n["b"]; return (b[0]+b[2])//2, (b[1]+b[3])//2
    def tap(self, p, s=40): x, y = self.at(self.wait(p, s)); self.sh(f"input tap {x} {y}")
    def shot(self, n): open(f"{OUT}/{n}-{self.name}.png", "wb").write(self.adb("exec-out", "screencap -p", b=True))
    def type(self, p, text, clear=False):
        self.tap(p); time.sleep(1.2)
        if clear: self.sh("input keyevent 123"); self.sh("input keyevent " + "67 " * 60)
        self.sh(f"input text '{text.replace(' ', '%s')}'"); time.sleep(.7)
    def install(self, apk): r = self.adb("install", "-r", "-d", apk, t=300); check("Success" in r, f"{self.name}: installed {apk.split('/')[-1]}" + ("" if "Success" in r else r))
    def stop(self): self.sh(f"am force-stop {P}")
    def start(self): self.sh(f"am start -n {P}/.MainActivity")
    def home(self): self.sh("input keyevent 3")
    def link(self, u): self.sh(f"am start -W -a android.intent.action.VIEW -d 'timecalendar-dev://{u}' {P}")
    def clear(self): self.sh(f"am force-stop {CH}"); self.sh(f"pm clear {P}"); time.sleep(2); self.sh(f"pm grant {P} android.permission.POST_NOTIFICATIONS")
    def picker(self):
        for turn in range(3):
            self.clear(); self.start()
            try: self.wait(FIRST, 60); break
            except Missing: say(self.name, "a clean start showed nothing, again")
        for _ in range(6):
            n = self.wait(FIRST, 60)
            if "school-account" in n["id"]: return
            x, y = self.at(n); self.sh(f"input tap {x} {y}"); time.sleep(1.5)
        self.wait("onboarding-school-account", 60)
    def login(self, email, tapped=False):
        """Up to the last key of the sign-in page."""
        self.tap("account-sign-in-email"); self.wait("^username$|/username$", 60); self.type("username$", email); self.type("password$", "timecalendar-local")
    def enter(self): self.sh("input keyevent 66")
    def clock(self): # what to add to the clock of the runner
        a = now(); d = int(self.sh("date +%s%3N").strip() or 0); return d - (a + now()) // 2
    def said(self, since): # by the clock of the phone
        out = []
        for l in self.adb("logcat", "-d", "-s", "ReactNativeJS:V", t=60).split("\n"):
            m = re.search(r" (\{.*\})", l)
            if m:
                try: v = json.loads(m[1])
                except ValueError: continue
                if v["at"] >= since: out.append(v)
        return out
    def loop(self, command, name="loop"): # until quiet()
        self.sh("rm -f /data/local/tmp/quiet"); return subprocess.Popen(["adb", "-s", self.s, "shell", f"while [ ! -f /data/local/tmp/quiet ]; do {command}; done"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    def quiet(self, p): self.sh("touch /data/local/tmp/quiet"); p.wait(timeout=30)
    def counts(self):
        """The items of the phone, read from a copy of its database."""
        d = f"/tmp/db-{self.s}"; shutil.rmtree(d, ignore_errors=True); os.makedirs(d)
        for f in ("timecalendar.db", "timecalendar.db-wal"): self.adb("pull", f"/data/data/{P}/files/SQLite/{f}", d)
        db = sqlite3.connect(f"{d}/timecalendar.db"); out = {t: db.execute(f"select count(*) from {t}").fetchone()[0] for t in ("user_calendars", "personal_events", "checklist_items", "subject_overrides", "class_marks", "calendar_events", "sync_queue", "sync_download_records")}
        db.close(); return out
FULL = dict(user_calendars=5, personal_events=200, checklist_items=500, subject_overrides=60, class_marks=100)
is_full = lambda c: all(c[k] == v for k, v in FULL.items())
is_empty = lambda c: all(v == 0 for v in c.values())
def steps(all_steps, phones):
    import sys, traceback
    only, failed = sys.argv[1:], []
    for step in all_steps:
        if only and step.__name__ not in only: continue
        began = time.time(); print(f"== {step.__name__}", flush=True)
        try: step()
        except Exception as e:
            failed.append(step.__name__); say("FAILED", type(e).__name__, str(e)[:1500]); mode("up")
            for p in phones: p.sh("cmd connectivity airplane-mode disable"); p.shot(f"failed-{step.__name__}")
            if not isinstance(e, (Missing, AssertionError)): traceback.print_exc()
            break # each step needs the one before
        say(f"{time.time()-began:.0f} s")
    for p in phones: open(f"{OUT}/logcat-{p.name}.txt", "w").write(p.adb("logcat", "-d", t=60))
    print("FAILED:", failed or "nothing"); sys.exit(bool(failed))
