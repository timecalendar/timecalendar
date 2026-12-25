"""The update that places what waits in `sync_unknown`, on a real phone: `main`, then the pull request over it."""
import hashlib, json, re, shutil, sqlite3, time
from phone import *
from phone import CH, P
A = Phone("emulator-5554", "A"); ONE = f"{OUT}/one.json"; DB = f"/data/data/{P}/files/SQLite/timecalendar.db"; G = {}
APK = {name: f"/tmp/apks/{name}.apk" for name in ("before", "after")}
INSTANT = r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z"; UUID = r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"

# --- the database
def sql(q):
    open("/tmp/q.sql", "w").write(".timeout 5000\n" + q + ("" if q.startswith(".") else ";") + "\n"); A.adb("push", "/tmp/q.sql", "/data/local/tmp/q.sql"); out = A.sh(f"sqlite3 {DB} < /data/local/tmp/q.sql").strip()
    if re.search(r"\b[Ee]rror\b|not found|denied", out): raise Exception(out)
    return out
one = lambda q: (sql(q).split("\n") or [""])[0]
def close(): A.home(); time.sleep(2); A.stop(); time.sleep(1.5)
def probe(what): # does the open app keep a lock?
    for how in ("immediate", "exclusive"): say(f"{what}, another program asks for the database ({how}):", A.sh(f"echo '.timeout 5000\npragma journal_mode;\nbegin {how};\nrollback;\nselect 1;' | sqlite3 {DB} 2>&1").replace("\n", " / "))
def tidy(): sql("pragma wal_checkpoint(truncate)"); A.sh(f"rm -f {DB}-wal {DB}-shm") # of a closed app: no file of root stays
def snap(name, closed=False):
    """Every row of every table, by its key."""
    if closed: tidy()
    A.sh("rm -f /data/local/tmp/s.db"); sql(".backup /data/local/tmp/s.db"); here = f"/tmp/snap-{name}.db"
    if closed: A.sh(f"rm -f {DB}-wal {DB}-shm")
    shutil.rmtree(here, ignore_errors=True); A.adb("pull", "/data/local/tmp/s.db", here); db = sqlite3.connect(here); db.row_factory = sqlite3.Row; out = {}
    for (t,) in [tuple(r) for r in db.execute("select name from sqlite_master where type = 'table'")]:
        pk = [r["name"] for r in db.execute(f"pragma table_info('{t}')") if r["pk"]]; out[t] = {}
        for n, r in enumerate(db.execute(f"select * from \"{t}\"")):
            row = dict(r); out[t]["/".join(str(row[k]) for k in pk) if pk else f"row {n}"] = row
    out["schema"] = {r["name"]: dict(r) for r in db.execute("select name, sql from sqlite_master")}; out["version"] = {"user_version": {"value": db.execute("pragma user_version").fetchone()[0]}}
    db.close(); return out
def diff(a, b):
    """{(table, key, column): (old, new)}; a whole row is the column '*'."""
    out = {}
    for t in sorted({*a, *b}):
        for k in sorted({*a.get(t, {}), *b.get(t, {})}):
            x, y = a.get(t, {}).get(k), b.get(t, {}).get(k)
            if x is None or y is None: out[t, k, "*"] = (x, y); continue
            for c in sorted({*x, *y}):
                if x.get(c) != y.get(c): out[t, k, c] = (x.get(c), y.get(c))
    return out
def show(d, what):
    say(f"{what}: {len(d)} difference(s)")
    for (t, k, c), (x, y) in d.items(): say("     ", f"{t} [{k}] {c}: {json.dumps(x, ensure_ascii=False)[:420]} -> {json.dumps(y, ensure_ascii=False)[:420]}")
