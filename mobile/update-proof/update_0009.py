"""The update to migration 0009 on a real phone with a full database: older app, newer app, back, and forward again."""
import hashlib, json, re, shutil, sqlite3, time, uuid
from datetime import datetime, timezone
from phone import *
from phone import CH, P

A = Phone("emulator-5554", "A")
ONE, SMALL = f"{OUT}/one.json", f"{OUT}/small.json"
DB = f"/data/data/{P}/files/SQLite/timecalendar.db"
APK = {name: f"/tmp/apks/{name}.apk" for name in ("before", "after")}
G = {"each start": set()}
iso = lambda: datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")
q = lambda v: "'" + str(v).replace("'", "''") + "'"


# --- the database
def sql(text):
    open("/tmp/q.sql", "w").write(".timeout 5000\n" + text + ";\n")
    A.adb("push", "/tmp/q.sql", "/data/local/tmp/q.sql")
    out = A.sh(f"sqlite3 {DB} < /data/local/tmp/q.sql").strip()
    if re.search(r"\b[Ee]rror\b|not found|denied", out): raise Exception(out)
    return out
one = lambda text: (sql(text).split("\n") or [""])[0]
def close(): A.home(); time.sleep(2); A.stop(); time.sleep(1.5)
def write(text):
    """In the database of the closed app. No file of root stays."""
    close(); sql("begin; " + text + "; commit; pragma wal_checkpoint(truncate)"); A.sh(f"rm -f {DB}-wal {DB}-shm")
def snap(name):
    """Every row of every table, from a copy of the files of the closed app. The phone's own files are not opened."""
    close(); d = f"/tmp/snap-{name}"; shutil.rmtree(d, ignore_errors=True); os.makedirs(d)
    for f in ("timecalendar.db", "timecalendar.db-wal"): A.adb("pull", f"/data/data/{P}/files/SQLite/{f}", d, t=120)
    db = sqlite3.connect(f"{d}/timecalendar.db"); db.row_factory = sqlite3.Row; out = {"rows": {}, "columns": {}}
    for (t,) in [tuple(r) for r in db.execute("select name from sqlite_master where type = 'table' order by name")]:
        info = list(db.execute(f"pragma table_info('{t}')")); pk = [r["name"] for r in info if r["pk"]]
        out["columns"][t] = [r["name"] for r in info]; out["rows"][t] = {}
        for n, r in enumerate(db.execute(f'select * from "{t}"')):
            row = dict(r); out["rows"][t]["/".join(str(row[k]) for k in pk) if pk and all(row[k] is not None for k in pk) else f"row {n}"] = row
    out["schema"] = {r["name"]: r["sql"] for r in db.execute("select name, sql from sqlite_master")}
    out["user_version"] = db.execute("pragma user_version").fetchone()[0]
    out["integrity"] = [r[0] for r in db.execute("pragma integrity_check")]
    db.close(); return out
def cells(table, column, x, y):
    """The names inside the memory of the account, which is one column of JSON."""
    if (table, column) != ("sync_state", "memory") or not x or not y: return {(table, column)}
    x, y = json.loads(x), json.loads(y); return {(table, f"memory.{k}") for k in {*x, *y} if x.get(k) != y.get(k)}
def changes(a, b):
    """{table: (rows lost, rows added, {(key, column): (old, new)})} on the columns that `a` has."""
    out = {}
    for t, rows in a["rows"].items():
        now_rows = b["rows"].get(t, {}); found = {}
        for k in rows.keys() & now_rows.keys():
            for c in a["columns"][t]:
                x, y = rows[k][c], now_rows[k].get(c, "NO SUCH COLUMN")
                if x != y or type(x) is not type(y): found[k, c] = (x, y)
        out[t] = (sorted(rows.keys() - now_rows.keys()), sorted(now_rows.keys() - rows.keys()), found)
    return out
