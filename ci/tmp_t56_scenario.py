"""TEMPORARY (T56): the main cases of joining on two emulators, with the real app."""
import html, os, re, subprocess, sys, time, traceback
OUT = os.environ["OUT"]
P, CH = "fr.samuelprak.timecalendar.dev", "com.android.chrome"
DB = "postgres://postgres@localhost:37291/timecalendar_test"
PW = "timecalendar-local"


class Missing(Exception):
    pass


def say(*a):
    print("   ", *a, flush=True)


def check(ok, what):
    say("OK " if ok else "KO ", what)
    if not ok:
        raise AssertionError(what)


def sql(q):
    return subprocess.run(["psql", DB, "-qAt", "-v", "ON_ERROR_STOP=1", "-c", q], capture_output=True, text=True, check=True).stdout.strip()


class Phone:
    def __init__(self, name, serial):
        self.name, self.s = name, serial

    def adb(self, *a, t=30, b=False):
        try:
            r = subprocess.run(["adb", "-s", self.s, *a], capture_output=True, timeout=t)
        except subprocess.TimeoutExpired:
            return b"" if b else ""
        return r.stdout if b else (r.stdout + r.stderr).decode("utf8", "replace")

    def sh(self, c, t=30):
        return self.adb("shell", c, t=t)

    def dump(self):
        self.sh("rm -f /sdcard/w.xml; uiautomator dump /sdcard/w.xml >/dev/null 2>&1", 25)
        out = []
        for n in re.findall(r"<node [^>]*>", self.sh("cat /sdcard/w.xml")):
            g = lambda k: html.unescape((re.search(rf' {k}="([^"]*)"', n) or [0, ""])[1])
            out.append(dict(id=g("resource-id"), text=g("text"), desc=g("content-desc"), b=[int(v) for v in re.findall(r"\d+", g("bounds"))] or [0] * 4))
        return out

    def find(self, p, ns=None):
        for n in ns if ns is not None else self.dump():
            if any(re.search(p, n[k]) for k in ("id", "text", "desc")) and n["b"][2] > n["b"][0] and n["b"][3] > n["b"][1]:
                return n

    def texts(self):
        return [n["text"] or n["desc"] for n in self.dump() if n["text"] or n["desc"]]

    def wait(self, p, s=60):
        end = time.time() + s
        while time.time() < end:
            n = self.find(p)
            if n:
                return n
            time.sleep(0.4)
        raise Missing(f"{self.name}: {p} not in {self.texts()[:45]}")

    def gone(self, p, s=40):
        end = time.time() + s
        while time.time() < end:
            if not self.find(p):
                return
            time.sleep(0.4)
        raise Missing(f"{self.name}: {p} still there")

    def tap(self, p, s=60):
        b = self.wait(p, s)["b"]
        self.sh(f"input tap {(b[0]+b[2])//2} {(b[1]+b[3])//2}")

    def scroll_to(self, p, tries=6):
        for _ in range(tries):
            if self.find(p):
                return
            self.sh("input swipe 540 1700 540 900 400")
            time.sleep(1)
        raise Missing(f"{self.name}: {p} not found by scrolling in {self.texts()[:45]}")

    def shot(self, n):
        time.sleep(1)
        open(f"{OUT}/{n}-{self.name}.png", "wb").write(self.adb("exec-out", "screencap -p", b=True))

    def link(self, u):
        self.sh(f"am start -W -a android.intent.action.VIEW -d '{u}' {P}")

    def reverse(self):
        for p in (37293, 37295):
            self.adb("reverse", f"tcp:{p}", f"tcp:{p}")

    def prepare(self):
        self.adb("root")
        time.sleep(3)
        self.adb("wait-for-device")
        self.reverse()
        self.sh("settings put global hide_error_dialogs 1")
        self.sh("echo 'chrome --disable-fre --no-default-browser-check --no-first-run' > /data/local/tmp/chrome-command-line")
        self.sh(f"am set-debug-app --persistent {CH}")
        for p in (CH, P):
            self.sh(f"pm grant {p} android.permission.POST_NOTIFICATIONS")
        self.sh(f"pm grant {P} android.permission.SCHEDULE_EXACT_ALARM")

    def offline(self, on):
        self.sh("cmd connectivity airplane-mode " + ("enable" if on else "disable"))
        time.sleep(6)

    def restart(self):
        self.sh(f"am force-stop {P}")
        time.sleep(1)

    # ---------- what the student does ----------

    def fresh(self):
        """A new phone with the timetable of the class."""
        self.sh(f"am force-stop {CH}")
        self.sh(f"pm clear {P}")
        time.sleep(3)
        self.sh(f"pm grant {P} android.permission.POST_NOTIFICATIONS")
        self.link("timecalendar-dev://dev-import?token=e2e-smoke-calendar")
        self.wait("^Calendar$|calendar-view", 120)
        time.sleep(3)

    def create(self, title):
        self.link("timecalendar-dev://personal-event-form")
        self.wait("personal-event-title-input")
        time.sleep(1.5)
        for _ in range(3):
            self.tap("personal-event-title-input")
            time.sleep(1)
            self.sh("input text '" + title.replace(" ", "%s") + "'")
            time.sleep(1)
            if self.find(title):
                break
        self.tap("personal-event-save")
        self.gone("personal-event-title-input")

    def events(self, *titles, absent=(), s=40):
        """The list of the student's own events."""
        self.link("timecalendar-dev://personal-events")
        self.wait("personal-events-list|personal-events-empty")
        for t in titles:
            self.wait(t, s)
        for t in absent:
            check(not self.find(t), f"{self.name}: {t!r} is not there")
        say(f"{self.name} shows {titles}")

    def account(self):
        self.link("timecalendar-dev://account")

    def sign_in(self, mail, button="account-sign-in-email"):
        self.account()
        self.tap(button)
        self.wait("^username$|/username$", 90)
        for field, text in (("username$", mail), ("password$", PW)):
            self.tap(field)
            time.sleep(1)
            self.sh(f"input text '{text}'")
            time.sleep(0.5)
        self.sh("input keyevent 66")

    def private_files(self, text):
        """The files of the app that hold this text, databases included."""
        self.sh("sync")
        return [f for f in self.sh(f"grep -rl '{text}' /data/data/{P}/shared_prefs /data/data/{P}/files /data/data/{P}/databases /data/data/{P}/cache 2>/dev/null", 60).split() if f.startswith("/data")]

    def alarms(self):
        return [l.strip() for l in self.sh("dumpsys alarm", 60).split("\n") if P in l and "tag=" in l]

    def reminders(self):
        return self.sh(f"grep -o 'tc-class-reminder[^&\"<]*' -r /data/data/{P}/shared_prefs /data/data/{P}/files 2>/dev/null | sort -u").split("\n")[:-1]

    def tray(self):
        return [l.strip() for l in self.sh("dumpsys notification --noredact", 60).split("\n") if "NotificationRecord(" in l and P in l]