NOISE = {"sync_state"} # what the phone remembers of its last talk with the account, printed each time
def same(d, expected, what):
    rest = {k: v for k, v in d.items() if k[0] not in NOISE and k not in expected}; wrong = {k: (d.get(k), v) for k, v in expected.items() if d.get(k) != v}
    say(f"rows compared: { {t: len(r) for t, r in G['last'].items() if r and t not in ('schema', 'version')} }" if "last" in G else ""); check(not rest and not wrong, what + ("" if not rest and not wrong else f"; not expected {rest}; missing {wrong}"))

# --- the screens
words = lambda: " ".join(t for n in A.dump() for t in (n["text"], n["desc"]))
def reads(text, what, no=False, s=15):
    end = time.time() + s
    while True:
        w = words()
        if (text in w) != no: return check(True, what)
        if time.time() > end: return check(False, f"{what}: {w[:900]}")
        time.sleep(1)
def reach(p, above=2400):
    for _ in range(7):
        n = A.find(p)
        if n and n["b"][3] <= above: return n
        A.sh("input swipe 540 1600 540 900 400"); time.sleep(1)
    raise Missing(f"{p} not in {A.seen()}")
def press(p): x, y = A.at(reach(p)); A.sh(f"input tap {x} {y}"); time.sleep(1.5)
def page(url): A.link(url); time.sleep(4)
def event(text): page("personal-event-form"); A.type("personal-event-title-input", text); A.tap("personal-event-save$"); time.sleep(3)
def task(owner, text): page(f"task-add?eventUid={owner}"); A.type("task-add-content-input", text); A.tap("task-add-save$"); time.sleep(3)
def subject(key, field, text): page(f"subject-editor?key={key.replace(' ', '%20')}"); reach(f"subject-editor-{field}-input"); A.type(f"subject-editor-{field}-input", text); A.tap("subject-editor-save$"); time.sleep(3)
def alive(what):
    log = A.adb("logcat", "-d", t=60); bad = [l for l in log.split("\n") if re.search(r"FATAL EXCEPTION|Fatal signal|ANR in", l)]; own = [l for l in bad if P in l] + [l for l in log.split("\n") if re.search(rf"Process: {re.escape(P)}\b", l)]
    say("other failures of the phone:", len(bad) - len(own)); check(not own and A.sh(f"pidof {P}").strip() != "", what + ("" if not own else str(own[:4])))
def install(name):
    A.install(APK[name]); path = A.sh(f"pm path {P}").strip().split(":", 1)[1]; check(A.sh(f"md5sum {path}").split()[0] == hashlib.md5(open(APK[name], "rb").read()).hexdigest(), f"the app on the phone is `{name}`")

# --- the student
def make_student():
    s = json.load(open(ONE)); A.clear(); A.start(); time.sleep(12); A.link(f"dev-import?token={s['link']}")
    until("the classes", lambda: A.counts()["calendar_events"] >= 100, 120, 2); time.sleep(6)
    event("Revision"); event("Meeting"); G["revision"], G["meeting"] = (one(f"select uid from personal_events where title = '{t}'") for t in ("Revision", "Meeting"))
    for text in ("read chapter one", "tick me", "delete me", "leave me"): task("c0-2", text)
    task(G["revision"], "move me"); G["task"] = {t.split()[0]: one(f"select uuid from checklist_items where content = '{t}'") for t in ("read chapter one", "tick me", "delete me", "leave me", "move me")}
    subject("matiere 2", "name", "Algebra"); subject("matiere 3", "note", "a note from before")
    page("event-details/c0-9"); A.tap("event-details-more"); time.sleep(1.5); A.tap("^Hide$"); time.sleep(1.5); A.shot("0-hide"); A.tap("^OK$"); time.sleep(3)
    check(all(G["task"].values()) and G["revision"] != "" and G["meeting"] != "", "two events, five tasks"); say(sql("select normalized_key, custom_title, note from subject_overrides")); check(one("select count(*) from subject_overrides") == "2", "two subjects, one with a note"); check(one("select count(*) from class_marks where hidden = 1") == "1", "a hidden class")
