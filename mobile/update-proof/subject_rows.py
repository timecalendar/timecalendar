"""The rows "Emoji" and "Exams" of the Subject screen, on a real phone: `main`, then the pull request over it."""
from learned_fields import *
KEY = "subject-editor?key=matiere%202"; EMOJI, EXAM, SECTION = ("^subject-editor-emoji$", "^subject-editor-exam-rule$", "^subject-editor-note-cell$")
TEXT = {"en": dict(books="Reading", never="Never count as exam"), "fr": dict(books="Lecture", never="Ne jamais compter comme examen")}
LOOKS = {"en-light": ("en", False, 1), "fr-light": ("fr", False, 1), "fr-dark": ("fr", True, 1), "fr-large": ("fr", False, 1.3), "fr-largest": ("fr", False, 2)}
ORDER = ["name-input", "color", "emoji", "exam-rule", "note-cell"] # from the top of the screen to its end
place = lambda name: next((i for i, o in enumerate(ORDER) if re.match(rf"\^?subject-editor-{o}", name)), None)
def size(): w, h = [int(v) for v in re.findall(r"(\d+)x(\d+)", A.sh("wm size"))[-1]]; return w, h
def bring(p, top=.1, low=.8, sideways=False):
    """Scrolls until the whole element is in the middle part of the screen."""
    w, h = size()[::-1] if sideways else size(); x = w // 2
    for _ in range(20):
        ns = A.dump(); n = A.find(p, ns)
        if n and n["b"][1] > h * top and n["b"][3] < h * low: return n
        seen = [i for i in (place(o["id"]) for o in ns) if i is not None]; up = n["b"][3] >= h * low if n else not seen or max(seen) < place(p)
        A.sh(f"input swipe {x} {int(h*(.7 if up else .4))} {x} {int(h*(.45 if up else .65))} 500"); time.sleep(1)
    raise Missing(f"{p} not in {A.seen()}")
def look(name):
    lang, dark, scale = LOOKS[name]; A.stop(); A.sh(f"cmd uimode night {'yes' if dark else 'no'}"); A.sh(f"settings put system font_scale {scale}"); time.sleep(2); A.start(); time.sleep(10)
    if G.get("lang") != lang: page("language-settings"); A.tap(f"^settings-language-choice-{lang}$|^{'English' if lang == 'en' else 'Français'}$"); time.sleep(2); G["lang"] = lang; close(); A.start(); time.sleep(10)
    page(KEY); return TEXT[lang]
def widths(app, what, sideways=False):
    """The rows against the card of the note, which always had the full width."""
    rows = {}
    for row, p in (("emoji", EMOJI), ("exams", EXAM)): rows[row] = bring(p, sideways=sideways)["b"]
    card = bring(SECTION, low=.97, sideways=sideways)["b"]; say(f"{app}, {what}: card {card[0]}..{card[2]}", {k: f"{b[0]}..{b[2]}, high {b[3]-b[1]}" for k, b in rows.items()})
    full = all(abs(b[0] - card[0]) <= 2 and abs(b[2] - card[2]) <= 2 for b in rows.values())
    if app == "after": check(full, f"{what}: both rows have the width of their section")
    else: check(not full, f"{what}: on `main` the rows are narrower (the fault)")
    return card
def choose(app, name, t, row, p, word, shown):
    b = bring(p)["b"]; right = (size()[0] - b[0]) if app == "after" else b[2]; A.sh(f"input tap {right-50} {(b[1]+b[3])//2}"); A.wait(word, 15); time.sleep(1); A.shot(f"{app}-{name}-{row}-menu"); check(True, f"{name}: a press at the right end of the row `{row}` opens its menu"); A.tap(word); time.sleep(2)
    texts = " ".join([n["text"] + n["desc"] for n in A.dump()]); check(re.search(shown, texts) is not None, f"{name}: the choice is on the row `{row}`")
def subject_screen(app, name, menus):
    t = look(name); bring(EXAM); A.shot(f"{app}-{name}-1"); widths(app, name)
    if not menus: return
    choose(app, name, t, "emoji", EMOJI, t["books"], t["books"]); choose(app, name, t, "exams", EXAM, t["never"], t["never"]); widths(app, f"{name}, after the two choices"); bring(EXAM); A.shot(f"{app}-{name}-2-chosen"); alive("no crash")
def data(): student("small", ONE); install("before"); make_student()
def before_subject():
    for name in ("en-light", "fr-dark", "fr-largest"): subject_screen("before", name, False)
    subject_screen("before", "fr-light", True)
def update(): close(); install("after")
def after_subject():
    for name in LOOKS: subject_screen("after", name, True)
def sideways():
    look("fr-light"); A.sh("settings put system accelerometer_rotation 0; settings put system user_rotation 1"); time.sleep(5); widths("after", "turned on its side", True); bring(EXAM, sideways=True); A.shot("after-sideways"); A.sh("settings put system user_rotation 0"); time.sleep(5); widths("after", "and back upright"); alive("no crash")
def saved():
    t = look("fr-light"); choose("after", "save", t, "emoji", EMOJI, t["books"], t["books"]); choose("after", "save", t, "exams", EXAM, t["never"], t["never"]); A.tap("subject-editor-save$"); time.sleep(4); say(sql("select * from subject_overrides")); close(); A.start(); time.sleep(10); page(KEY); bring(EXAM); A.shot("after-saved-and-opened-again")
    texts = " ".join(n["text"] + n["desc"] for n in A.dump()); check(t["books"] in texts and t["never"] in texts, "both choices are saved"); widths("after", "opened again with the saved choices")
def hold(p): x, y = A.at(A.wait(p, 30)); A.sh(f"input swipe {x} {y} {x} {y} 900"); time.sleep(2)
def lists(app):
    look("en-light"); close(); A.start(); time.sleep(10); A.shot(f"{app}-list-home"); hold("^home-event-(?!menu|exam)"); A.shot(f"{app}-list-home-menu"); A.sh("input keyevent 4"); time.sleep(1)
    page("personal-events"); say("personal events:", [n["b"] for n in A.dump() if re.match("personal-event-row-[0-9a-f-]+$", n["id"])]); A.shot(f"{app}-list-personal-events"); page("hidden-events"); say("hidden:", [n["b"] for n in A.dump() if n["id"].startswith("hidden-events-") and n["text"] == ""][:6]); A.shot(f"{app}-list-hidden")
    close(); A.start(); time.sleep(10); A.tap("^Calendar$"); time.sleep(4); A.tap("^calendar-view$"); A.tap("^Agenda$"); time.sleep(4); A.shot(f"{app}-list-agenda"); say("agenda:", [n["b"] for n in A.dump() if n["id"].startswith("agenda-event-")]); hold("^agenda-event-"); A.shot(f"{app}-list-agenda-menu"); A.sh("input keyevent 4"); alive("no crash")
def lists_before(): lists("before")
def lists_after(): lists("after")
if __name__ == "__main__": steps([data, before_subject, lists_before, update, after_subject, sideways, saved, lists_after], [A])
