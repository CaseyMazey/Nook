"""
LINE-DOODLES.PY — schwarze Federzeichnung auf Weiß → Linie auf transparentem Grund

Tooling, kein Teil der App (scripts/ wird nicht deployt). Macht aus einem
Doodle-Bild (z. B. von gen-image.py, Prompt „black ink fineliner pen drawing,
plain white background“) ein PNG, das NUR aus der Linie besteht: Die Dunkelheit
wird zur Deckkraft, Papier und Schatten verschwinden, die Linie bekommt eine
Farbe. Pro Motiv entstehen zwei Dateien nach <ziel>/:
  <name>.png         Tag: Linie in dunklem Braun
  <name>-night.png   Nacht: Linie in Creme

Die Linienfarben sind Illustrationsfarben (erlaubte Ausnahme der Farbregel,
siehe CLAUDE.md), keine UI-Farben.

Aufruf (Repo-Root), Name=Datei[:Liniendicke], mehrere möglich:
  python scripts/line-doodles.py assets/themes/fensternische/doodles \
      flower=assets/_raw/cozy-doodles3/flower-1.png star=assets/_raw/cozy-doodles3/star-1.png
Optional: --size 240 (längste Kante in px, 2x Anzeigegröße) --thicken 7 (Liniendicke:
ungerade Zahl, Dilatation vor dem Verkleinern; dünne Federlinien würden sonst zu
Haarlinien) --opacity 0.8 --opacity-night 0.65 --ink "#4a3626" --ink-night "#e9dcc3"
"""
import argparse
import sys
from pathlib import Path

from PIL import Image, ImageFilter


def hex_rgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def line_alpha(src, thicken):
    """Alpha-Maske aus der Dunkelheit. Nur wirklich dunkle Töne zählen als Linie
    (Federlinien sind dunkel, Papierschatten und Vignette nicht): ab einer
    Schwelle knapp unter der Papierhelligkeit wird es transparent, die dunkelste
    Linie (2. Perzentil) ist voll deckend. Der äußere Rand (5 %) wird ausgeblendet,
    dort sitzen oft Schatten und Kanten."""
    lum = src.convert("L")
    hist = lum.histogram()
    total = sum(hist)

    def pct(p):
        acc = 0
        for v, n in enumerate(hist):
            acc += n
            if acc >= total * p:
                return v
        return 255

    paper, ink = pct(0.95), pct(0.02)
    thr = min(paper - 45, 205)           # heller als das = Papier, nicht Linie
    span = max(thr - ink, 1)
    alpha = lum.point(lambda v: 0 if v >= thr else max(0, min(255, int((thr - v) * 255 / span))))
    m = int(min(alpha.size) * 0.05)
    w, h = alpha.size
    alpha.paste(0, (0, 0, w, m)); alpha.paste(0, (0, h - m, w, h))
    alpha.paste(0, (0, 0, m, h)); alpha.paste(0, (w - m, 0, w, h))
    if thicken > 1:
        alpha = alpha.filter(ImageFilter.MaxFilter(thicken))
    return alpha


def render(alpha, color, opacity, size):
    box = alpha.point(lambda v: 255 if v > 40 else 0).getbbox()
    if not box:
        raise SystemExit("Keine Linie gefunden")
    pad = int(max(box[2] - box[0], box[3] - box[1]) * 0.04)
    box = (max(0, box[0] - pad), max(0, box[1] - pad), min(alpha.width, box[2] + pad), min(alpha.height, box[3] + pad))
    alpha = alpha.crop(box)
    scale = size / max(alpha.size)
    alpha = alpha.resize((max(1, round(alpha.width * scale)), max(1, round(alpha.height * scale))), Image.LANCZOS)
    alpha = alpha.point(lambda v: int(v * opacity))
    out = Image.new("RGBA", alpha.size, color + (0,))
    out.putalpha(alpha)
    return out


def main():
    p = argparse.ArgumentParser()
    p.add_argument("dst")
    p.add_argument("items", nargs="+", help="name=pfad.png oder name=pfad.png:dicke (Liniendicke je Motiv)")
    p.add_argument("--size", type=int, default=240)
    p.add_argument("--thicken", type=int, default=7)
    p.add_argument("--opacity", type=float, default=0.8)
    p.add_argument("--opacity-night", type=float, default=0.65)
    p.add_argument("--ink", default="#4a3626")
    p.add_argument("--ink-night", default="#e9dcc3")
    a = p.parse_args()
    dst = Path(a.dst)
    dst.mkdir(parents=True, exist_ok=True)
    for item in a.items:
        if "=" not in item:
            sys.exit(f"Erwartet name=pfad, bekam: {item}")
        name, path = item.split("=", 1)
        thick = a.thicken
        if path.rsplit(":", 1)[-1].isdigit() and not path.rsplit(":", 1)[0].endswith(":"):
            path, thick = path.rsplit(":", 1)[0], int(path.rsplit(":", 1)[1])
        alpha = line_alpha(Image.open(path), thick)
        day = render(alpha, hex_rgb(a.ink), a.opacity, a.size)
        night = render(alpha, hex_rgb(a.ink_night), a.opacity_night, a.size)
        day.save(dst / f"{name}.png", optimize=True)
        night.save(dst / f"{name}-night.png", optimize=True)
        print(f"{name}: {day.size[0]}x{day.size[1]}, {(dst / f'{name}.png').stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
