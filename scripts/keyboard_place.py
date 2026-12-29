"""The keyboard and the page of a class, the same steps for every variant. To play after keeps_place.py:student."""
import keeps_place as K
from drive import *
A = K.A; TASK = "Un seul travail"
KEY = r"^(Clavier suivant|space|emoji|shift|dictation|inputView)$"
def keys(ns=None):
    """The top of the keyboard, or None when it is closed."""
    tops = [n["b"][1] for n in ns or A.dump() if (re.match(KEY, n["id"]) or re.match("^(espace|Clavier suivant)$", n["text"])) and bounds(n["b"]) and 300 < n["b"][1] < A.height - 20]; return round(min(tops)) if tops else None
def opened(what): return until(f"the keyboard is open ({what})", keys, 45, .5)
def closed(what): until(f"the keyboard is closed ({what})", lambda: not keys(), 45, .5); time.sleep(1.5)
def field(text):
    """The place of a task: its text is the value or the label of its field."""
    ns = [n for n in A.dump() if text in (n["text"], n["desc"]) and bounds(n["b"])]; return max(ns, key=lambda n: n["b"][0])["b"] if ns else None # the check on its left has the same name
def is_above(text, what):
    time.sleep(1.5); top, b = opened(what), field(text); A.shot(what); check(b is not None and b[3] <= top + 1 and b[1] >= K.HEADER, f"{what}: the task ends at {b and round(b[3])}, the keyboard begins at {top}")
def title_right(what):
    y = K.title(); A.shot(what); check(y is not None and K.HEADER <= y < 200, f"{what}: the title begins at {y}")
def short(): K.short_by_touch(); time.sleep(1.5); K.nudge()
def touch_text(b):
    """held as a finger does: a tap without any length does not reach a text field just after a scroll"""
    A.hand("press", round((b[0] + b[2]) / 2), round((b[1] + b[3]) / 2), "--hold-ms", 150)
def put_away():
    """as a student: a touch beside the text, in the margin of the page"""
    A.touch(396, 250); time.sleep(2)
def end(): [A.hand("swipe", 200, 700, 200, 150) for _ in range(6)]; time.sleep(2)
def real_close():
    """a short page: the task is touched, the keyboard is put away, three times"""
    bad = 0
    for n in range(3):
        short(); touch_text(field(TASK)); opened("task"); n or A.shot("real-close-open"); put_away(); closed("put away"); y = K.title(); say(f"real close {n}: the title begins at {y}"); A.shot(f"real-close-{n}"); bad += not (y and K.HEADER <= y < 200)
    check(not bad, f"after a real close of the keyboard the title is right ({3 - bad} of 3)")
def last_task():
    """the last task of a long list goes above the keyboard, also after a return"""
    last = f"Travail numéro {K.LONG - 1}"; K.start(); A.go(K.CLASS, "event-details-more"); time.sleep(1.5); end(); b = field(last); check(b, "the last task is on the screen"); A.shot("last-0-end"); touch_text(b); is_above(last, "last-1-first-tap")
    put_away(); closed("last task"); end(); a = K.calm(); K.away(4); m = K.moved(a, K.calm()); A.shot("last-2-after-return"); check(not m, f"the end of the long page stays after a return {m or ''}"); touch_text(field(last)); is_above(last, "last-3-tap-after-return")
def left_open():
    """left with the keyboard open: short page, then long page"""
    for n in range(3):
        short(); touch_text(field(TASK)); opened("task"); K.away(4); A.shot(f"left-open-{n}-back"); say("the keyboard after the return:", keys()); y = K.title(); check(y and K.HEADER <= y < 200, f"back, the title begins at {y}")
        if keys(): put_away(); closed("after the return")
        title_right(f"left-open-{n}-closed")
    K.start(); A.go(K.CLASS, "event-details-more"); time.sleep(1.5); A.hand("swipe", 394, 700, 394, 450); time.sleep(3) # beside the text
    text = [n["desc"] for n in A.dump() if n["desc"].startswith("Travail numéro") and 600 < n["b"][1] < 780][-1]; say("a task that the keyboard would hide:", text)
    touch_text(field(text)); is_above(text, "left-open-long-1"); K.away(4); time.sleep(1); A.shot("left-open-long-2-back"); b = field(text); check(b and b[1] >= K.HEADER and (not keys() or b[3] <= keys() + 1), f"the task is still in view: {b}, keyboard {keys()}")