A, B = Phone("A", "emulator-5554"), Phone("B", "emulator-5556")
ALICE, BOB = "alice@example.test", "bob@example.test"


def first_phone():
    """The empty account of Alice receives the first phone."""
    A.fresh()
    A.create("Dentist A")
    A.sign_in(ALICE)
    A.wait("joining-question-add", 90)
    A.shot("01-empty-account")
    A.tap("joining-question-add")
    A.wait("joining-end-done", 60)
    A.shot("02-done")
    A.tap("joining-end-done")
    A.events("Dentist A")
    check(sql("SELECT count(*) FROM sync_record WHERE kind = 'personalEvent'") == "1", "one event in the account")


def second_phone_cancel():
    """Same timetable, other data. [Cancel] changes nothing."""
    B.fresh()
    B.create("Driving B")
    before = sql("SELECT string_agg(id::text || ' ' || version, ',') FROM account")
    B.sign_in(ALICE)
    B.wait("joining-question-do-not-add", 90)
    texts = " | ".join(B.texts())
    say(texts)
    check("Add " in texts and "Nothing is deleted" in texts, "the question, with its counts")
    B.shot("03-question")
    B.tap("joining-question-cancel")
    B.wait("account-sign-in-email", 40)
    B.shot("04-after-cancel")
    B.events("Driving B", absent=["Dentist A"])
    check(sql("SELECT string_agg(id::text || ' ' || version, ',') FROM account") == before, "the account did not move")


