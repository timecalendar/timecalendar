"""The stories of the gallery: two languages, light and dark, then the largest letters."""
import re, sys, time
from phone import *
from phone import P
A = Phone("emulator-5554", "A")
STORIES = ["not-kept", "other-values", "other-values-tablet", "not-kept-other-account", "not-kept-differences", "end"]
WORDS = {"fr": "Votre compte|Ces données|Vos données|Ajouter|Vos calendriers", "en": "Your account|This data|Your data|Add|Your calendars"}
A.clear(); A.start(); time.sleep(12)
def show(story):
    A.link(f"developer/gallery/account-joining--{story}"); time.sleep(3)
def look(lang, dark, scale):
    A.stop(); A.sh(f"cmd locale set-app-locales {P} --user 0 --locales {lang}-{'FR' if lang == 'fr' else 'US'}"); A.sh(f"cmd uimode night {'yes' if dark else 'no'}"); A.sh(f"settings put system font_scale {scale}"); time.sleep(3); A.start(); time.sleep(8)
    for story in STORIES:
        name = f"{story}-{lang}-{'dark' if dark else 'light'}{'-largest' if scale > 1 else ''}"; show(story); w = " ".join(n["text"] + " " + n["desc"] for n in A.dump())
        check(re.search(WORDS[lang], w), f"{name}: {w[:160]}"); A.shot(name)
        if scale > 1:
            for n in range(2, 5): A.sh("input swipe 540 1900 540 600 600"); time.sleep(1.5); A.shot(f"{name}-{n}")
steps([type("S", (), {"__name__": f"{l}_{d}_{s}", "__call__": lambda self, a=(l, d, s): look(*a)})() for l in ("fr", "en") for d, s in ((False, 1), (True, 1), (False, 2))], [A])
