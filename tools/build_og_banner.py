"""Gera o banner das redes sociais (og:image / twitter:image), 1200x630:
assets/img/og-banner.jpg. Mesmo formato do banner da Soulmask Fantasfor Wiki, com imagens desta wiki:
fundo = mapa de Navezgane (blocos do mapa interativo), escurecido à esquerda para o texto;
personagem de armadura (assets/img/outfits) à direita; logo quadrado do Fantasfor + "7 Days to Die Wiki".

    python tools/build_og_banner.py [roupa]      (padrão: groupCommando)

Depois rode tools/build_seo.py: com o banner presente, as páginas passam a usar o card grande
(og:image + twitter summary_large_image).
"""
from __future__ import annotations

raise SystemExit("BANNER NOVO: o og-banner.jpg agora usa o logo novo (dez/2026). Este script faria o banner antigo; nao rode.")

import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
LOGO = ROOT.parent / 'fantasfor.github.io' / 'logo-quadrado.png'   # só leitura (fora deste projeto)
TILES = ROOT / 'assets' / 'img' / 'map' / 'tiles' / '3'            # 6x6 blocos de 256 px
OUTFITS = ROOT / 'assets' / 'img' / 'outfits'
OUT = ROOT / 'assets' / 'img' / 'og-banner.jpg'
W, H = 1200, 630
RED = (229, 72, 77)
CREAM = (232, 224, 208)
FONTS = Path('C:/Windows/Fonts')


def font(names: list[str], size: int) -> ImageFont.FreeTypeFont:
    for n in names:
        p = FONTS / n
        if p.exists():
            return ImageFont.truetype(str(p), size)
    return ImageFont.load_default()


def cover(img: Image.Image, w: int, h: int, focus_x: float = 0.5) -> Image.Image:
    """Redimensiona cobrindo w x h e corta (focus_x escolhe a parte que fica visível)."""
    s = max(w / img.width, h / img.height)
    img = img.resize((round(img.width * s), round(img.height * s)), Image.LANCZOS)
    x = round((img.width - w) * focus_x)
    y = (img.height - h) // 2
    return img.crop((x, y, x + w, y + h))


def map_mosaic() -> Image.Image:
    """Junta os blocos do nível 3 do mapa (pastas = coluna x, arquivos = linha y)."""
    tiles = [(int(d.name), int(f.stem), f) for d in TILES.iterdir() if d.is_dir() for f in d.glob('*.webp')]
    xs = [t[0] for t in tiles]
    ys = [t[1] for t in tiles]
    x0, y0 = min(xs), min(ys)
    img = Image.new('RGB', ((max(xs) - x0 + 1) * 256, (max(ys) - y0 + 1) * 256), (10, 10, 10))
    for x, y, f in tiles:
        img.paste(Image.open(f).convert('RGB'), ((x - x0) * 256, (y - y0) * 256))
    return img


def build(outfit: str = 'groupCommando', out: Path = OUT) -> Path:
    img = cover(map_mosaic(), W, H, 0.5)

    # escurece: degradê da esquerda (texto) para a direita + vinheta embaixo
    shade = Image.new('L', (W, H))
    px = shade.load()
    for x in range(W):
        a = int(240 - 130 * min(1.0, x / (W * 0.9)))
        for y in range(H):
            b = a + int(60 * max(0.0, (y - H * 0.6) / (H * 0.4)))
            px[x, y] = min(245, b)
    img = Image.composite(Image.new('RGB', (W, H), (8, 8, 9)), img, shade)

    # personagem à direita, com sombra
    fig = Image.open(OUTFITS / f'{outfit}.webp').convert('RGBA')
    fh = 560
    fig = fig.resize((round(fig.width * fh / fig.height), fh), Image.LANCZOS)
    fx, fy = W - fig.width - 22, H - fh - 18
    shadow = Image.new('RGBA', fig.size, (0, 0, 0, 0))
    shadow.putalpha(fig.getchannel('A').point(lambda v: int(v * 0.8)))
    shadow = shadow.filter(ImageFilter.GaussianBlur(16))
    img.paste(shadow, (fx + 10, fy + 8), shadow)
    img.paste(fig, (fx, fy), fig)

    d = ImageDraw.Draw(img)
    d.rectangle((14, 14, W - 15, H - 15), outline=(140, 50, 54), width=2)   # moldura vermelha fina

    # logo
    size = 200
    lx, ly = 64, (H - size) // 2 - 40
    if LOGO.exists():
        logo = Image.open(LOGO).convert('RGBA').resize((size, size), Image.LANCZOS)
        glow = Image.new('RGBA', (size + 40, size + 40), (0, 0, 0, 0))
        ImageDraw.Draw(glow).rectangle((20, 20, size + 20, size + 20), fill=(0, 0, 0, 200))
        glow = glow.filter(ImageFilter.GaussianBlur(14))
        img.paste(glow, (lx - 20, ly - 10), glow)
        img.paste(logo, (lx, ly), logo)
        d.rectangle((lx - 1, ly - 1, lx + size, ly + size), outline=RED, width=2)

    # textos
    tx = lx + size + 44
    title = font(['georgiab.ttf', 'timesbd.ttf'], 66)
    sub = font(['segoeuib.ttf', 'arialbd.ttf'], 32)
    small = font(['segoeui.ttf', 'arial.ttf'], 26)

    def text(xy, s, f, fill):
        x, y = xy
        d.text((x + 3, y + 3), s, font=f, fill=(0, 0, 0))
        d.text((x, y), s, font=f, fill=fill)

    ty = ly + 4
    text((tx, ty), '7 Days to Die', title, RED)
    text((tx, ty + 76), 'Wiki', title, CREAM)
    d.line((tx, ty + 172, tx + 430, ty + 172), fill=RED, width=3)
    text((tx, ty + 188), 'Map • Builds • Crafting', sub, CREAM)
    text((64, H - 74), 'English & Português  ·  data straight from the game',
         small, (200, 192, 178))

    out.parent.mkdir(parents=True, exist_ok=True)
    img.save(out, 'JPEG', quality=86, optimize=True, progressive=True)
    return out


if __name__ == '__main__':
    name = sys.argv[1] if len(sys.argv) > 1 else 'groupCommando'
    target = Path(sys.argv[2]) if len(sys.argv) > 2 else OUT
    p = build(name, out=target)
    print(p, f'{p.stat().st_size / 1024:.0f} KB')