def new_task_row():
    """Ajouter une tâche at the end of the long list: the new empty row is above the keyboard"""
    K.start(); A.go(K.CLASS, "event-details-more"); time.sleep(1.5); end(); A.tap("Ajouter une tâche"); top = opened("new task"); time.sleep(1.5); A.typed("Nouveau travail"); is_above("Nouveau travail", "new-row"); put_away(); closed("new row"); A.shot("new-row-closed")
def sheet(name, path, field_id):
    """the page opens with its keyboard: it is put away, the page goes to its end, the app is left"""
    bad = 0
    for n in range(5):
        K.start(); A.go(path, field_id); opened(name); put_away(); closed(name); end(); a = K.calm(); n or A.shot(f"{name}-0-before"); K.away(3); m = K.moved(a, K.calm()); n or A.shot(f"{name}-0-after"); say(f"{name} {n}:", f"MOVED {m}" if m else "same place", "keyboard", keys()); bad += bool(m)
    check(not bad, f"{name}: the page is at the same place after each return ({5 - bad} of 5)")
def own_event_closed():
    """a new event, its keyboard put away, at the end of the page"""
    sheet("own-event-closed", "personal-event-form", "personal-event-title-input")
def new_task_closed():
    """a new task, its keyboard put away, at the end of the page"""
    sheet("new-task-closed", "task-add", "task-add-content-input")
def own_event_fields():
    """a new event: the notes, under the keyboard at first, are touched and get ten lines; then the calendar of the end opens in the form"""
    box = lambda i: next((n["b"] for n in A.dump() if n["id"] == i), None); N = "personal-event-description-input"
    K.start(); A.go("personal-event-form", "personal-event-title-input"); top = opened("title"); A.hand("swipe", 394, 480, 394, 250); time.sleep(2); A.shot("fields-0-moved"); b = box(N); touch_text([b[0], b[1], b[2], min(b[3], b[1] + 40)]); time.sleep(2); top, b = keys(), box(N); A.shot("fields-1-notes"); check(top and b[1] < top - 20, f"the notes begin at {round(b[1])}, the keyboard at {top}")
    for n in range(10): A.typed(f"Ligne {n}"); A.hand("keyboard", "enter")
    time.sleep(1.5); top, b = keys(), box(N); A.shot("fields-2-ten-lines"); check(top and b[3] <= top + 1, f"after ten lines the notes end at {round(b[3])}, the keyboard begins at {top}")
    K.away(4); A.shot("fields-3-back"); K.start(); A.go("personal-event-form", "personal-event-title-input"); opened("title"); b = box("personal-event-end-picker"); A.hand("press", round(b[0] + 60), round((b[1] + b[3]) / 2)); time.sleep(3); A.shot("fields-4-calendar")
def simlock(*a):
    """The place on the Mac belongs to the ssh session that took it: its name is in the lease."""
    lease = json.load(open(os.path.expanduser("~/e01-proof/lease.json")))["lease"]; r = subprocess.run(["simlock", *a, "--lease", lease["id"]], capture_output=True, text=True, timeout=60, env={**os.environ, "SIMLOCK_AGENT_ID": lease["ownerId"]}); check(r.returncode == 0, f"simlock {a[0]} {r.stderr[-200:]}"); time.sleep(3)
def turned():
    """turned on its side and back, with a return in each"""
    short(); simlock("rotate", "landscape-left"); A.shot("turned-1"); a = K.calm(); K.away(4); m = K.moved(a, K.calm()); A.shot("turned-2-back"); check(not m, f"on its side, the page is at the same place {m or ''}"); simlock("rotate", "portrait"); time.sleep(2); title_right("turned-3-upright"); K.away(4); title_right("turned-4-back")
def largest_text():
    """the largest text size: at the top of the page, then at its end"""
    A.sim("ui", "content_size", "accessibility-extra-extra-extra-large")
    try:
        K.short_by_touch(); time.sleep(1.5); a = K.calm(); A.shot("largest-1"); y = K.title(); check(y and y >= K.HEADER, f"the title begins at {y}"); K.away(4); m = K.moved(a, K.calm()); A.shot("largest-2-back"); check(not m, f"at the top, the same place {m or ''}")
        end(); a = K.calm(); A.shot("largest-3-end"); K.away(4); m = K.moved(a, K.calm()); A.shot("largest-4-end-back"); check(not m, f"at the end, the same place {m or ''}")
    finally: A.sim("ui", "content_size", "large")
if __name__ == "__main__": play(A, [real_close, last_task, left_open, new_task_row, own_event_closed, new_task_closed, own_event_fields, turned, largest_text])
