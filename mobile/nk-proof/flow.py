"""The values that no copy will hold, on a real phone: question, [Compare], back, a kill, both answers."""
import json, re, time
from phone import *
from phone import P, CH
A = Phone("emulator-5554", "A"); ONE = f"{OUT}/one.json"; DB = f"/data/data/{P}/files/SQLite/timecalendar.db"
def sql(q):
    open("/tmp/q.sql", "w").write(".timeout 5000\n" + q + ";\n"); A.adb("push", "/tmp/q.sql", "/data/local/tmp/q.sql"); out = A.sh(f"sqlite3 {DB} < /data/local/tmp/q.sql").strip()
    if re.search("rror|not found|denied", out): raise Exception(out)
    return out
def write(q):
    A.home(); time.sleep(2); A.stop(); time.sleep(1); sql(q + "; pragma wal_checkpoint(truncate)"); A.sh(f"rm -f {DB}-wal {DB}-shm"); A.start(); time.sleep(10)
note = lambda: sql("select note from subject_overrides where normalized_key = 'matiere 0'")
older = lambda: sql("select content from set_aside_rows where table_name = 'subject_overrides'")
in_account = lambda: [r["fields"]["note"] for r in json.loads(student("read", ONE)) if r["kind"] == "subject"]
def set_note(t): write(f"insert into subject_overrides (normalized_key, raw_title, note, updated_at) values ('matiere 0', 'Matiere 0', '{t}', '2026-12-25T08:00:00.000Z') on conflict (normalized_key) do update set note = '{t}'")
words = lambda: " ".join(t for n in A.dump() for t in (n["text"], n["desc"]))
def says(text, what, no=False): w = words(); check((text in w) != no, what + ("" if (text in w) != no else f": {w[:1500]}"))
def reach(p, up=False):
    for _ in range(6):
        n = A.find(p)
        if n: return n
        A.sh("input swipe 540 900 540 1700 400" if up else "input swipe 540 1700 540 900 400"); time.sleep(1)
    raise Missing(f"{p} not in {A.seen()}")
def press(p, up=False): x, y = A.at(reach(p, up)); A.sh(f"input tap {x} {y}"); time.sleep(1.5)
def account(): A.link("account"); time.sleep(3)
def sign_in(): A.sh(f"am force-stop {CH}"); A.sh(f"pm clear {CH}"); time.sleep(2); A.sh(f"pm grant {CH} android.permission.POST_NOTIFICATIONS"); account(); reach("account-sign-in-email"); A.login(json.load(open(ONE))["email"]); A.enter()
def order(): return [f"{n['id'].split('/')[-1]}: {n['desc'] or n['text']}" for n in A.dump() if n["desc"] or n["text"]]

def older_copy():
    s = json.loads(student("account", ONE, "First note").split("\n")[-2]); A.clear(); A.start(); time.sleep(10); A.link(f"dev-import?token={s['link']}")
    until("the classes", lambda: A.counts()["calendar_events"] >= 100, 120, 2); time.sleep(5); set_note("Older note"); check(note() == "Older note", "the phone has a note")
    sign_in(); A.wait("joining-question", 90); reach("joining-question-do-not-add"); A.shot("0-first-question"); check(not A.find("joining-question-compare"), "no older copy: no [Compare]"); press("joining-question-do-not-add"); time.sleep(6); A.shot("1-first-end")
    check(note() == "First note", "the phone shows the account"); check("Older note" in older(), "the older note is in the copy")
def account_starts_again():
    account(); say(student("erase", ONE).strip()); A.stop(); A.start(); time.sleep(12); A.shot("2-deleted"); say("the account now:", student("account", ONE, "Note of the account").strip()[:60])
    set_note("Note of this phone"); check(note() == "Note of this phone" and in_account() == ["Note of the account"], "two notes for one subject")
def question():
    sign_in(); A.wait("joining-question$", 90); time.sleep(2); A.shot("3-question"); [say("  ", line) for line in order()]
    says("Your account has other values", "it has its own title"); says("1 subject has a different name, colour or note here", "and counts the subject")
    names = [n["id"].split("/")[-1] for n in A.dump()]; check(names.index("joining-question-account") < names.index("joining-question-differences") < names.index("joining-question-compare"), "read in this order: the counts, the line, [Compare]")
    compare = A.find("joining-question-compare$"); check(compare["desc"].startswith("Compare. 1 subject"), f"[Compare] says what it compares: {compare['desc']}")
    reach("joining-question-do-not-add"); A.shot("4-question-choices"); says("It replaces your data from before", "[Set aside] names the older copy")
def page():
    press("joining-question-compare", up=True); A.wait("joining-differences", 20); time.sleep(1); A.shot("5-page"); says("Note of this phone", "the page has the value here"); says("Note of the account", "and the one of the account")
    A.sh("input keyevent 4"); A.wait("joining-question-compare", 20); A.shot("6-back"); check(note() == "Note of this phone" and in_account() == ["Note of the account"] and "Older note" in older(), "back on the question, and nothing changed")
def kill():
    A.stop(); time.sleep(1); A.start(); time.sleep(12); check(note() == "Note of this phone" and "Older note" in older(), "killed before the answer: everything is still there")
    account(); A.shot("7-after-kill")
    if not A.find("joining-question"): [say("  ", line) for line in order()]; press("account-joining$")
    A.wait("joining-question$", 60); time.sleep(1); says("1 subject has a different name, colour or note here", "it asks again")
def go_on():
    press("joining-question-add$"); A.wait("joining-end|joining-differences", 60); time.sleep(3); A.shot("8-end"); check(note() == "Note of the account" and in_account() == ["Note of the account"], "[Continue]: the values of the account"); check("Older note" in older() and "Note of this phone" not in older(), "the older copy is still the older one")
def older_is_back():
    if A.find("joining-end-done|joining-done"): press("joining-end-done|joining-done")
    account(); press("account-sign-out"); A.wait("sign-out-keep"); press("sign-out-keep"); time.sleep(4)
    if A.find("sign-out-go-on"): press("sign-out-go-on"); time.sleep(4)
    account(); press("account-put-back"); A.wait("android:id/button1", 20); A.tap("android:id/button1"); time.sleep(5); check(note() == "Older note", "put back after [Continue]: the older note")
def set_aside():
    """The same again, with the other answer."""
    global ONE
    ONE = f"{OUT}/two.json"; older_copy(); account_starts_again(); sign_in(); A.wait("joining-question$", 90); press("joining-question-do-not-add"); time.sleep(6); A.shot("9-set-aside-end")
    check(note() == "Note of the account" and in_account() == ["Note of the account"], "[Set aside]: the values of the account"); check("Note of this phone" in older() and "Older note" not in older(), "the copy now holds this phone's note, in place of the older one")
if __name__ == "__main__": steps([older_copy, account_starts_again, question, page, kill, go_on, older_is_back, set_aside], [A])
