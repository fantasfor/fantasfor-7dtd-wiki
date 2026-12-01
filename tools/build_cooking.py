# Receitas de comidas e bebidas para a página Cozinha (assets/data/cooking.json).
#
# Uso: python tools/build_cooking.py ["C:\...\7 Days To Die"]
# Lê Data/Config/recipes.xml, items.xml e progression.xml do jogo. Nomes, ícones e efeitos
# (fome, sede, vida, buffs) vêm de assets/data/items.json e foods.json (tools/build_data.py).
#
# Tempo de preparo: quando a receita não traz craft_time, o jogo (Recipe.Init) soma
# CraftingIngredientTime x quantidade de cada ingrediente (padrão 1 s por unidade).
import csv
import json
import os
import sys
import xml.etree.ElementTree as ET

DEFAULT_GAME = r"C:\Program Files (x86)\Steam\steamapps\common\7 Days To Die"
GAME = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_GAME
CONFIG = os.path.join(GAME, "Data", "Config")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "assets", "data")


def xml(name):
    return ET.parse(os.path.join(CONFIG, name)).getroot()


def num(v):
    try:
        f = float(v)
        return int(f) if f.is_integer() else round(f, 3)
    except (TypeError, ValueError):
        return None


def load(name):
    with open(os.path.join(DATA, name + ".json"), encoding="utf-8") as f:
        return json.load(f)


ITEMS = {i["id"]: i for i in load("items")}
FOODS = {f["id"]: f for f in load("foods")}
# livro que ensina a receita (perk do livro -> item do livro, para mostrar com ícone)
BOOK_ITEM = {b["id"]: b["item"] for s in load("books") for b in s["books"] if b.get("item")}

# ingrediente que não está em items.json (ex.: ficha do cassino): nome do Localization.csv e ícone do jogo
LOC = {}
with open(os.path.join(CONFIG, "Localization.csv"), encoding="utf-8") as f:
    for row in csv.DictReader(f):
        LOC[row["Key"]] = row
EXTRA = {}


def extra_item(name):
    row = LOC.get(name)
    if not row or not row.get("english"):
        return False
    e = {"id": name, "name_en": row["english"].strip(), "name_pt": (row.get("brazilian") or row["english"]).strip()}
    src = os.path.join(GAME, "Data", "ItemIcons", name + ".png")
    dst = os.path.join(ROOT, "assets", "img", "game", name.lower() + ".webp")
    if os.path.exists(src):
        if not os.path.exists(dst):
            from PIL import Image
            Image.open(src).convert("RGBA").save(dst, "WEBP", quality=85)
        e["icon"] = "assets/img/game/" + name.lower() + ".webp"
    EXTRA[name] = e
    return True

# ------------------------------------------------------------------ tempo de cada ingrediente (com Extends)
ITEM_EL = {e.get("name"): e for e in xml("items.xml").iter("item")}


def item_prop(name, prop, seen=None):
    seen = seen or set()
    e = ITEM_EL.get(name)
    if e is None or name in seen:
        return None
    seen.add(name)
    ext = None
    for p in e.findall("property"):
        if p.get("name") == prop:
            return p.get("value")
        if p.get("name") == "Extends":
            ext = p.get("value")
    return item_prop(ext, prop, seen) if ext else None


def ing_time(name):
    v = num(item_prop(name, "CraftingIngredientTime"))
    return 1 if v is None else v


# ------------------------------------------------------------------ revista Comida Caseira Semanal (nível de cada receita)
mag_level = {}
prog = xml("progression.xml")
for cs in prog.iter("crafting_skill"):
    if cs.get("name") != "craftingFood":
        continue
    for d in cs.findall("display_entry"):
        lvls = [num(x) for x in (d.get("unlock_level") or "").split(",") if x.strip()]
        for u in d.findall("unlock_entry"):
            tier = num(u.get("unlock_tier")) or 1
            lv = lvls[tier - 1] if 0 < tier <= len(lvls) else None
            for it in (u.get("item") or "").split(","):
                if it and lv is not None:
                    mag_level.setdefault(it, lv)

# ------------------------------------------------------------------ receitas
out = []
for r in xml("recipes.xml").findall("recipe"):
    name = r.get("name")
    it = ITEMS.get(name)
    if not it or it.get("cat") not in ("food", "drink") or name not in FOODS:
        continue  # só o que se come ou bebe (sem pote vazio, pacote de carne...)
    tags = [t for t in (r.get("tags") or "").split(",") if t]
    ing = []
    for g in r.findall("ingredient"):
        n = num(g.get("count")) or 0
        if n > 0:
            ing.append({"id": g.get("name"), "n": n})
    if not ing or any(i["id"] == name for i in ing):
        continue
    if any(i["id"] not in ITEMS and i["id"] not in EXTRA and not extra_item(i["id"]) for i in ing):
        print("  ignorada (ingrediente fora da lista de itens):", name, [i["id"] for i in ing if i["id"] not in ITEMS])
        continue
    rec = {"item": name, "count": num(r.get("count")) or 1, "area": r.get("craft_area") or "backpack", "ing": ing}
    if r.get("craft_tool"):
        rec["tool"] = r.get("craft_tool")
    ct = num(r.get("craft_time"))
    if ct is not None and ct >= 0:
        rec["time"] = ct
    else:
        rec["time"] = round(sum(ing_time(i["id"]) * i["n"] for i in ing), 2)
        rec["timeAuto"] = True
    if "learnable" in tags:
        rec["learnable"] = True
        if name in mag_level:
            rec["mag"] = mag_level[name]
        other = [u for u in it.get("unlockedBy", []) if u != "craftingFood"]
        if other:
            rec["unlockedBy"] = [BOOK_ITEM.get(u, u) for u in other]
    out.append(rec)

# mesma receita repetida (variações iguais) sai uma vez só
seen = set()
recipes = []
for rec in out:
    key = json.dumps(rec, sort_keys=True)
    if key not in seen:
        seen.add(key)
        recipes.append(rec)

path = os.path.join(DATA, "cooking.json")
with open(path, "w", encoding="utf-8") as f:
    json.dump({"recipes": recipes, "extraItems": list(EXTRA.values())}, f, ensure_ascii=False, separators=(",", ":"))
print("cooking.json: %d receitas, %d com efeito em foods.json (%d KB)" % (
    len(recipes), sum(1 for r in recipes if r["item"] in FOODS), os.path.getsize(path) // 1024))