def compare(a, b, what, is_update=False):
    """Prints the table of the comparison, then judges it."""
    d = changes(a, b); wrong = []
    print(f"\n| {what} | rows before | rows after | columns | lost | new | changed |\n| --- | --- | --- | --- | --- | --- | --- |")
    for t, (lost, new, found) in d.items():
        told = {name for (k, c), (x, y) in found.items() for name in cells(t, c, x, y)}; own = told & G["each start"]; bad = told - own
        print(f"| {t} | {len(a['rows'][t])} | {len(b['rows'].get(t, {}))} | {len(a['columns'][t])} | {len(lost)} | {len(new)} | {', '.join(sorted(c for _, c in bad)) or '0'}{' (each start: ' + ', '.join(sorted(c for _, c in own)) + ')' if own else ''} |")
        if t == "__drizzle_migrations" and is_update:
            if lost or bad or len(new) != 1: wrong.append((t, lost, new, sorted(bad)))
        elif lost or new or bad: wrong.append((t, lost[:5], new[:5], [(k, c, str(x)[:200], str(y)[:200]) for (k, c), (x, y) in list(found.items())[:5]]))
    print("", flush=True)
    tables = b["rows"].keys() - a["rows"].keys(); more = {t: [c for c in b["columns"][t] if c not in cs] for t, cs in a["columns"].items() if b["columns"].get(t) != cs}
    schema = sorted(n for n in {*a["schema"], *b["schema"]} if a["schema"].get(n) != b["schema"].get(n))
    say("new tables:", sorted(tables), "| new columns:", more, "| changed in the schema:", schema, "| user_version:", a["user_version"], "->", b["user_version"])
    check(not wrong, f"{what}: nothing lost, nothing changed" + (f"; WRONG {wrong}" if wrong else "")); check(b["integrity"] == ["ok"], f"integrity_check: {b['integrity'][:3]}")
    check(more == ({"offered_texts": ["restored"]} if is_update else {}) and not tables and schema == (["offered_texts"] if is_update else []) and a["user_version"] == b["user_version"], "the schema is the expected one")
def none_restored(s): r = [x["restored"] for x in s["rows"]["offered_texts"].values()]; check(r and set(r) == {0} and type(r[0]) is int, f"restored = 0 in the {len(r)} rows of offered_texts")

# --- the phone
def install(name):
    close(); A.install(APK[name]); path = A.sh(f"pm path {P}").strip().split(":", 1)[1]
    check(A.sh(f"md5sum {path}").split()[0] == hashlib.md5(open(APK[name], "rb").read()).hexdigest(), f"the app on the phone is `{name}`"); say(" ".join(A.sh(f"dumpsys package {P} | grep -E 'versionCode|versionName'").split()))
def start(name, s=20):
    """Starts the app, and looks at what a student sees."""
    A.adb("logcat", "-c"); out = A.sh(f"am start -W -n {P}/.MainActivity", 90); say("start:", " ".join(re.findall(r"(?:LaunchState|TotalTime): \S+", out))); time.sleep(s); A.shot(name)
    log = A.adb("logcat", "-d", t=60); open(f"{OUT}/log-{name}.txt", "w").write(log)
    own = [l for l in log.split("\n") if (re.search(r"FATAL EXCEPTION|Fatal signal|ANR in", l) and P in l) or re.search(rf"Process: {re.escape(P)}\b", l)]
    check(not own and A.sh(f"pidof {P}").strip() != "", f"{name}: no crash {own[:3] if own else ''}")
    told = [l[-300:] for l in log.split("\n") if re.search(r"migration failed|SQLiteException|SQLITE_|ReactNativeJS.*(Error|error)", l)]; say("errors in the log:", told[:5] or "none")
    say("on the screen:", words()[:260])
words = lambda: " ".join(t for n in A.dump() for t in (n["text"], n["desc"]) if t)
def reach(p, above=2300):
    for _ in range(9):
        n = A.find(p)
        if n and n["b"][3] <= above: return n
        A.sh("input swipe 540 1600 540 900 400"); time.sleep(1)
    raise Missing(f"{p} not in {A.seen()}")
def press(p): x, y = A.at(reach(p)); A.sh(f"input tap {x} {y}"); time.sleep(1.5)
def page(url): A.link(url); time.sleep(4)
def event(text): page("personal-event-form"); A.type("personal-event-title-input", text); A.tap("personal-event-save$"); time.sleep(3)
def edit_event(uid, title): page(f"personal-event-form?uid={uid}"); A.type("personal-event-title-input", title, clear=True); A.tap("personal-event-save$"); time.sleep(3)
def task(owner, text): page(f"task-add?eventUid={owner}"); A.type("task-add-content-input", text); A.tap("task-add-save$"); time.sleep(3)
def home(): close(); A.start(); time.sleep(12)
def sentence(): # what Home says about a text thrown away
    n = A.find("was deleted"); return n and (n["text"] or n["desc"])
def see_line(what): A.wait("home-offered-text-close", 30); say("Home says:", sentence()); check(True, what)

# --- the student
def typed(kind, record, column, name, text):
    """A text typed on this phone and not sent: the row, and its line of the queue, as this version writes them."""
    table, key = {"personalEvent": ("personal_events", "uid"), "task": ("checklist_items", "uuid")}[kind]
    return f"update {table} set {column} = {q(text)} where {key} = {q(record)}; " + line(kind, record, "set", [name])