def second_phone_add():
    B.sign_in(ALICE)
    B.tap("joining-question-add$", 90)
    B.wait("joining-end-done", 60)
    B.shot("05-both-on-B")
    B.tap("joining-end-done")
    B.events("Driving B", "Dentist A")
    B.shot("06-events-B")
    A.restart()
    A.events("Driving B", "Dentist A")
    A.shot("07-events-A")


def keep_edit_return():
    B.account()
    B.scroll_to("account-sign-out$")
    B.tap("account-sign-out$")
    B.wait("sign-out-keep")
    check(B.find(r"Your account does not change\."), "the sheet says that the account does not change")
    B.shot("08-sign-out")
    B.tap("sign-out-keep")
    B.wait("account-sign-in-email", 60)
    B.create("Judo B")
    A.restart()
    A.events("Dentist A", absent=["Judo B"])
    B.sign_in(ALICE)
    time.sleep(8)
    if B.find("joining-question-add$"):
        check(False, "the same student has no question")
    if B.find("joining-end-done"):
        B.tap("joining-end-done")
    B.events("Judo B")
    A.restart()
    A.events("Judo B")
    say("the edit made while signed out reached the first phone")


def offline_edit_and_kill():
    B.offline(True)
    B.create("Plane B")
    B.restart()
    B.events("Plane B")
    B.account()
    time.sleep(4)
    B.shot("09-offline")
    B.offline(False)
    B.restart()
    B.events("Plane B")
    A.restart()
    A.events("Plane B")


def signed_out_by_the_other():
    A.account()
    A.scroll_to("account-sign-out-others$")
    A.tap("account-sign-out-others$")
    A.wait("Sign out your other devices")
    A.shot("10-others-question")
    ns = [n for n in A.dump() if re.fullmatch(r"(?i)sign out( my other devices)?", n["text"])]
    b = ns[-1]["b"]
    A.sh(f"input tap {(b[0]+b[2])//2} {(b[1]+b[3])//2}")
    A.wait("Your other devices are signed out", 40)
    A.shot("11-others-done")
    B.restart()
    B.create("Offline text B")
    B.account()
    B.wait("Sync paused since", 60)
    B.shot("12-session-ended")
    B.events("Offline text B", "Dentist A")
    B.sign_in(ALICE, "account-sign-in-again")
    time.sleep(8)
    if B.find("joining-end-done"):
        B.tap("joining-end-done")
    B.events("Offline text B")
    A.restart()
    A.events("Offline text B")


def switched_off():
    sql("INSERT INTO feature_flag (key, name, enabled) VALUES ('account-sync', 'account-sync', false)")
    time.sleep(6)  # The server reads its switches every five seconds.
    try:
        B.create("Paused B")
        B.account()
        B.wait("Sync did not go through|Sync paused", 60)
        B.shot("13-switch-off")
    finally:
        sql("DELETE FROM feature_flag WHERE key = 'account-sync'")
        time.sleep(6)
    B.restart()
    B.events("Paused B")
    A.restart()
    A.events("Paused B")


def account_of_somebody_else():
    """Bob signs in on Alice's phone, kept as it is."""
    alice = sql("SELECT string_agg(id::text || version, ',') FROM account")
    B.account()
    B.scroll_to("account-sign-out$")
    B.tap("account-sign-out$")
    B.tap("sign-out-keep")
    B.wait("account-sign-in-email", 60)
    B.sign_in(BOB)
    B.wait("This data comes from another account", 90)
    B.shot("14-other-account")
    check(sql("SELECT string_agg(id::text || version, ',') FROM account") == alice, "nothing was sent before the answer")
    B.tap("joining-question-do-not-add")
    B.wait("joining-end-done|account-identity", 60)
    if B.find("joining-end-done"):
        B.tap("joining-end-done")
    B.events(absent=["Dentist A", "Judo B", "Driving B"])
    B.shot("15-empty-for-bob")
    B.create("Bob event")
    time.sleep(8)
    A.restart()
    A.events("Dentist A", absent=["Bob event"])