def plain_start(what):
    """What a start changes by itself, with the version of before."""
    close(); a = snap("plain-a", True); A.start(); time.sleep(20); close(); b = snap("plain-b", True); G["last"] = b; d = diff(a, b); show(d, what); return b

# --- the edits, by hand
def edit_event(uid, title): page(f"personal-event-form?uid={uid}"); A.type("personal-event-title-input", title, clear=True); A.tap("personal-event-save$"); time.sleep(3)
def tick(uuid):
    page("tasks"); x, y = A.at(reach(f"tasks-hub-check-{uuid}", 2100)); A.sh(f"input tap {x} {y}"); n = A.find("tasks-hub-undo-action")
    if n: G["undo"] = A.at(n)
    say("the undo of the banner is at", G.get("undo"), "" if n else "(not seen this time)"); time.sleep(6)
def delete_and_undo(uuid, name):
    """In one command: the banner stays five seconds."""
    page("tasks"); _, y = A.at(reach(f"tasks-hub-owner-{uuid}", 2100)); ux, uy = G.get("undo", (950, 2235)); A.sh(f"echo \"select count(*) from checklist_items where uuid = '{uuid}';\" > /data/local/tmp/c.sql")
    out = A.sh(f"input swipe 850 {y} 250 {y} 250; sleep 1; screencap -p /sdcard/a.png; input tap 944 {y}; sleep 1.3; (screencap -p /sdcard/b.png &); sqlite3 -cmd '.timeout 2000' {DB} < /data/local/tmp/c.sql; sleep 0.8; input tap {ux} {uy}; sleep 3; screencap -p /sdcard/c.png", 60).strip()
    for n, f in enumerate("abc"): A.adb("pull", f"/sdcard/{f}.png", f"{OUT}/{name}-{n}.png")
    check(out.split("\n")[-1] == "0", f"the task is gone before the undo ({out})")
def change(what, act):
    a = snap("a"); act(); b = snap("b"); G["last"] = b; d = diff(a, b); show(d, what); return d
def pick(d, table): return {(k[1], k[2]): v for k, v in d.items() if k[0] == table}

# --- 1. a phone with an account
def with_account():
    student("small", ONE); make_student(); A.shot("1-student")
    A.sh(f"am force-stop {CH}"); A.sh(f"pm clear {CH}"); time.sleep(2); A.sh(f"pm grant {CH} android.permission.POST_NOTIFICATIONS"); page("account"); reach("account-sign-in-email"); A.login(json.load(open(ONE))["email"]); A.enter()
    until("the question, or the account", lambda: A.find("joining-question-add$") or (one("select memory is not null from sync_state") == "1" and not A.find("joining")), 90, 1)
    if A.find("joining-question-add$"): press("joining-question-add$")
    A.gone("joining-question|joining-wait", 90); until("nothing to send", lambda: one("select count(*) from sync_queue") == "0", 90, 1); time.sleep(5)
    kinds = [r["kind"] for r in json.loads(student("read", ONE))]; say("in the account:", {k: kinds.count(k) for k in sorted(set(kinds))}); check(kinds.count("task") == 5 and kinds.count("personalEvent") == 2, "the account has the data of the phone"); check(one("select count(*) from sync_unknown") == "0", "no copy waits")
    mode("503"); plain_start("a plain start of `before`")