def line(kind, record, action, fields): return f"insert into sync_queue (change_id, kind, record, action, fields, at, seen, replaces, accepted, refused) values ('{uuid.uuid4()}', '{kind}', '{record}', '{action}', '{json.dumps(fields)}', '{iso()}', coalesce((select json_extract(memory, '$.position') from sync_state), 0), '[]', null, '[]')"
def sent(): until("nothing to send", lambda: one("select count(*) from sync_queue where accepted is null and refused = '[]'") == "0", 120, 2); time.sleep(6)

def full_phone():
    """A phone with data of its own joins an account that has everything, and sets its own data aside."""
    small = json.loads(student("small", SMALL)); student("seed", ONE); G["one"] = json.load(open(ONE)); A.clear(); start("0-new", 12); A.link(f"dev-import?token={small['link']}")
    until("the classes", lambda: A.counts()["calendar_events"] >= 100, 120, 2); time.sleep(6); event("from before the account"); task("c0-2", "from before the account")
    A.sh(f"am force-stop {CH}"); A.sh(f"pm clear {CH}"); time.sleep(2); A.sh(f"pm grant {CH} android.permission.POST_NOTIFICATIONS"); page("account"); reach("account-sign-in-email"); A.login(G["one"]["email"]); A.enter()
    A.wait("joining-question$", 120); press("joining-question-do-not-add$"); until("the account on the phone", lambda: A.counts()["checklist_items"] == 518, 180, 3); time.sleep(5)
    if A.find("joining-end-done|joining-done"): press("joining-end-done|joining-done")
    until("the classes of five calendars", lambda: A.counts()["calendar_events"] == 600, 120, 3); c = A.counts(); say(c); say("set aside:", sql("select table_name, count(*) from set_aside_rows group by 1").replace("\n", ", "))
    check([c[k] for k in ("user_calendars", "personal_events", "checklist_items", "subject_overrides", "class_marks")] == [5, 204, 518, 60, 100], "5 calendars, 204 events, 518 tasks, 60 subjects, 100 marks"); check(one("select count(*) from class_marks where hidden = 1") == "100", "100 hidden classes")
def texts_thrown_away():
    """Typed here, deleted elsewhere: the engine of the older app itself writes `offered_texts`."""
    e, t = G["one"]["events"], G["one"]["tasks"]; mode("503")
    write("; ".join([typed("personalEvent", e[n], "title", "title", f"Rendez-vous {n} \u00e9crit ici \U0001F9B7") for n in range(4)] + [typed("task", t[n], "content", "text", f"T\u00e2che {n} l'autre texte") for n in range(10, 14)]))
    gone = [("task", t[n]) for n in range(518) if n % 204 < 4 or n in range(10, 14)] + [("personalEvent", e[n]) for n in range(4)]
    mode("up"); student("set", ONE, json.dumps([dict(kind=k, record=r, delete=True) for k, r in gone])); A.start(); until("the texts", lambda: int(one("select count(*) from offered_texts") or 0) >= 8, 90, 2); sent()
    say(sql("select kind, record, deleted_here, closed, length(fields), length(tasks) from offered_texts")); check(one("select count(*) from offered_texts where kind = 'personalEvent'") == "4" and one("select count(*) from offered_texts where kind = 'task'") == "4", "4 events and 4 tasks offered back")
    mode("503"); home(); A.wait("home-offered-text-close", 30); A.shot("1-line"); said = []
    for _ in range(2): said.append(sentence()); press("home-offered-text-close"); time.sleep(2)
    say("closed on Home:", said); check(one("select count(*) from offered_texts where closed = 1") == "2", "two are closed, by hand")
    # The two by hand may be of one kind. One of each is closed, and one more was deleted on this phone.
    write("update offered_texts set closed = 1 where kind || record in (select max(kind || record) from offered_texts where closed = 0 group by kind); insert into offered_texts (kind, record, fields, tasks, deleted_here, offered_at, closed) select kind, '" + str(uuid.uuid4()) + "', json_set(fields, '$.title', 'Supprime ici'), '[]', 1, offered_at, 0 from offered_texts where kind = 'personalEvent' limit 1")
    kinds = sql("select kind, closed, count(*) from offered_texts group by 1, 2").split("\n"); say(kinds); check({k.rsplit("|", 1)[0] for k in kinds} == {"personalEvent|0", "personalEvent|1", "task|0", "task|1"}, "open and closed, events and tasks")