def remove_from_phone():
    """Nothing of Alice stays on a phone she leaves: files, reminders, tray, widget."""
    C = A
    C.link("timecalendar-dev://class-reminders")
    C.tap("class-reminders-master-switch")
    time.sleep(5)
    C.scroll_to("class-reminders-every-class-switch")
    C.tap("class-reminders-every-class-switch")
    time.sleep(5)
    C.shot("16-reminders-on")
    C.sh(f"cmd notification post -t 'other app' t56 text")
    C.sh("input keyevent 3")
    time.sleep(5)
    say("reminders before:", len(C.reminders()), "alarms before:", len(C.alarms()))
    widget = C.sh(f"cat /data/data/{P}/shared_prefs/timecalendar_widget_snapshot.xml")
    say("widget file before:", len(widget), "bytes, with a class or an event:", bool(re.search("E2E|Dentist|Judo", widget)))
    check(C.reminders() or C.alarms(), "there are reminders to remove")
    check(re.search("E2E|Dentist|Judo", widget), "the widget has something to remove")
    say("files with the text before:", C.private_files("Dentist A"))
    C.account()
    C.scroll_to("account-sign-out$")
    C.tap("account-sign-out$")
    C.tap("sign-out-remove")
    time.sleep(5)
    if C.find("sign-out-go-on"):
        C.tap("sign-out-go-on")
    time.sleep(10)
    C.shot("17-after-remove")
    C.sh("input keyevent 3")
    time.sleep(5)
    widget = C.sh(f"cat /data/data/{P}/shared_prefs/timecalendar_widget_snapshot.xml")
    check(not re.search("E2E|Dentist|Judo", widget), "the widget holds nothing any more")
    check(not C.reminders(), f"no reminder is left: {C.reminders()[:3]}")
    say("alarms after:", len(C.alarms()), C.alarms()[:4])
    check(not C.tray(), "the tray of the app is empty")
    say("files with the text after:", C.private_files("Dentist A"))
    C.events(absent=["Dentist A", "Judo B"])
    # The account still has it.
    C.sign_in(ALICE)
    time.sleep(8)
    if C.find("joining-end-done"):
        C.tap("joining-end-done")
    C.events("Dentist A", "Judo B")


def account_deleted():
    """B goes back to Alice, then A deletes the account while B is offline."""
    B.account()
    B.scroll_to("account-sign-out$")
    B.tap("account-sign-out$")
    B.tap("sign-out-remove")
    time.sleep(10)
    B.sign_in(ALICE)
    time.sleep(8)
    if B.find("joining-end-done"):
        B.tap("joining-end-done")
    B.events("Dentist A")
    B.offline(True)
    B.create("Late B")
    A.account()
    A.scroll_to("account-delete$")
    A.tap("account-delete$")
    A.wait("Delete your account")
    A.shot("18-delete-question")
    say("pressed at", time.strftime("%H:%M:%S", time.gmtime()))
    A.tap("delete-account$")
    try:
        A.wait("delete-finish", 40)
    except Missing:
        say("now", time.strftime("%H:%M:%S", time.gmtime()), "closed:", sql('SELECT "closedAt", "loginErasedAt" FROM closed_account'), "accounts:", sql("SELECT count(*) FROM account"))
        A.shot("18b-first-press")
        A.tap("delete-account$")
        A.wait("delete-finish", 40)
        say("the second press ended it")
    A.shot("19-deleted")
    A.tap("delete-finish")
    A.events("Dentist A")
    B.restart()
    B.offline(False)
    B.link("timecalendar-dev://account")
    B.wait("This account was deleted", 60)
    B.shot("20-deleted-elsewhere")
    B.events("Dentist A", "Late B")
    check(sql("SELECT count(*) FROM account") == "1", "the account of Bob is still there, the one of Alice is gone")


STEPS = [first_phone, second_phone_cancel, second_phone_add, keep_edit_return, offline_edit_and_kill, signed_out_by_the_other, switched_off, account_of_somebody_else, remove_from_phone, account_deleted]
failed = []
for phone in (A, B):
    phone.prepare()
for step in STEPS:
    began = time.time()
    print(f"== {step.__name__}", flush=True)
    try:
        step()
    except Exception as e:
        failed.append(step.__name__)
        say("FAILED", type(e).__name__, str(e)[:1200])
        for phone in (A, B):
            phone.shot(f"failed-{step.__name__}")
            phone.offline(False)
            phone.reverse()
        if not isinstance(e, (Missing, AssertionError)):
            traceback.print_exc()
    say(f"{time.time()-began:.0f} s")
print("FAILED:", failed or "nothing")
sys.exit(bool(failed))
