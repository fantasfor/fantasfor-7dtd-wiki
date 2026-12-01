"""Ícones da página inicial todos no mesmo branco (#cecece), como no Soulmask Fantasfor Wiki.

Usa os símbolos brancos do próprio jogo (UIAtlas, extraídos por tools/build_icons.py em assets/img/ui)
e grava assets/img/home-icons/<página>.webp em 128 px, com o desenho centralizado em 94 px.
Rodar de novo depois de trocar algum ícone:  python tools/build_home_icons.py
"""
import os

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UI = os.path.join(ROOT, "assets", "img", "ui")
OUT = os.path.join(ROOT, "assets", "img", "home-icons")
WHITE = 206
SIZE = 128
CONTENT = 94

# página -> símbolo do jogo
PAGES = {
    "itens": "tool", "bancada": "workbench", "mapa": "map", "builder-maker": "character",
    "bancada-armas": "gunsmithing", "armas": "pistol", "armaduras": "armor_iron", "alimentos": "fork",
    "zumbis": "zombie", "animais": "tracking_wolf", "habilidades": "skills", "revistas": "perk",
    "livros": "book", "apoie": "loot_sack", "mods": "modded", "reportar": "talk",
}


def convert(src, dst):
    im = Image.open(src).convert("RGBA")
    lum_of = lambda r, g, b: 0.3 * r + 0.59 * g + 0.11 * b  # noqa: E731
    px = list(im.get_flattened_data()) if hasattr(im, "get_flattened_data") else list(im.getdata())
    lum = sorted(lum_of(r, g, b) for r, g, b, a in px if a > 200)
    top = max(lum[int(len(lum) * 0.95)] if lum else 255, 1)
    flat = not lum or (lum[-1] - lum[0]) < 12
    out = [(WHITE, WHITE, WHITE, int(a * (1.0 if flat else max(0.0, min(1.0, lum_of(r, g, b) / top))))) for r, g, b, a in px]
    res = Image.new("RGBA", im.size)
    res.putdata(out)
    box = res.getchannel("A").point(lambda a: 255 if a > 20 else 0).getbbox()
    if box:
        res = res.crop(box)
    scale = CONTENT / max(res.size)
    res = res.resize((max(1, round(res.width * scale)), max(1, round(res.height * scale))), Image.LANCZOS)
    canvas = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    canvas.paste(res, ((SIZE - res.width) // 2, (SIZE - res.height) // 2))
    canvas.save(dst, "WEBP", quality=90, method=6)


def main():
    os.makedirs(OUT, exist_ok=True)
    for page, sym in PAGES.items():
        convert(os.path.join(UI, sym + ".webp"), os.path.join(OUT, page + ".webp"))
        print("ok", page, sym)


if __name__ == "__main__":
    main()