def plant():
    """Another device typed these. A version that did not know the columns kept them aside."""
    r, m, t = G["revision"], G["meeting"], G["task"]
    mode("up"); student("set", ONE, json.dumps([dict(kind="personalEvent", record=r, set=dict(location="Room B12")), dict(kind="subject", record="matiere 2", set=dict(note="Bring the book")), dict(kind="task", record=t["read"], set=dict(text="read chapter seven")), dict(kind="task", record=t["move"], set=dict(owner=dict(personalEvent=m)))])); mode("503")
    copies = [("personalEvent", r, dict(location="Room B12", newer="kept")), ("subject", "matiere 2", dict(note="Bring the book")), ("task", t["read"], dict(text="read chapter seven")), ("task", t["move"], dict(owner=dict(personalEvent=m))), ("task", t["delete"], dict(newerTask="kept"))]
    sql(f"update personal_events set location = null where uid = '{r}'; update checklist_items set owner = null where uuid = '{t['move']}';" + ";".join(f"insert into sync_unknown (kind, record, fields, whole) values ('{k}', '{i}', '{json.dumps(f, separators=(',', ':'))}', 0)" for k, i, f in copies))
    G["planted"] = snap("planted", True); say(sql("select * from sync_unknown")); tidy()
def update():
    r, m, t, old = G["revision"], G["meeting"], G["task"], G["planted"]; install("after"); check(not {k for k in diff(old, snap("installed", True))}, "installing changes no row"); mark = now(); A.start(); time.sleep(25); A.shot("2-first-start"); new = G["last"] = snap("updated"); d = diff(old, new); show(d, "the first start of `after`")
    copy = lambda kind, i: old["sync_unknown"][f"{kind}/{i}"]
    same(d, {("personal_events", r, "location"): (None, "Room B12"), ("subject_overrides", "matiere 2", "note"): (None, "Bring the book"), ("checklist_items", t["read"], "content"): ("read chapter one", "read chapter seven"), ("checklist_items", t["move"], "event_uid"): (r, m), ("checklist_items", t["move"], "owner"): (None, json.dumps(dict(personalEvent=m), separators=(",", ":"))),
        ("sync_unknown", f"personalEvent/{r}", "fields"): ('{"location":"Room B12","newer":"kept"}', '{"newer":"kept"}'), ("sync_unknown", "subject/matiere 2", "*"): (copy("subject", "matiere 2"), None), ("sync_unknown", f"task/{t['read']}", "*"): (copy("task", t["read"]), None), ("sync_unknown", f"task/{t['move']}", "*"): (copy("task", t["move"]), None)}, "the four values are in their columns, the unknown names wait, every other row is the same")
    check(not new["sync_queue"], "nothing is queued"); say("requests:", sorted({(q["method"], q["path"]) for q in requests(mark)})); alive("no crash")
def screens():
    r, m = G["revision"], G["meeting"]; a = snap("screens")
    page(f"event-details/{r}"); reads("Room B12", "the page of the event has the place"); A.shot("3-event-place"); reads("move me", "and no longer the task", no=True); page(f"event-details/{m}"); reads("move me", "the task is under the event that the copy names"); A.shot("4-event-task")
    page("subject-editor?key=matiere%202"); reads("Bring the book", "the subject has the note"); A.shot("5-subject-note"); page("tasks"); reads("read chapter seven", "the list has the text of the task"); reads("read chapter one", "and not the old one", no=True); A.shot("6-tasks")
    d = diff(a, snap("screens-b")); show(d, "after the screens"); same(d, {}, "looking at the screens writes nothing")
