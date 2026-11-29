# Converte uma imagem de um único assunto (fundo branco, traço forte) em ASCII de duas camadas:
# contornos (/ \\ | _ -) na cor forte e sombra (.:-=+*#%@) na suave. Uso: python3 duas-camadas.py nome 72
# (lê nome.png e salva prévias nome-dual-72.png e nome-dual-72-dark.png).
import sys, json
import numpy as np
from PIL import Image, ImageFilter, ImageOps, ImageDraw, ImageFont
TONE = " .:-=+*#%@"           # sombra (cor suave): claro → escuro
def convert(path, cols, edge_thr=0.22):
    im = Image.open(path).convert("L")
    rows = round(cols * im.height / im.width * 0.5)
    blur = im.filter(ImageFilter.GaussianBlur(im.width / cols * 0.5))
    a = np.asarray(ImageOps.autocontrast(blur, cutoff=1).resize((cols, rows), Image.LANCZOS), dtype=float) / 255
    # bordas numa grade 2x mais fina, depois resumidas por célula
    g = np.asarray(blur.resize((cols * 2, rows * 2), Image.LANCZOS), dtype=float) / 255
    gy, gx = np.gradient(g)
    mag = np.hypot(gx, gy)
    mag = mag.reshape(rows, 2, cols, 2).max(axis=(1, 3))
    gxc = gx.reshape(rows, 2, cols, 2).mean(axis=(1, 3)); gyc = gy.reshape(rows, 2, cols, 2).mean(axis=(1, 3))
    mag = mag / (mag.max() or 1)
    ink = (1 - a) > 0.12
    edge_thr = max(edge_thr, float(np.percentile(mag[ink], 70)) if ink.any() else edge_thr)
    chars, layer = [], []
    for y in range(rows):
        line, lay = "", ""
        for x in range(cols):
            dark = 1 - a[y, x]
            if mag[y, x] > edge_thr and dark > 0.12:
                # direção da borda = perpendicular ao gradiente (y cresce para baixo)
                ang = (np.degrees(np.arctan2(-gyc[y, x], gxc[y, x])) + 90) % 180
                ch = "_" if ang < 22.5 or ang >= 157.5 else "/" if ang < 67.5 else "|" if ang < 112.5 else "\\"
                if ch == "_" and gyc[y, x] > 0: ch = "-"
                line += ch; lay += "1"
            else:
                line += TONE[min(len(TONE) - 1, int(dark * len(TONE)))]; lay += "0"
        chars.append(line.rstrip()); layer.append(lay[:len(line.rstrip())])
    while chars and not chars[0].strip(): chars.pop(0); layer.pop(0)
    while chars and not chars[-1].strip(): chars.pop(); layer.pop()
    pad = min((len(l) - len(l.lstrip()) for l in chars if l.strip()), default=0)
    return "\n".join(l[pad:] for l in chars), "\n".join(l[pad:] for l in layer)
def preview(text, layer, path, size=8, bg="#faf3e6", c0="#b89a5a", c1="#3a2805"):
    f = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf", size)
    cw = f.getlength("M"); lh = round(size * 1.15)
    ls = text.split("\n"); ly = layer.split("\n"); w = max(map(len, ls))
    im = Image.new("RGB", (int(w * cw) + 20, len(ls) * lh + 20), bg); d = ImageDraw.Draw(im)
    for r, (l, m) in enumerate(zip(ls, ly)):
        for c, ch in enumerate(l):
            if ch != " ": d.text((10 + c * cw, 10 + r * lh), ch, font=f, fill=c1 if m[c] == "1" else c0)
    im.save(path)
if __name__ == "__main__":
    n, cols = sys.argv[1], int(sys.argv[2])
    t, l = convert(n + ".png", cols)
    preview(t, l, f"{n}-dual-{cols}.png")
    preview(t, l, f"{n}-dual-{cols}-dark.png", bg="#1d1c22", c0="#7d6a44", c1="#f0dca8")
