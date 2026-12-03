# Dados do Guia de construção (#construcao), lidos dos XML do jogo.
#   python tools/build_building.py
#   python tools/build_building.py "D:\SteamLibrary\steamapps\common\7 Days To Die"
#
# Lê blocks.xml (blocos de formas: moldura, madeira, pedregulho, concreto, aço e variantes), materials.xml
# (HP, massa, sustentação, resistência a explosões), recipes.xml (receitas dos blocos e dos materiais),
# items.xml (ferramentas de construção) e shapes.xml (formas com HP reduzido). Textos do Localization.csv.
# Gera assets/data/building.json e os ícones dos blocos em assets/img/game/.
import csv
import json
import os
import re
import sys
import xml.etree.ElementTree as ET

try:
    from PIL import Image
except ImportError:  # sem Pillow: só não gera os ícones
    Image = None

DEFAULT_GAME = r"C:\Program Files (x86)\Steam\steamapps\common\7 Days To Die"
GAME = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_GAME
CONFIG = os.path.join(GAME, "Data", "Config")
ICONS = os.path.join(GAME, "Data", "ItemIcons")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "assets", "data", "building.json")
OUT_IMG = os.path.join(ROOT, "assets", "img", "game")

# blocos de formas (blocks.xml, shapes="All"/"Bulletproof") e o ícone "Master" do material em Data/ItemIcons
BLOCK_ICON = {
    "frameShapes": "woodWeakNoUpgradeMaster", "woodShapes": "woodMaster", "cobblestoneShapes": "cobblestoneMaster",
    "concreteShapes": "concreteMaster", "steelShapes": "steelMaster", "brickShapes": "brickMaster",
    "corrugatedMetalShapes": "corrugatedMetalMaster", "bulletproofShapes": "glassBulletproofMaster",
    "awningShapes": "awningMaster",
}
NAME_KEYS = {"frameShapes": "woodFrameBlock",           # o resto usa "<bloco>:VariantHelper" ou "material<Material>"
             "bulletproofShapes": "glassBulletproofBlockVariantHelper"}
RECIPE_KEYS = {"bulletproofShapes": "glassBulletproofBlockVariantHelper"}   # o resto usa "<bloco>:VariantHelper"
TOOLS = ["meleeToolRepairT0StoneAxe", "meleeToolRepairT1ClawHammer", "meleeToolRepairT3Nailgun"]
RESOURCES = ["resourceCobblestones", "resourceConcreteMix", "resourceCement", "resourceForgedIron", "resourceForgedSteel"]

LOC = {}
with open(os.path.join(CONFIG, "Localization.csv"), encoding="utf-8") as f:
    for row in csv.DictReader(f):
        LOC[row["Key"]] = row
COLOR_TAG = re.compile(r"\[(?:[0-9a-fA-F]{6}|-)\]")


def clean(s):
    return COLOR_TAG.sub("", (s or "").replace("\\n", "\n")).strip()


def tr(*keys):
    for k in keys:
        r = LOC.get(k)
        if r and r.get("english"):
            en = clean(r["english"])
            return {"pt": clean(r.get("brazilian") or "") or en, "en": en}
    return None


def put(obj, field, *keys):
    t = tr(*keys)
    if t:
        obj[field + "_pt"], obj[field + "_en"] = t["pt"], t["en"]


def num(v):
    try:
        f = float(v)
        return int(f) if f.is_integer() else round(f, 4)
    except (TypeError, ValueError):
        return None


def xml(name):
    return ET.parse(os.path.join(CONFIG, name)).getroot()


def props(e):
    return {p.get("name"): p.get("value") for p in e.findall("property") if p.get("name") and p.get("value") is not None}


def cls(e, name):
    c = e.find(f"property[@class='{name}']")
    return props(c) if c is not None else {}


def icon(name):
    if not name:
        return None
    src = os.path.join(ICONS, name + ".png")
    if not os.path.exists(src):
        return None
    out = name.lower() + ".webp"
    dst = os.path.join(OUT_IMG, out)
    if Image and not os.path.exists(dst):
        Image.open(src).convert("RGBA").save(dst, "WEBP", quality=85)
    return "assets/img/game/" + out


# ------------------------------------------------------------------ materiais
MATS = {}
for m in xml("materials.xml").findall("material"):
    p = props(m)
    MATS[m.get("id")] = p

# ------------------------------------------------------------------ receitas
RECIPES = {}
for r in xml("recipes.xml").findall("recipe"):
    RECIPES.setdefault(r.get("name"), []).append(r)


def recipe_of(name):
    """A receita com itens do inventário (a da forja com 'unit_*' é a mesma coisa em unidades derretidas)."""
    for r in RECIPES.get(name, []):
        ing = [{"id": i.get("name"), "n": num(i.get("count"))} for i in r.findall("ingredient")]
        if not ing or any(i["id"].startswith("unit_") for i in ing):
            continue
        out = {"count": num(r.get("count")) or 1, "ing": ing}
        if r.get("craft_area"):
            out["bench"] = r.get("craft_area")
        if r.get("craft_tool"):
            out["tool"] = r.get("craft_tool")
        if r.get("craft_time"):
            out["time"] = num(r.get("craft_time"))
        return out
    return None


# ------------------------------------------------------------------ blocos de formas
blocks_root = xml("blocks.xml")
blocks = {}
for b in blocks_root.findall("block"):
    if b.get("shapes") and b.get("name") in BLOCK_ICON:
        blocks[b.get("name")] = b

