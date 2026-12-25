"""The copy set aside, on a real phone: joining, sign-out, the row, its question, and a second joining."""
import json, re, time
from phone import *
from phone import CH, P
A = Phone("emulator-5554", "A"); ONE, TWO = f"{OUT}/one.json", f"{OUT}/two.json"; DB = f"/data/data/{P}/files/SQLite/timecalendar.db"; G = {}
def sql(q):
    """In the database of the running app."""
    open("/tmp/q.sql", "w").write(".timeout 5000\n" + q + ";\n"); A.adb("push", "/tmp/q.sql", "/data/local/tmp/q.sql"); out = A.sh(f"sqlite3 {DB} < /data/local/tmp/q.sql").strip()
    if re.search("rror|not found|denied", out): raise Exception(out)
    return out
def write(q):
    """The app keeps its database for itself: stopped, written, started again."""
    A.home(); time.sleep(2); A.stop(); time.sleep(1); sql(q + "; pragma wal_checkpoint(truncate)"); A.sh(f"rm -f {DB}-wal {DB}-shm"); A.start(); time.sleep(10)
titles = lambda: sorted(filter(None, sql("select title from personal_events").split("\n")))
tasks = lambda: sql("select content || ' ' || coalesce(position, 'none') from checklist_items order by position, \"order\"").split("\n")
words = lambda: " ".join(t for n in A.dump() for t in (n["text"], n["desc"]))
def says(text, what, no=False):
    w = words(); check((text in w) != no, what + ("" if (text in w) != no else f": {w[:900]}"))
def reach(p):
    for _ in range(6):
        n = A.find(p)
        if n: return n
        A.sh("input swipe 540 1700 540 900 400"); time.sleep(1)
    raise Missing(f"{p} not in {A.seen()}")
def press(p): x, y = A.at(reach(p)); A.sh(f"input tap {x} {y}"); time.sleep(1.5)
def account(): A.link("account"); time.sleep(3)
def event(text): A.link("personal-event-form"); A.type("personal-event-title-input", text); A.tap("personal-event-save$"); time.sleep(2)
def task(text): A.link("task-add?eventUid=c0-2"); A.type("task-add-content", text); A.tap("task-add-save$"); time.sleep(2)
def sign_in(state):
    A.sh(f"am force-stop {CH}"); A.sh(f"pm clear {CH}"); time.sleep(2); A.sh(f"pm grant {CH} android.permission.POST_NOTIFICATIONS"); account(); reach("account-sign-in-email"); A.login(json.load(open(state))["email"]); A.enter()
def server(since): return [r["path"] for r in requests(since) if r["path"].startswith("/v1/sync") or r["path"].startswith("/v1/account")]

def prepare():
    s = json.loads(student("small", ONE)); student("small", TWO); A.clear(); A.start(); time.sleep(10); A.link(f"dev-import?token={s['link']}")
    until("the classes", lambda: A.counts()["calendar_events"] >= 100, 120, 2); time.sleep(5)
    event("before"); task("one"); task("two"); task("three"); check(titles() == ["before"], "an event, and three tasks"); say(tasks()); say(sql("pragma user_version"))
def no_positions():
    """The tasks of the version before, on a phone that refuses to write them. Then a sign-in."""
    end = int(A.sh("date +%s")) + 130; left = lambda: end - int(A.sh("date +%s"))
    write(f"update checklist_items set position = null; pragma user_version = 0; create trigger no_room before update on checklist_items when cast(strftime('%s', 'now') as integer) < {end} begin select raise(abort, 'no room'); end")
    check(all(t.endswith("none") for t in tasks()) and sql("pragma user_version") == "0", "no task has a position, the check at the start failed"); mark = now(); sign_in(ONE); A.wait("joining-failed", 90); check(left() > 0, f"still no room, {left()} s left"); time.sleep(1); A.shot("1-no-room"); say(words()[:400]); check(not server(mark), "no request about the account or its data")
    time.sleep(max(0, left()) + 2); press("joining-failed-retry"); A.wait("joining-question", 60); check(sql("pragma user_version") == "1" and not any(t.endswith("none") for t in tasks()), "[Try again] gives the positions first"); say(tasks()); say("requests:", server(mark))
def first_joining():
    reach("joining-question-do-not-add"); says("right away", "no older copy: the sheet names none", no=True); A.shot("2-first-question"); press("joining-question-do-not-add"); A.gone("joining-question|joining-wait", 60); time.sleep(3) # an empty account has nothing to tell: the sheet closes by itself
    check(titles() == [], "the phone shows the account, which is empty"); say("set aside:", sql("select table_name, count(*) from set_aside_rows group by 1")); check(sql("select content from set_aside_rows where table_name = 'user_version'") == "1", "the mark is with the copy")
def sign_out():
    account(); press("account-sign-out"); A.wait("sign-out-remove"); time.sleep(1); A.shot("3-sign-out"); reach("sign-out-remove"); says("will be erased", "[Remove the data] says that the copy goes too"); press("sign-out-keep"); time.sleep(4)
    if A.find("sign-out-go-on"): press("sign-out-go-on"); time.sleep(4)
    account(); reach("account-put-back"); A.shot("4-row"); says("Put back the data from before", "signed out: the account screen has the row")
def question():
    press("account-put-back"); A.wait("android:id/button1", 20); A.shot("5-question"); says("It will replace what", "the question is asked with nothing to lose"); says("not in any account", "and warns of nothing", no=True); A.tap("android:id/button2"); time.sleep(2); check(titles() == [], "[Cancel] changes nothing")
    event("after"); account(); press("account-put-back"); A.wait("android:id/button1", 20); A.shot("6-question-with-one"); says("1 item on", "it counts the item that would be lost"); A.tap("android:id/button2"); time.sleep(2); check(titles() == ["after"], "[Cancel] changes nothing")
def second_joining():
    """Another student: the sheet names the copy that it would replace."""
    sign_in(TWO); A.wait("joining-question", 90); reach("joining-question-do-not-add"); time.sleep(1); A.shot("7-second-question"); says("It replaces your data from before", "the sheet has the date of the older copy"); press("joining-question-cancel"); time.sleep(4); check(titles() == ["after"], "[Cancel] changes nothing")
def put_back():
    """The copy is made one of the version before: no positions, and no mark."""
    write("update set_aside_rows set content = json_set(content, '$.position', null) where table_name = 'checklist_items'; update set_aside_rows set content = '0' where table_name = 'user_version'")
    account(); press("account-put-back"); A.wait("android:id/button1", 20); A.tap("android:id/button1"); time.sleep(5); A.shot("8-put-back"); check(titles() == ["before"], "the data from before is back, in place of the other"); say(tasks()); order = [t.split()[0] for t in tasks()]
    check(sorted(order) == ["one", "three", "two"] and not any(t.endswith("none") for t in tasks()) and sql("pragma user_version") == "1", "its tasks got their positions, before a new start"); check(not A.find("account-put-back"), "the row is gone"); check(sql("select count(*) from set_aside_rows") == "0", "and the copy with it")
    A.link("event-details/c0-2"); time.sleep(4); A.shot("9-tasks"); check(all(t in words() for t in ("one", "two", "three")), "the screen shows the tasks"); A.stop(); time.sleep(1); A.start(); time.sleep(8); check([t.split()[0] for t in tasks()] == order and titles() == ["before"], "the same after a new start")
if __name__ == "__main__": steps([prepare, no_positions, first_joining, sign_out, question, second_joining, put_back], [A])