queue = lambda d: [(v[1]["kind"], v[1]["record"], v[1]["action"], json.loads(v[1]["fields"])) for (_, c), v in pick(d, "sync_queue").items() if c == "*" and v[1]]
def others(d, tables, what): left = {k: v for k, v in d.items() if k[0] not in {*NOISE, *tables, "sync_queue", "sqlite_sequence"}}; check(not left, what + (f": {left}" if left else ""))
def edits():
    r, t = G["revision"], G["task"]
    d = change("edit the event", lambda: edit_event(r, "Revision two")); e = pick(d, "personal_events"); check(e[r, "title"] == ("Revision", "Revision two") and (r, "location") not in e and one(f"select location from personal_events where uid = '{r}'") == "Room B12", "the title is the new one, the place stays"); check(queue(d) == [("personalEvent", r, "set", ["title"])] or not say(queue(d)) and False, "only the title is queued"); others(d, ["personal_events"], "no other table changed, the unknown name waits"); check({k[0] for k in e} == {r}, "no other event changed")
    d = change("tick a task", lambda: tick(t["tick"])); e = pick(d, "checklist_items"); check(e[t["tick"], "is_checked"] == (0, 1) and {k[0] for k in e} == {t["tick"]}, "one task is ticked, no other changed"); check(queue(d) == [("task", t["tick"], "set", ["done"])] or not say(queue(d)) and False, "only `done` is queued"); others(d, ["checklist_items"], "no other table changed")
    d = change("delete a task and undo", lambda: delete_and_undo(t["delete"], "7-undo")); e = pick(d, "checklist_items"); say(queue(d)); gone, back = (e.get((t["delete"], "*")) or (None,))[0], [v[1] for (_, c), v in e.items() if c == "*" and v[1]]
    check(gone is not None and len(back) == 1 and len(e) == 2, "the task left, one came back, no other changed"); check(all(back[0][c] == gone[c] for c in ("content", "event_uid", "owner", "is_checked", "position", "order")), "with its text, its class and its place in the list")
    u = pick(d, "sync_unknown"); check(sorted((k[0].split("/")[1], v[0] and v[0]["fields"], v[1] and v[1]["fields"]) for k, v in u.items()) == sorted([(t["delete"], '{"newerTask":"kept"}', None), (back[0]["uuid"], None, '{"newerTask":"kept"}')]), "and the unknown name came with it"); others(d, ["checklist_items", "sync_unknown"], "no other table changed"); G["back"] = back[0]["uuid"]; alive("no crash")
def network():
    """The account answers again: it gets what was typed, and gives the values that it has."""
    a = snap("alone"); mode("up"); close(); A.start(); until("nothing to send", lambda: one("select count(*) from sync_queue where accepted is null and refused = '[]'") == "0", 90, 1); time.sleep(8); b = G["last"] = snap("sent"); d = diff(a, b); show(d, "the account answers"); r, m, t = G["revision"], G["meeting"], G["task"]
    # This server never sent the planted name, so it refuses it: the phone keeps one line that is never sent again.
    left = [(q["kind"], q["record"], json.loads(q["fields"]), [x["field"] for x in json.loads(q["refused"])]) for q in b["sync_queue"].values()]; say(json.dumps(list(b["sync_queue"].values()))[:900]); check(left == [("task", G["back"], ["newerTask"], ["newerTask"])], f"only the planted name of the task that came back is left, refused: {left}")
    check(all(b["personal_events"][r][c] == v for c, v in dict(title="Revision two", location="Room B12").items()) and b["subject_overrides"]["matiere 2"]["note"] == "Bring the book" and b["checklist_items"][t["read"]]["content"] == "read chapter seven" and b["checklist_items"][t["move"]]["event_uid"] == m, "the four values and the edit stay on the phone")
    got = {f"{x['kind']}/{x['record']}": x for x in json.loads(student("read", ONE))}; say(json.dumps(got[f"personalEvent/{r}"])[:600]); say(json.dumps(got.get(f"task/{G['back']}"))[:600]); check("Revision two" in json.dumps(got[f"personalEvent/{r}"]) and "Room B12" in json.dumps(got[f"personalEvent/{r}"]) and f"task/{G['back']}" in got, "the account has the edit, the place and the task that came back"); alive("no crash")