def waiting():
    """No network. What waits in the queue: written by hand on the screens, then more."""
    e, t = G["one"]["events"], G["one"]["tasks"]; A.start(); time.sleep(12); event("typed offline"); edit_event(e[30], "Revision deux"); task(e[6], "task typed offline"); say(sql("select kind, action, fields, seen, replaces, refused from sync_queue"))
    check([one(f"select count(*) from sync_queue where action = '{a}'") for a in ("create", "set")] == ["2", "1"], "two items made and one edited wait in the queue")
    write("; ".join([typed("task", t[n], "content", "text", f"En attente {n}") for n in range(40, 60)] + [typed("personalEvent", e[n], "location", "location", f"Salle {n}") for n in range(60, 70)] + [f"delete from checklist_items where uuid = '{t[n]}'; " + line("task", t[n], "delete", []) for n in (516, 517)]
        + [f"insert into sync_unknown (kind, record, fields, whole) values ('task', '{t[100]}', '{{\"newer\":\"kept\"}}', 0)"] + [f"insert into activity_logs select 'log-{n}', id, name, '{{\"n\":{n}}}', '{iso()}', '{iso()}' from user_calendars limit 1" for n in range(3)]))
def each_start():
    """What the older app writes at a start by itself."""
    A.start(); time.sleep(20); a = snap("each-a")
    for n in range(2):
        start(f"2-plain-{n}"); b = snap(f"each-{n}")
        for t, (lost, new, found) in changes(a, b).items():
            check(not lost and not new, f"a plain start: no row lost or added in {t}") if lost or new else None
            for (k, c), (x, y) in found.items(): G["each start"] |= cells(t, c, x, y)
        a = b
    say("columns that each start of the older app writes:", sorted(G["each start"]) or "none"); check(len(G["each start"]) < 6, "few of them"); G["old"] = a
    say({t: len(r) for t, r in a["rows"].items()}); check(a["integrity"] == ["ok"] and "restored" not in a["columns"]["offered_texts"], "the full database is sound, and has no `restored`")
    n = {t: len(r) for t, r in a["rows"].items()}; check(n["user_calendars"] == 5 and n["personal_events"] == 201 and n["checklist_items"] == 501 and n["class_marks"] == 100 and n["subject_overrides"] == 60 and n["offered_texts"] == 9 and n["sync_queue"] == 35, "the rows that were asked")

# --- the update
def update():
    install("after"); check(changes(G["old"], snap("installed")) == changes(G["old"], G["old"]), "installing changes no row"); start("3-after-first", 25); see_line("Home still has an open line")
    b = G["new"] = snap("updated"); compare(G["old"], b, "older app -> newer app", True); none_restored(b); start("3-after-second"); compare(b, snap("updated-2"), "newer app, second start")
def back():
    install("before"); start("4-back-first"); see_line("the older app opens the newer database, with its line on Home"); b = snap("back"); compare(G["new"], b, "newer app -> older app"); none_restored(b); start("4-back-second"); compare(b, snap("back-2"), "older app, second start")
def forward():
    install("after"); start("5-forward"); b = snap("forward"); compare(G["new"], b, "older app -> newer app again"); none_restored(b); compare(G["old"], b, "the first database -> after the three installs", True)
def back_and_used():
    """The older app again, and this time the student uses it: its engine writes on the newer table."""
    e = G["one"]["events"]; install("before"); start("6-back-used"); was = one("select count(*) from offered_texts where closed = 0"); say("closed by hand:", sentence()); press("home-offered-text-close"); time.sleep(2); check(int(one("select count(*) from offered_texts where closed = 0")) == int(was) - 1, "the older app closes a line of the newer database")
    edit_event(e[33], "Typed after going back"); write(typed("personalEvent", e[20], "title", "title", "Ecrit apres le retour")); mode("up"); tasks = [G["one"]["tasks"][n] for n in range(518) if n % 204 == 20]
    student("set", ONE, json.dumps([dict(kind="task", record=r, delete=True) for r in tasks] + [dict(kind="personalEvent", record=e[20], delete=True)])); A.start(); until("a new text", lambda: one(f"select count(*) from offered_texts where record = '{e[20]}'") == "1", 90, 2); sent(); mode("503"); say(sql("select kind, record, closed, restored from offered_texts"))
    got = {f"{r['kind']}/{r['record']}": r for r in json.loads(student_up("read"))}; text = json.dumps([r.get("fields") for r in got.values()]); check(all(w in text for w in ("typed offline", "Revision deux", "task typed offline", "Typed after going back", "Salle 69", *(f"En attente {n}" for n in range(40, 60)))), "the account got everything that waited, through three installs"); check(all(got.get(f"task/{G['one']['tasks'][n]}", {"deleted": True}).get("deleted") for n in (516, 517)), "and the two deletions")
    home() # so that both apps meet the same missing network
    b = snap("used"); none_restored(b); install("after"); start("6-forward-used"); d = snap("used-forward"); compare(b, d, "older app, used -> newer app"); none_restored(d)
