"""
THEME-CONTRAST.PY — Kontrast-Check für die Kernfarben eines Nook-Themes

Tooling, kein Teil der App (scripts/ wird nicht deployt). Rechnet die von
deriveThemeVars() (js/theme-engine.js) abgeleiteten Töne nach (Text-2/-3,
dunkler Akzent, Tönungen, Kartenfarbe bei Durchlässigkeit) und misst den
WCAG-Kontrast der wichtigsten Paare.

Aufruf:  python scripts/theme-contrast.py meine-farben.json

Eingabe (JSON): pro Theme-Variante ein Eintrag
  { "Name": { "op": 92,            # cardOpacity in %
              "fg": "#1a1310",     # optional: Textfarbe auf Akzent-Knöpfen
                                   #   (Standard: --sage-fg = #F8F5EE)
              "core": { "bg": "#…", "surface": "#…", "nav": "#…", "modal": "#…",
                        "text": "#…", "border": "#…", "accent": "#…",
                        "quicknote": "#…", "highlight": "#…" } } }

Richtwerte: Text 4,5 : 1. „Text-3“ (Hinweis-Text) ist bauartbedingt schwach
(auch im bisherigen Standard-Theme ~2,7) — dort nie Wichtiges anzeigen.
"""
import json, sys

def rgb(h):
    h = h.lstrip('#'); return [int(h[i:i+2], 16) for i in (0, 2, 4)]
def hexs(c): return '#' + ''.join('%02x' % max(0, min(255, round(v))) for v in c)
def mix(a, b, t):  # wie mixHex: t = Anteil b
    A, B = rgb(a), rgb(b)
    return hexs([round(x*(1-t) + y*t) for x, y in zip(A, B)])
def lin(c):
    c /= 255
    return c/12.92 if c <= 0.03928 else ((c+0.055)/1.055) ** 2.4
def L(h):
    r, g, b = rgb(h); return 0.2126*lin(r) + 0.7152*lin(g) + 0.0722*lin(b)
def cr(a, b):
    la, lb = L(a), L(b)
    if la < lb: la, lb = lb, la
    return (la+0.05)/(lb+0.05)
def over(fg, bg, alpha):  # fg mit Alpha über bg
    return mix(bg, fg, alpha)

SAGE_FG = '#F8F5EE'

def check(name, c, op, fg=None):
    SAGE_FG_L = fg or SAGE_FG
    isdark = (0.299*rgb(c['bg'])[0] + 0.587*rgb(c['bg'])[1] + 0.114*rgb(c['bg'])[2]) < 128
    tint = '#ffffff' if isdark else '#000000'
    surf = c['surface']
    # Karten sind mit op% über dem Hintergrund -> effektive Kartenfarbe
    card = mix(c['bg'], surf, op/100)
    text2 = mix(c['text'], c['bg'], 0.35)
    text3 = mix(c['text'], c['bg'], 0.6)
    sagedark = mix(c['accent'], '#000000', 0.25)
    quick = c.get('quicknote') or mix(surf, c['accent'], 0.12 if isdark else 0.14)
    quickt = mix(c['text'], c['accent'], 0.45)
    sagebg_card = over(c['accent'], card, 0.13)
    rows = [
        ('Text auf Karte',            c['text'], card, 4.5),
        ('Text auf Seite (bg)',       c['text'], c['bg'], 4.5),
        ('Text auf Navigation',       c['text'], c['nav'], 4.5),
        ('Text auf Dialog',           c['text'], c['modal'], 4.5),
        ('Text-2 auf Karte',          text2, card, 4.5),
        ('Text-3 auf Karte (Hinweis)', text3, card, 3.0),
        ('Akzent als Text auf Karte', c['accent'], card, 4.5),
        ('Dunkler Akzent auf Karte',  sagedark, card, 4.5),
        ('Knopf: Text auf Akzent',    SAGE_FG_L, c['accent'], 4.5),
        ('Knopf hover: Text auf dunk. Akzent', SAGE_FG_L, sagedark, 4.5),
        ('Akzent-Text auf Akzent-Tönung', c['accent'], sagebg_card, 4.5),
        ('Schnellnotiz-Text',         quickt, quick, 4.5),
        ('Rahmen sichtbar (UI) auf Karte', mix(card, c['border'], 0.28 if not isdark else 0.18), card, 1.0),
    ]
    print('\n== %s (Karten %d%%) ==' % (name, op))
    print('  effektive Karte: %s, Quicknote: %s' % (card, quick))
    bad = 0
    for label, fg, bg, need in rows:
        v = cr(fg, bg)
        ok = v >= need
        if not ok and need > 1: bad += 1
        print('  %-38s %5.2f  (min %.1f) %s' % (label, v, need, 'ok' if ok else 'ZU WENIG'))
    return bad

if __name__ == '__main__':
    themes = json.load(open(sys.argv[1]))
    total = 0
    for n, t in themes.items():
        total += check(n, t['core'], t['op'], t.get('fg'))
    print('\nVerstöße gesamt:', total)
