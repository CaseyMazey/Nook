"""
GEN-IMAGE-WIDE.PY — breite Bilder (z. B. 5:1) mit Flux Kontext bearbeiten

Tooling, kein Teil der App (scripts/ wird nicht deployt). Flux Kontext
(gen-image.py --ref) kennt höchstens 21:9. Ein 5:1-Streifen würde dort neu
eingerahmt und die Szene verschieben. Dieses Skript setzt den Streifen
deshalb mittig auf eine 7:3-Fläche (oben/unten gespiegelt und weichgezeichnet
aufgefüllt), lässt Kontext die Fläche bearbeiten und schneidet den Streifen
danach wieder heraus. So bleibt die Szene einer Bildserie (Jahreszeiten,
Tag/Nacht) deckungsgleich.

Aufruf (Repo-Root):
  python scripts/gen-image-wide.py <quelle> "<Prompt: nur die Änderung + Erhalt-Satz>" <ziel.webp>
Optional: --width 1440 --height 288 --seed 21

Der Prompt sollte beschreiben, was gleich bleibt (Fenster, Streben, Haus,
Katze …) und endet mit: "The blurred areas above and below are padding, ignore them."
Rohdaten und Zwischenbilder liegen neben dem Ziel (*.pad.png, *.raw.webp);
Das Ziel muss im Repo liegen (wie bei gen-image.py), z. B. unter
assets/_raw/ (git- und deploy-ignoriert).
"""
import subprocess, sys, os
from PIL import Image, ImageFilter, ImageOps
CW, CH = 1568, 672
def pad(src, dst):
    im = Image.open(src).convert("RGB")
    h = round(im.height * CW / im.width)
    strip = im.resize((CW, h), Image.LANCZOS)
    y0 = (CH - h) // 2
    canvas = Image.new("RGB", (CW, CH))
    top_h, bot_h = y0, CH - y0 - h
    # oben/unten: gespiegelte Streifenkanten, stark weichgezeichnet
    top = ImageOps.flip(strip).crop((0, h - top_h, CW, h)).filter(ImageFilter.GaussianBlur(18))
    bot = ImageOps.flip(strip).crop((0, 0, CW, bot_h)).filter(ImageFilter.GaussianBlur(18))
    canvas.paste(top, (0, 0)); canvas.paste(bot, (0, y0 + h)); canvas.paste(strip, (0, y0))
    canvas.save(dst, "PNG")
    return y0, h
def unpad(src, dst, y0, h, out_w, out_h):
    im = Image.open(src).convert("RGB")
    sx = im.width / CW
    box = (0, round(y0 * sx), im.width, round((y0 + h) * sx))
    im.crop(box).resize((out_w, out_h), Image.LANCZOS).save(dst, "WEBP", quality=88, method=6)
def edit(src, prompt, dst, seed=21, out=(1440, 288)):
    tmp_in = dst + ".pad.png"; tmp_out = dst + ".raw.webp"
    y0, h = pad(src, tmp_in)
    r = subprocess.run([sys.executable, "scripts/gen-image.py", prompt, "--ref", tmp_in, "--out", os.path.relpath(tmp_out), "--max-size", "0", "--webp-quality", "92", "--seed", str(seed)], capture_output=True, text=True, encoding="utf-8")
    print(r.stdout.strip(), r.stderr.strip())
    unpad(tmp_out, dst, y0, h, *out)
if __name__ == "__main__":
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument("src"); ap.add_argument("prompt"); ap.add_argument("dst")
    ap.add_argument("--width", type=int, default=1440); ap.add_argument("--height", type=int, default=288)
    ap.add_argument("--seed", type=int, default=21)
    a = ap.parse_args()
    edit(a.src, a.prompt, a.dst, seed=a.seed, out=(a.width, a.height))
