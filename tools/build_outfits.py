# Imagem do personagem do jogo vestindo cada conjunto de armadura (para o centro do Builder Maker).
#   python tools/build_outfits.py
#
# A roupa de cada peça vem da propriedade SDCS > Prefab do item (items.xml), por exemplo
# "@:Entities/Player/{sex}/Gear/LumberJack/gear{sex}LumberJackPrefab.prefab" -> pacote
# player_assets_entities/player/male/gear/lumberjack.bundle, objeto gearMaleLumberJackPrefab.
# O corpo (common), a cabeça e o cabelo são os do personagem masculino padrão.
# Gera assets/img/outfits/<id do conjunto>.webp e assets/img/outfits/none.webp (sem armadura).
import json
import os
import re
import sys
import xml.etree.ElementTree as ET

import UnityPy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import render3d  # noqa: E402

GAME = r"C:\Program Files (x86)\Steam\steamapps\common\7 Days To Die"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "assets", "img", "outfits")
MALE = os.path.join(GAME, "Data", "Addressables", "Standalone", "player_assets_entities", "player", "male")
BASE_FILES = [os.path.join(MALE, "common.bundle"), os.path.join(MALE, "heads", "white", "01.bundle")]
BASE_ROOTS = ["playerMale", "playerMaleWhite01"]


def sdcs_prefab(items, name, depth=0):
    e = items.get(name)
    if e is None or depth > 8:
        return None
    sd = e.find("property[@class='SDCS']")
    if sd is not None:
        for p in sd.findall("property"):
            if p.get("name") == "Prefab":
                return p.get("value")
    ext = next((p.get("value") for p in e.findall("property") if p.get("name") == "Extends"), None)
    return sdcs_prefab(items, ext, depth + 1) if ext else None


def gear_for_set(items, pieces):
    """lista de (pasta do pacote, objeto raiz) das peças do conjunto"""
    out = []
    for pid in pieces:
        v = sdcs_prefab(items, pid)
        if not v:
            continue
        v = v.replace("{sex}", "Male").replace("{hair}", "")   # {hair}: variante com cabelo; usa a padrão
        m = re.search(r"/Gear/([^/]+)/([^/]+)\.prefab", v, re.I)
        if m:
            out.append((m.group(1).lower(), m.group(2)))
    return sorted(set(out))


def render_outfit(gears, dst):
    files = list(BASE_FILES)
    for folder, _ in gears:
        f = os.path.join(MALE, "gear", folder + ".bundle")
        if os.path.exists(f) and f not in files:
            files.append(f)
    env = UnityPy.load(*files)
    roots = render3d.roots(env)
    parts = []
    for r in BASE_ROOTS + [g for _, g in gears]:
        if r in roots:
            parts += render3d.parts_under(roots[r])
    if not parts:
        return False
    im = render3d.render(parts, size=640, yaw=14, pitch=2, fit_all=True)
    bbox = im.getbbox()
    if bbox:
        im = im.crop(bbox)
    im.thumbnail((420, 560))
    im.save(dst, "WEBP", quality=88)
    return True


def main():
    os.makedirs(OUT, exist_ok=True)
    items = {i.get("name"): i for i in ET.parse(os.path.join(GAME, "Data", "Config", "items.xml")).getroot().findall("item")}
    sets = json.load(open(os.path.join(ROOT, "assets", "data", "armor-sets.json"), encoding="utf-8"))
    only = set(sys.argv[1:])
    if not only or "none" in only:
        print("none", render_outfit([], os.path.join(OUT, "none.webp")))
    for s in sets:
        if only and s["id"] not in only:
            continue
        gears = gear_for_set(items, [p["id"] for p in s["pieces"]])
        if not gears:
            # sem SDCS no item (ex.: gorro de Papai Noel): pacote com o nome do conjunto
            base = s["id"][5:] if s["id"].startswith("group") else s["id"]
            if os.path.exists(os.path.join(MALE, "gear", base.lower() + ".bundle")):
                gears = [(base.lower(), "gearMale%sPrefab" % base)]
        ok = render_outfit(gears, os.path.join(OUT, s["id"] + ".webp")) if gears else False
        print(s["id"], gears, ok)


if __name__ == "__main__":
    main()