materials = []
for name, b in blocks.items():
    p = props(b)
    mid = p.get("Material")
    mp = MATS.get(mid, {})
    hp, mass, glue = num(mp.get("MaxDamage")), num(mp.get("Mass")), num(mp.get("stability_glue"))
    o = {"id": name, "material": mid, "hp": hp, "mass": mass, "glue": glue,
         "explosion": num(mp.get("explosionresistance")) or 0,
         "hidden": p.get("CreativeMode") == "None"}           # não aparece no menu de construção do jogo
    if mass and glue is not None:
        o["span"] = glue // mass        # sustentação ÷ massa: blocos que um lado consegue segurar
    put(o, "name", NAME_KEYS.get(name, ""), name + ":VariantHelper", "material" + (mid or ""))
    put(o, "desc", p.get("DescriptionKey", ""))
    o["icon"] = icon(BLOCK_ICON.get(name))
    rep = cls(b, "RepairItems")
    if rep:
        o["repair"] = [{"id": k, "n": num(v)} for k, v in rep.items()]
    up = cls(b, "UpgradeBlock")
    if up.get("ToBlock"):
        o["upgrade"] = {"to": up["ToBlock"], "id": up.get("Item"), "n": num(up.get("ItemCount")),
                        "hits": num(up.get("UpgradeHitCount"))}
    if p.get("CanPickup") == "true":
        o["pickup"] = True
    rc = recipe_of(RECIPE_KEYS.get(name, name + ":VariantHelper"))
    if rc:
        o["recipe"] = rc
    materials.append(o)

# caminho principal: da moldura seguindo os upgrades
path, cur = [], "frameShapes"
while cur in blocks and cur not in path:
    path.append(cur)
    cur = next((m.get("upgrade", {}).get("to") for m in materials if m["id"] == cur), None)
order = {n: i for i, n in enumerate(path)}
materials.sort(key=lambda m: (order.get(m["id"], 99), -(m["hp"] or 0)))
for m in materials:
    m["main"] = m["id"] in order

# ------------------------------------------------------------------ ferramentas de construção
items_root = xml("items.xml")
tools = []
for it in items_root.findall("item"):
    if it.get("name") not in TOOLS:
        continue
    a1 = cls(it, "Action1")
    o = {"id": it.get("name"), "repair": num(a1.get("Repair_amount")), "offset": num(a1.get("Upgrade_hit_offset")) or 0,
         "delay": num(a1.get("Delay"))}
    put(o, "name", it.get("name"))
    tools.append(o)
tools.sort(key=lambda o: TOOLS.index(o["id"]))

# ------------------------------------------------------------------ materiais de upgrade (receitas)
resources = []
for rid in RESOURCES:
    rc = recipe_of(rid)
    if rc:
        resources.append({"id": rid, **rc})

# ------------------------------------------------------------------ armadilhas (planejador de base contra horda)
TRAPS = ["barbedFence", "trapSpikesWoodDmg0", "trapSpikesIronDmg0", "electricfencepost", "bladeTrap", "dartTrap",
         "shotgunTurret", "autoTurret", "m60Turret"]
ALL_BLOCKS = {b.get("name"): b for b in blocks_root.findall("block")}


def block_props(name, depth=0):
    b = ALL_BLOCKS.get(name)
    if b is None or depth > 8:
        return {}
    p = {}
    ext = b.find("property[@name='Extends']")
    if ext is not None:
        p.update(block_props(ext.get("value"), depth + 1))
    p.update(props(b))
    return p


traps = []
for name in TRAPS:
    p = block_props(name)
    if not p:
        continue
    mp = MATS.get(p.get("Material"), {})
    o = {"id": name, "class": p.get("Class"), "hp": num(p.get("MaxDamage")) or num(mp.get("MaxDamage"))}
    for k, key in (("power", "RequiredPower"), ("dmg", "Damage"), ("edmg", "EntityDamage"), ("burst", "BurstRoundCount"),
                   ("rate", "BurstFireRate")):
        if num(p.get(key)) is not None:
            o[k] = num(p.get(key))
    if p.get("AmmoItem"):
        o["ammo"] = p["AmmoItem"].split("+")[0]
    if p.get("Buff"):
        o["buff"] = p["Buff"]
    put(o, "name", name)
    rc = recipe_of(name)
    if rc:
        o["recipe"] = rc
    traps.append(o)

# ------------------------------------------------------------------ formas com HP reduzido (shapes.xml)
mult = {}
for s in xml("shapes.xml").findall("shape"):
    v = num(props(s).get("MaterialHitpointMultiplier"))
    if v is not None:
        mult.setdefault(v, 0)
        mult[v] += 1
shapes_total = len(xml("shapes.xml").findall("shape"))

data = {
    "materials": materials,
    "path": path,
    "tools": tools,
    "resources": resources,
    "traps": traps,
    "shapes": {"total": shapes_total, "reduced": sum(mult.values()), "multipliers": sorted(mult)},
    "labels": {k: tr(k) for k in ("statStabilityGlue", "statStabilitySupport", "xuiDebugMenuStability") if tr(k)},
}
with open(OUT, "w", encoding="utf-8") as f:
    json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
print(f"OK: {len(materials)} materiais ({' > '.join(path)}), {len(tools)} ferramentas, {len(resources)} receitas -> {OUT}")