def no_room():
    """The phone refuses to write at the start. The next edit places what waits."""
    m = G["meeting"]; mode("503"); close(); end = int(A.sh("date +%s")) + 75
    sql(f"update personal_events set location = null where uid = '{m}'; insert into sync_unknown (kind, record, fields, whole) values ('personalEvent', '{m}', '{{\"location\":\"Room C3\",\"newer\":\"kept\"}}', 0); create trigger no_room before update on personal_events when cast(strftime('%s', 'now') as integer) < {end} begin select raise(abort, 'no room'); end"); a = snap("no-room", True); tidy(); A.start(); time.sleep(20)
    check(int(A.sh("date +%s")) < end, "the phone still refuses"); d = diff(a, snap("no-room-b")); show(d, "a start that cannot write"); same(d, {}, "nothing changed, the value waits in its copy"); alive("the app opens anyway"); time.sleep(max(0, end - int(A.sh("date +%s"))) + 2)
    d = change("the next edit of this event", lambda: edit_event(m, "Meeting two")); e = pick(d, "personal_events"); check(e[m, "title"] == ("Meeting", "Meeting two") and e[m, "location"] == (None, "Room C3"), "the edit is saved, and the value got its column"); check(pick(d, "sync_unknown") == {(f"personalEvent/{m}", "fields"): ('{"location":"Room C3","newer":"kept"}', '{"newer":"kept"}')}, "the unknown name still waits"); check(queue(d) == [("personalEvent", m, "set", ["title"])] or not say(queue(d)) and False, "only what was typed is queued")
    probe("after an edit"); close(); tidy(); sql("drop trigger no_room"); tidy(); A.start(); time.sleep(15); alive("the app opens again")

# --- 2. a phone without an account, as everybody has today
def masked(d):
    """Without the instants and the new ids, to compare two runs."""
    known = json.dumps(G["before"]); mask = lambda v: re.sub(UUID, lambda m: m[0] if m[0] in known else "new", re.sub(INSTANT, "T", json.dumps(v, sort_keys=True, ensure_ascii=False)))
    return sorted(mask([*k, *v]) for k, v in d.items())
def empty_edits(name):
    r, t = G["revision"], G["task"]; out = [masked(change(f"`{name}`: edit an event", lambda: edit_event(r, "Revision two"))), masked(change(f"`{name}`: tick a task", lambda: tick(t["tick"]))), masked(change(f"`{name}`: delete a task and undo", lambda: delete_and_undo(t["delete"], f"8-undo-{name}")))]
    probe(f"`{name}`"); return out
def without_account():
    mode("up"); student("small", ONE); A.clear(); install("before"); make_student(); mode("503"); G["before"] = plain_start("a plain start of `before`, without an account"); check(not G["before"]["sync_unknown"] and not G["before"]["sync_queue"], "`sync_unknown` is empty"); A.sh(f"cp {DB} /data/local/tmp/kept.db")
    install("after"); A.start(); time.sleep(25); b = G["last"] = snap("empty"); d = diff(G["before"], b); show(d, "the first start of `after`"); same(d, {}, "every row of every table is the same"); alive("no crash"); A.shot("8-without-account")
def empty_after():
    G["with after"] = empty_edits("after"); b = snap("end"); r, t = G["revision"], G["task"]; check(b["personal_events"][r]["title"] == "Revision two" and b["checklist_items"][t["tick"]]["is_checked"] == 1 and sum(x["content"] == "delete me" for x in b["checklist_items"].values()) == 1, "the event is edited, the task is ticked, the deleted one is back"); check(not b["sync_queue"] and not b["sync_unknown"], "nothing is queued, no copy"); alive("no crash")
def empty_before():
    """The same edits with the version of before, from the same database."""
    close(); A.sh(f"cat /data/local/tmp/kept.db > {DB}; rm -f {DB}-wal {DB}-shm"); install("before"); check(not diff(G["before"], snap("back", True)), "the same database again"); A.start(); time.sleep(20); mine = empty_edits("before")
    for what, x, y in zip(("the edit", "the tick", "the undo"), mine, G["with after"]): check(x == y, f"{what} writes the same rows in both versions" + ("" if x == y else f": {x} against {y}"))
if __name__ == "__main__": steps([with_account, plant, update, screens, edits, network, no_room, without_account, empty_after, empty_before], [A])
