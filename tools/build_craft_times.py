# Tempo de fabricação para a Bancada de trabalho (assets/data/craft-times.json).
#
# Uso: python tools/build_craft_times.py ["C:\...\7 Days To Die"]
# Quando a receita não traz craft_time (campo "time" em recipes.json), o jogo (Recipe.Init) soma
# CraftingIngredientTime x quantidade de cada ingrediente (padrão 1 s por unidade) - a mesma regra da Cozinha.
# Aqui gravamos só o CraftingIngredientTime de cada ingrediente usado em recipes.json que não é 1.
# Rode depois de tools/build_data.py.
import json
import os
import sys
import xml.etree.ElementTree as ET

DEFAULT_GAME = r"C:\Program Files (x86)\Steam\steamapps\common\7 Days To Die"
GAME = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_GAME
CONFIG = os.path.join(GAME, "Data", "Config")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "assets", "data")

ELS = {}
for fname, tag in (("items.xml", "item"), ("blocks.xml", "block")):
    for e in ET.parse(os.path.join(CONFIG, fname)).getroot().iter(tag):
        ELS.setdefault(e.get("name"), e)


def prop(name, key, seen=None):
    seen = seen or set()
    e = ELS.get(name)
    if e is None or name in seen:
        return None
    seen.add(name)
    ext = None
    for p in e.findall("property"):
        if p.get("name") == key:
            return p.get("value")
        if p.get("name") == "Extends":
            ext = p.get("value")
    return prop(ext, key, seen) if ext else None


def main():
    with open(os.path.join(DATA, "recipes.json"), encoding="utf-8") as f:
        recipes = json.load(f)
    ids = sorted({i for r in recipes for g in r["ing"] for i in g["ids"]})
    out = {}
    for i in ids:
        try:
            v = float(prop(i, "CraftingIngredientTime"))
        except (TypeError, ValueError):
            continue
        if v != 1:
            out[i] = int(v) if v.is_integer() else round(v, 3)
    with open(os.path.join(DATA, "craft-times.json"), "w", encoding="utf-8") as f:
        json.dump({"default": 1, "ing": out}, f, ensure_ascii=False, separators=(",", ":"))
    print(f"OK: {len(ids)} ingredientes, {len(out)} com tempo diferente de 1 s")


if __name__ == "__main__":
    main()
