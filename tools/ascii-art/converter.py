import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont
# Uso: python3 tools/ascii-art/converter.py imagem.png [colunas] [--bordas]
# Para cada pedaço da imagem, escolhe o caractere cujo formato mais se parece com ele. Funciona melhor com
# desenhos de alto contraste (traço claro no fundo escuro) e de 60 colunas para cima; revise o resultado à mão.
SRC = sys.argv[1]
COLS = int(sys.argv[2]) if len(sys.argv) > 2 and sys.argv[2].isdigit() else 60
EDGES = "--bordas" in sys.argv
CW, CH = 10, 20   # célula de amostra (proporção de uma letra monoespaçada)
font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf", 17)
chars = " .,:;'`\"-_~=+*^<>/\\|()[]{}!il1tfjrxnvczXYUJCLQ0OZmwqpdbkhao#MW&8%B@$"
def glyph(c):
    im = Image.new("L", (CW, CH), 0)
    ImageDraw.Draw(im).text((0, -2), c, font=font, fill=255)
    return np.asarray(im, dtype=np.float32) / 255
G = np.stack([glyph(c) for c in chars])          # (n, CH, CW)
# compara em grade 5x10, com um pouco de desfoque, para seguir a forma e não o pixel exato
def pool(a):
    return a.reshape(a.shape[:-2] + (10, 2, 5, 2)).mean(axis=(-1, -3))
Gp = pool(G)
src = Image.open(SRC).convert("L")
if EDGES:
    from PIL import ImageFilter
    src = src.filter(ImageFilter.FIND_EDGES).point(lambda p: 255 if p > 40 else 0).filter(ImageFilter.MaxFilter(3))
rows = int(COLS * src.height / src.width * CW / CH)
img = np.asarray(src.resize((COLS * CW, rows * CH), Image.LANCZOS), dtype=np.float32) / 255
out = []
for r in range(rows):
    line = ""
    for c in range(COLS):
        cell = img[r * CH:(r + 1) * CH, c * CW:(c + 1) * CW]
        cp = pool(cell)
        err = ((Gp - cp) ** 2).sum(axis=(1, 2))
        line += chars[int(err.argmin())]
    out.append(line.rstrip())
while out and not out[0].strip(): out.pop(0)
text = "\n".join(out)
prev = Image.new("RGB", (COLS * 10 + 20, len(out) * 20 + 20), "#faf3e6")
ImageDraw.Draw(prev).multiline_text((10, 10), text, font=ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf", 16), fill="#7a5a14", spacing=1)
prev.save("previa-ascii.png")  # prévia renderizada, para conferir sem abrir o app
print(text)