def student_up(command):
    """The other device has a network, the phone has none."""
    A.stop(); mode("up"); out = student(command, ONE); mode("503"); return out
def brought_back():
    """More than asked: a text brought back without a network (`restored` = 1), then the older app, then the newer one."""
    mode("503"); home()
    for _ in range(9):
        press("home-offered-text-restore"); time.sleep(4); say(sql("select kind, record, closed, restored from offered_texts where restored = 1") or f"not restored: {words()[:300]}")
        if one("select count(*) from offered_texts where restored = 1") != "0": break
        press("home-offered-text-close"); time.sleep(2)
    a = snap("brought"); check(sum(r["restored"] for r in a["rows"]["offered_texts"].values()) == 1, "one text is on its way back"); install("before"); start("7-back-restored"); b = snap("brought-back"); compare(a, b, "a text on its way back: newer app -> older app"); check(changes(a, b)["offered_texts"][2] == {}, "its row keeps restored = 1")
    install("after"); start("7-forward-restored"); compare(a, snap("brought-forward"), "a text on its way back: -> newer app again"); mode("up"); A.start(); sent(); say(sql("select kind, record, closed, restored from offered_texts")); check(one("select count(*) from offered_texts where restored = 1") == "0", "the account answered: no text waits any more")

# --- the lines that a student reads
def signed_in_again():
    """Signs out with the data kept, and in again, in the updated app. Then every line is read."""
    get = lambda: {f"{r.split('|')[0]} {r.split('|')[1]}": r.split("|")[2] for r in sql("select kind, record, closed from offered_texts where restored = 0").split("\n")}; mode("up"); home(); a = get()
    page("account"); press("account-sign-out"); A.wait("sign-out-keep"); press("sign-out-keep"); time.sleep(4)
    if A.find("sign-out-go-on"): press("sign-out-go-on"); time.sleep(4)
    check(one("select json_extract(memory, '$.status') from sync_state") == "kept", "signed out, the data is kept"); check(get() == a, "with the same lines"); A.sh(f"am force-stop {CH}"); A.sh(f"pm clear {CH}"); time.sleep(2); A.sh(f"pm grant {CH} android.permission.POST_NOTIFICATIONS"); home(); page("account"); A.wait("account-sign-in-email", 40); A.login(G["one"]["email"]); A.enter() # home(): the screen was still scrolled down
    until("signed in", lambda: one("select json_extract(memory, '$.status') from sync_state") == "on" or (A.find("joining-question-add$") and press("joining-question-add$")), 120, 2); time.sleep(6); A.shot("8-signed-in"); b = get(); say(b); check(b == a, "signed in on the updated app, with the same lines, open and closed")
    home(); page("account"); listed = []
    for turn in range(20):
        for n in A.dump():
            m = re.search(r"account-offer-([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$", n["id"])
            if m and m[1] not in listed: listed.append(m[1])
        if turn in (1, 3): A.shot(f"8-account-{turn}")
        A.sh("input swipe 540 1700 540 1100 500"); time.sleep(1)
    ids = {k.split(" ")[1] for k in b}; say(f"the account screen lists {len(listed)} of {len(ids)}"); check(set(listed) == ids, "the account screen lists every text, open and closed: \"Every text of the last 30 days, closed or not\"" + ("" if set(listed) == ids else f"; missing {ids - set(listed)}, more {set(listed) - ids}"))
    opened = {k for k, v in b.items() if v == "0"}; home(); A.wait("home-offered-text-close", 30); seen = []
    for _ in range(12):
        if not A.find("home-offered-text-close"): break
        left = {k for k, v in get().items() if v == "0"}; said = sentence(); press("home-offered-text-close"); time.sleep(2); done = left - {k for k, v in get().items() if v == "0"}; say(said, "->", done); seen += done
    A.shot("8-home-end"); check(set(seen) == opened and not A.find("home-offered-text"), f"Home shows the {len(opened)} open texts one after the other, and none of the {len(b) - len(opened)} closed ones")
    end = snap("end"); check(end["integrity"] == ["ok"], "integrity_check at the end: ok")
if __name__ == "__main__": steps([full_phone, texts_thrown_away, waiting, each_start, update, back, forward, back_and_used, brought_back, signed_in_again], [A])
