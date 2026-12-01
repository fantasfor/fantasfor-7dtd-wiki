# Ícones da interface do jogo (marcadores de mapa, caveira de dificuldade etc.).
#   python tools/build_icons.py                    (usa a pasta padrão da Steam)
#   python tools/build_icons.py "D:\SteamLibrary\steamapps\common\7 Days To Die"
#
# Os ícones ficam no atlas "UIAtlas" (NGUI) dentro de 7DaysToDie_Data/data.unity3d. As posições de cada
# sprite estão no componente do atlas, sem descrição de tipo, então são lidas direto dos bytes:
# nome (int32 + texto alinhado em 4) seguido de x, y, largura, altura, 4 bordas e 4 paddings (12 int32).
# Precisa de UnityPy (pip install UnityPy) e Pillow. Gera assets/img/ui/<nome>.webp (brancos, para colorir no CSS).
import os
import re
import struct
import sys

import UnityPy

DEFAULT_GAME = r"C:\Program Files (x86)\Steam\steamapps\common\7 Days To Die"
GAME = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_GAME
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "assets", "img", "ui")

# ícones usados pelo site (nome no jogo, sem o prefixo ui_game_symbol_)
WANTED = [
    "map_trader", "map_city", "map_town", "map_house", "map_cabin", "map_campsite", "map_cave", "map_fortress",
    "map_civil", "map_bed", "map_waypoint_set", "shape_factory", "shopping_cart", "skull", "zombie", "loot_sack",
    "treasure", "tree", "quest", "safe", "radiation", "map", "store_all_up", "workbench", "weapon_smithing",
    "gunsmithing", "book", "schematic", "perk", "skills", "survival", "fork", "water", "tool", "hammer",
    "armor_leather", "rifle", "melee", "trophy", "player", "x", "unlock", "lock",
    # criaturas (MapIcon / TrackerIcon do entityclasses.xml)
    "tracking_bear", "tracking_chicken", "tracking_deer", "tracking_mountain_lion", "tracking_pig",
    "tracking_rabbit", "tracking_snake", "tracking_wolf", "animal_tracker", "run",
    "check", "search", "modded", "twitch_settings_2", "assemble",
]


def sprites_from(raw):
    out = {}
    o = 0
    while o < len(raw) - 60:
        n, = struct.unpack_from("<i", raw, o)
        if 3 <= n <= 80 and o + 4 + n + 48 <= len(raw):
            s = raw[o + 4:o + 4 + n]
            if re.fullmatch(rb"[A-Za-z0-9_\-\.]+", s):
                e = o + 4 + n
                e += (-e) % 4
                x, y, w, h = struct.unpack_from("<4i", raw, e)
                if 0 <= x < 8192 and 0 <= y < 8192 and 0 < w <= 1024 and 0 < h <= 1024:
                    out[s.decode()] = (x, y, w, h)
                    o = e + 48
                    continue
        o += 1
    return out


def progression_icons():
    """ícones usados por atributos, grupos, perks e livros (progression.xml)"""
    import xml.etree.ElementTree as ET
    p = os.path.join(GAME, "Data", "Config", "progression.xml")
    out = set()
    for e in ET.parse(p).getroot().iter():
        ic = e.get("icon") or ""
        if ic.startswith("ui_game_symbol_"):
            out.add(ic[len("ui_game_symbol_"):])
    return sorted(out)


def main():
    for n in progression_icons():
        if n not in WANTED:
            WANTED.append(n)
    env = UnityPy.load(os.path.join(GAME, "7DaysToDie_Data", "data.unity3d"))
    tex = None
    best = {}
    for obj in env.objects:
        if obj.type.name == "Texture2D" and obj.peek_name() == "UIAtlas":
            tex = obj.read().image.convert("RGBA")
        elif obj.type.name == "MonoBehaviour":
            raw = obj.get_raw_data()
            if b"ui_game_symbol_map_trader" in raw:
                sp = sprites_from(raw)
                if len(sp) > len(best):
                    best = sp
    if tex is None or not best:
        sys.exit("Não achei o UIAtlas no data.unity3d")
    os.makedirs(OUT, exist_ok=True)
    done = 0
    for name in WANTED:
        key = "ui_game_symbol_" + name
        if key not in best:
            print("faltando:", key)
            continue
        x, y, w, h = best[key]
        im = tex.crop((x, y, x + w, y + h))
        # o ícone do jogo é branco com transparência: garante branco puro (a cor vem do CSS)
        r, g, b, a = im.split()
        white = im.copy()
        white.putalpha(a)
        im.save(os.path.join(OUT, name + ".webp"), "WEBP", lossless=True)
        done += 1
    print("ícones:", done, "de", len(WANTED), "->", OUT)


if __name__ == "__main__":
    main()
