"""A page with a keyboard keeps its place when the app comes back. Every element of the page is measured before and after."""
import widget as W
from drive import *
A = W.A; G = {}; SHORT, LONG, HEADER = "Anglais TD", 40, 116
CLASS = f"event-details/{PHYSICS}"
def title(ns=None):
    """Where the title of the short class begins: the last of the elements that say it."""
    found = [n["b"][1] for n in ns or A.dump() if n["text"] == SHORT and bounds(n["b"])]; return round(found[-1]) if found else None
def layout(ns=None):
    """Where each element begins. An element that is there twice is left out, and what belongs to the system too."""
    seen = {}
    for n in ns or A.dump():
        key = f'{n["id"]}|{n["text"]}'
        if len(key) > 1 and bounds(n["b"]) and not re.search("défilement|^\\|\\d\\d:\\d\\d$|barres|batterie|cellulaires|Wi-Fi|avier", key): seen.setdefault(key, []).append(n["b"][1])
    return {k: round(v[0]) for k, v in seen.items() if len(v) == 1}
def moved(a, b):
    """The elements on both that are not at the same place: {how much: how many}"""
    out = {}
    for k in a.keys() & b.keys():
        if abs(a[k] - b[k]) > 1: out[b[k] - a[k]] = out.get(b[k] - a[k], 0) + 1
    return out
def calm():
    a = layout()
    for _ in range(12):
        time.sleep(.6); b = layout()
        if a and not moved(a, b): return b
        a = b
    raise Missing("the page never rests")
def away(s=3): A.home(); time.sleep(s); A.launch(); time.sleep(2.5)
def often(name, open_page, times, leave=away, prepare=None, top=None):
    """Opens the page, leaves the app, comes back. Then the same page must be at the same place."""
    bad = []
    for n in range(times):
        open_page(); time.sleep(1.5); prepare and prepare(); a = calm(); process = A.process(); n or A.shot(f"{name}-0-before"); leave(); b = calm(); m = moved(a, b); same = len(a.keys() & b.keys())
        check(A.process() == process, "the same app, not a new start") if A.process() != process else None
        t = title() if top else None; under = top and (t is None or t < HEADER)
        if same < 4: raise Missing(f"not the same page: {sorted(b)[:20]}")
        n or A.shot(f"{name}-0-after"); say(f"{name} {n}: {same} elements,", f"MOVED {m}" if m else "same place", f"title at {t}" if top else "", "UNDER THE HEADER" if under else "")
        if m or under: bad.append(m or t); A.shot(f"{name}-{n}-WRONG")
    G["count"] = G.get("count", 0) + times; G["bad"] = G.get("bad", 0) + len(bad); say(f"{name}: wrong {len(bad)} of {times}")
    check(not bad, f"{name}: the page is at the same place after each return")
def cold(path, proof): A.restart(path, proof)
def start(): A.restart("", None); time.sleep(3)
def nudge(): A.hand("swipe", 200, 600, 200, 540); time.sleep(1.2)
def student():
    """a new student; one class gets a long note and many tasks, one gets one task"""
    A.fresh(order("calendar", dict(feed=f"place-{time.strftime('%H%M%S')}", name="Licence 2")), 36); time.sleep(3); A.home(); time.sleep(1); A.stop(); time.sleep(1.5)
    db = sqlite3.connect(f"{A.box()}/Documents/SQLite/timecalendar.db"); now = "2026-12-29T00:00:00.000Z"; note = "Note longue : " + "relire le chapitre et refaire les exercices de la feuille. " * 9
    english = [r[0] for r in db.execute("select uid from calendar_events where title = 'Anglais TD' order by starts_at")]
    for n in range(LONG): db.execute('insert into checklist_items (uuid, event_uid, content, is_checked, "order", created_at, updated_at) values (?,?,?,?,?,?,?)', (f"long-{n}", PHYSICS, note if n == 0 else f"Travail numéro {n}", n % 3 == 0, n + 1, now, now))
    for e in english: db.execute('insert into checklist_items (uuid, event_uid, content, is_checked, "order", created_at, updated_at) values (?,?,?,?,?,?,?)', (f"one-{e}", e, "Un seul travail", 0, 1, now, now))
    db.commit(); db.close(); A.go(CLASS, "event-details-more"); time.sleep(2); A.shot("student-long"); A.see("Travail numéro 2")
def short_by_touch(): start(); A.press(A.see(SHORT)); A.see("event-details-more")
def class_by_touch():
    """a short class page, opened with a finger, moved a little as a reader does"""
    often("touch", short_by_touch, 8, prepare=nudge, top=True)
def class_by_link():
    """the same by its link, the app already open"""
    often("link", lambda: (start(), A.go(G["short"], "event-details-more")), 8, prepare=nudge, top=True)
def class_cold():
    """the same by its link, the app closed"""
    often("cold", lambda: cold(G["short"], "event-details-more"), 6, prepare=nudge, top=True)
def class_long_leave():
    """20 s, then a minute at the home screen"""
    often("twenty-seconds", short_by_touch, 2, leave=lambda: away(20), prepare=nudge, top=True); often("one-minute", short_by_touch, 1, leave=lambda: away(60), prepare=nudge, top=True)
def scrolled():
    """the long class page, left in the middle"""
    often("middle", lambda: (start(), A.go(CLASS, "event-details-more")), 5, prepare=lambda: (A.down(), time.sleep(1.5)))
def at_the_end():
    """the long class page, left at its end"""
    often("end", lambda: (start(), A.go(CLASS, "event-details-more")), 5, prepare=lambda: ([A.hand("swipe", 200, 700, 200, 150) for _ in range(6)], time.sleep(2), A.see("Ajouter une tâche", 5)))
def feedback():
    """keyboard-safe-action-layout: the page of a message to us"""
    often("feedback", lambda: (start(), A.go("feedback", "feedback-email-input")), 5, prepare=nudge)
def own_event():
    """keyboard-safe-action-layout: a new event"""
    often("own-event", lambda: (start(), A.go("personal-event-form", "personal-event-title-input")), 5, prepare=nudge)
def new_task():
    """quick-add-task-screen"""
    often("new-task", lambda: (start(), A.go("task-add", "task-add-content-input")), 5, prepare=nudge)
def by_widget():
    """the class opened from the widget, left, opened from the widget again"""
    W.place(); spot = W.rows()[0]["b"]; tap = lambda: A.hand("press", round((spot[0] + spot[2]) / 2), round((spot[1] + spot[3]) / 2))
    def from_widget(closed=False):
        if closed: A.stop()
        W.home(); check(W.rows(), "the widget is on the screen"); tap(); time.sleep(6 if closed else 3); A.hand("open", APP); A.see("event-details-more")
    often("widget", lambda: from_widget(True), 6, leave=lambda: (A.home(), time.sleep(3), from_widget()), prepare=nudge, top=True)
def shorts():
    e = A.rows("select uid from calendar_events where title = 'Anglais TD' order by starts_at desc limit 1"); G["short"] = f'event-details/{e[0]["uid"]}' if e else None; return True
if __name__ == "__main__":
    def with_short(j):
        def run(): shorts(); j()
        run.__name__, run.__doc__ = j.__name__, j.__doc__; return run
    try: play(A, [student, *map(with_short, [class_by_touch, class_by_link, class_cold, class_long_leave, scrolled, at_the_end, feedback, own_event, new_task]), by_widget])
    finally: print(f"RETURNS {G.get('count', 0)}, WRONG {G.get('bad', 0)}")
