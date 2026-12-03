# Extrai os dados do 7 Days to Die (XML da pasta Data/Config) para o site.
#   python tools/build_data.py                      (usa a pasta padrão da Steam)
#   python tools/build_data.py "D:\SteamLibrary\steamapps\common\7 Days To Die"
#
# Gera assets/data/*.json (PT-BR + EN, do Localization.csv oficial) e assets/img/game/*.webp (Data/ItemIcons).
import csv
import json
import os
import re
import sys
import xml.etree.ElementTree as ET

DEFAULT_GAME = r"C:\Program Files (x86)\Steam\steamapps\common\7 Days To Die"
GAME = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_GAME
CONFIG = os.path.join(GAME, "Data", "Config")
ICONS = os.path.join(GAME, "Data", "ItemIcons")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DATA = os.path.join(ROOT, "assets", "data")
OUT_IMG = os.path.join(ROOT, "assets", "img", "game")
ICON_URL = "assets/img/game/"
TIERS = 6


def xml(name):
    return ET.parse(os.path.join(CONFIG, name)).getroot()


# ------------------------------------------------------------------ localização
LOC = {}
with open(os.path.join(CONFIG, "Localization.csv"), encoding="utf-8") as f:
    for row in csv.DictReader(f):
        LOC[row["Key"]] = row

COLOR_TAG = re.compile(r"\[(?:[0-9a-fA-F]{6}|-)\]")


def clean(s):
    s = (s or "").replace("\\n", "\n")
    s = COLOR_TAG.sub("", s)
    return s.strip()


def tr(key):
    """{'pt': ..., 'en': ...} ou None"""
    r = LOC.get(key)
    if not r or not r.get("english"):
        return None
    en = clean(r["english"])
    pt = clean(r.get("brazilian") or "") or en
    return {"pt": pt, "en": en}


def put_text(obj, field, key):
    t = tr(key)
    if t:
        obj[field + "_pt"] = t["pt"]
        obj[field + "_en"] = t["en"]
    return bool(t)


# ------------------------------------------------------------------ helpers de XML
def num(v):
    try:
        f = float(v)
        return int(f) if f.is_integer() else round(f, 4)
    except (TypeError, ValueError):
        return None


def nums(v):
    return [num(x) for x in str(v).split(",") if x.strip() != "" and num(x) is not None]


def own_props(e):
    return {p.get("name"): p for p in e.findall("property") if p.get("name")}


class Resolver:
    """Herança de 'Extends' (itens e blocos): copia propriedades do pai, menos as de param1."""
    NOT_INHERITED = {"CreativeMode", "Extends"}

    def __init__(self, elements):
        self.el = elements
        self.cache = {}

    def props(self, name):
        if name in self.cache:
            return self.cache[name]
        e = self.el.get(name)
        if e is None:
            return {}
        own = {k: p.get("value") for k, p in own_props(e).items()}
        out = {}
        ext = own_props(e).get("Extends")
        if ext is not None and ext.get("value") in self.el and ext.get("value") != name:
            skip = {x.strip() for x in (ext.get("param1") or "").split(",")}
            for k, v in self.props(ext.get("value")).items():
                if k not in skip and k not in self.NOT_INHERITED:
                    out[k] = v
        out.update(own)
        self.cache[name] = out
        return out

    def effect_groups(self, name, seen=None):
        e = self.el.get(name)
        if e is None:
            return []
        groups = e.findall("effect_group")
        if groups:
            return groups
        ext = own_props(e).get("Extends")
        if ext is not None and ext.get("value") in self.el and ext.get("value") != name:
            return self.effect_groups(ext.get("value"))
        return []


def tier_values(eff, tiers=TIERS):
    """Valor de um passive_effect em cada qualidade 1..6 (interpola 'a,b' com tier='1,6'; faixa aleatória vira a média)."""
    vals = nums(eff.get("value"))
    if not vals:
        return None
    tier = nums(eff.get("tier") or eff.get("level") or "")
    if not tier:
        v = sum(vals) / len(vals) if len(vals) == 2 else vals[0]
        return [v] * tiers
    out = []
    for q in range(1, tiers + 1):
        if len(tier) == len(vals) and len(tier) > 2:
            v = 0
            for t, x in zip(tier, vals):
                if q >= t:
                    v = x
            out.append(v)
        elif len(tier) == 2 and len(vals) == 2:
            a, b = tier
            if q < a:
                out.append(0)
            elif q >= b:
                out.append(vals[1])
            else:
                out.append(vals[0] + (vals[1] - vals[0]) * (q - a) / (b - a))
        elif len(tier) == 1:
            out.append(vals[0] if q >= tier[0] else 0)
        else:
            out.append(vals[-1] if q >= tier[-1] else (vals[0] if q >= tier[0] else 0))
    return out


def stat_parts(groups, stat, own=None):
    """(base, perc) por qualidade: base = base_set + base_add; perc = soma dos perc_add (só efeitos sem requisito)"""
    bset, badd, perc, found = None, [0] * TIERS, [0] * TIERS, False
    for g in groups:
        if g.find("requirement") is not None:
            continue
        for pe in g.findall("passive_effect"):
            if pe.get("name") != stat or pe.find("requirement") is not None:
                continue
            if own is not None and pe.get("tags") and not set(pe.get("tags").replace(" ", "").split(",")) & own:
                continue  # efeito só para outros itens/alvos (ex.: barrelExplosive)
            v = tier_values(pe)
            if v is None:
                continue
            op = (pe.get("operation") or "").lower()
            found = True
            if op == "base_set":
                bset = v
            elif op == "base_add":
                badd = [a + b for a, b in zip(badd, v)]
            elif op == "perc_add":
                perc = [a + b for a, b in zip(perc, v)]
    if not found:
        return None
    b = bset or [0] * TIERS
    return [round(x + y, 4) for x, y in zip(b, badd)], [round(z, 4) for z in perc]


FX_OPS = {"base_add": ("add", 1), "base_subtract": ("add", -1), "perc_add": ("perc", 1), "perc_subtract": ("perc", -1), "base_set": ("set", 1)}
FX_TAG_REQS = ("ItemHasTags", "HoldingItemHasTags")


def level_values(pe, n):
    """valor em cada nível 1..n de um efeito de perk/atributo. level="a,b" + value="x,y": interpola de a até b
    e vale 0 fora dessa faixa (o jogo usa outro efeito para os níveis seguintes); listas do mesmo tamanho: nível exato."""
    vals = nums(pe.get("value") or "")
    lv = nums(pe.get("level") or pe.get("tier") or "")
    if not vals:
        return None
    if not lv:
        v = vals[0] if len(vals) == 1 else sum(vals) / len(vals)
        return [v] * n
    out = []
    for r in range(1, n + 1):
        if len(lv) == 2 and len(vals) == 2:
            a, b = lv
            out.append(0 if r < a or r > b else (vals[0] if b == a else vals[0] + (vals[1] - vals[0]) * (r - a) / (b - a)))
        elif len(lv) == len(vals):
            out.append(vals[lv.index(r)] if r in lv else 0)
        elif len(lv) == 1:
            out.append(vals[0] if r == lv[0] else 0)
        else:
            out.append(0)
    return [round(x, 4) for x in out]


def extract_fx(groups, n=1):
    """efeitos numéricos (passive_effect) para o Builder somar: [{s, op, v[n], tags?, q?}]
    - v: valor em cada nível 1..n (perks/atributos) ou [valor] (buffs);
    - tags: o efeito só vale para itens com uma dessas tags (do passive_effect ou do requisito HoldingItemHasTags);
    - q: só vale com a armadura nessa qualidade (requisito ArmorGroupLowestQuality dos bônus de conjunto).
    Efeitos com outros requisitos (bioma, outro buff, variável...) ficam de fora: não dá para saber se valem."""
    out = []
    for g in groups:
        greq = g.findall("requirement")
        for pe in g.findall("passive_effect"):
            op = FX_OPS.get((pe.get("operation") or "").lower())
            if not op:
                continue
            reqs = greq + pe.findall("requirement")
            tags, q, ok = [], None, True
            for r in reqs:
                if r.get("name") in FX_TAG_REQS:
                    tags += [x.strip() for x in (r.get("tags") or "").split(",") if x.strip()]
                elif r.get("name") == "ArmorGroupLowestQuality" and r.get("operation", "Equals") == "Equals":
                    q = int(num(r.get("value")) or 0)
                else:
                    ok = False
            if not ok:
                continue
            if n > 1:
                vals = level_values(pe, n)
            else:
                vv = nums(pe.get("value") or "")
                vals = [vv[-1]] if vv else None
            if not vals:
                continue
            e = {"s": pe.get("name"), "op": op[0], "v": [round(x * op[1], 4) for x in vals]}
            etags = [x.strip() for x in (pe.get("tags") or "").split(",") if x.strip()]
            if etags:
                e["tags"] = etags          # tags do próprio efeito (ex.: perkGunslinger)
            if tags:
                e["hold"] = tags           # precisa estar segurando item com essa tag (ex.: melee)
            if q:
                e["q"] = q
            out.append(e)
    return out


def stat_calc(groups, stat, base=None, own=None):
    """(base_set + base_add) * (1 + perc_add) para cada qualidade, só efeitos sem requisito."""
    bset, badd, perc = None, [0] * TIERS, [0] * TIERS
    found = False
    for g in groups:
        if g.find("requirement") is not None:
            continue
        for pe in g.findall("passive_effect"):
            if pe.get("name") != stat or pe.find("requirement") is not None:
                continue
            if own is not None and pe.get("tags") and not set(pe.get("tags").replace(" ", "").split(",")) & own:
                continue  # efeito só para outros itens/alvos (ex.: barrelExplosive)
            v = tier_values(pe)
            if v is None:
                continue
            op = (pe.get("operation") or "").lower()
            found = True
            if op == "base_set":
                bset = v
            elif op == "base_add":
                badd = [a + b for a, b in zip(badd, v)]
            elif op == "perc_add":
                perc = [a + b for a, b in zip(perc, v)]
    if not found and base is None:
        return None
    b = bset if bset is not None else (base or [0] * TIERS)
    return [round((x + y) * (1 + z), 2) for x, y, z in zip(b, badd, perc)]


# ------------------------------------------------------------------ ícones
os.makedirs(OUT_IMG, exist_ok=True)
os.makedirs(OUT_DATA, exist_ok=True)
try:
    from PIL import Image
except ImportError:
    Image = None
    print("Aviso: Pillow não instalado (pip install pillow) — ícones não serão gerados.")

ICON_FILES = {f[:-4].lower(): f for f in os.listdir(ICONS) if f.lower().endswith(".png")} if os.path.isdir(ICONS) else {}
_icon_done = {}


def parse_tint(t):
    if not t:
        return None
    t = t.strip()
    if "," in t:
        parts = nums(t)
        return tuple(int(x) for x in parts[:3]) if len(parts) >= 3 else None
    t = t.lstrip("#")
    if len(t) >= 6:
        try:
            return tuple(int(t[i:i + 2], 16) for i in (0, 2, 4))
        except ValueError:
            return None
    return None


def icon_for(icon_name, tint=None):
    if not icon_name:
        return None
    key = icon_name.lower()
    src = ICON_FILES.get(key)
    if not src:
        return None
    tint_rgb = parse_tint(tint)
    if tint_rgb == (255, 255, 255):
        tint_rgb = None
    out = key + ("_%02x%02x%02x" % tint_rgb if tint_rgb else "") + ".webp"
    if out in _icon_done:
        return _icon_done[out]
    url = ICON_URL + out
    dst = os.path.join(OUT_IMG, out)
    if Image and not os.path.exists(dst):
        im = Image.open(os.path.join(ICONS, src)).convert("RGBA")
        if tint_rgb:
            r, g, b, a = im.split()
            r = r.point(lambda x, k=tint_rgb[0]: x * k // 255)
            g = g.point(lambda x, k=tint_rgb[1]: x * k // 255)
            b = b.point(lambda x, k=tint_rgb[2]: x * k // 255)
            im = Image.merge("RGBA", (r, g, b, a))
        im.save(dst, "WEBP", quality=85)
    _icon_done[out] = url
    return url


# ------------------------------------------------------------------ itens
items_root = xml("items.xml")
ITEM_EL = {i.get("name"): i for i in items_root.findall("item")}
IR = Resolver(ITEM_EL)

mods_root = xml("item_modifiers.xml")
MOD_EL = {m.get("name"): m for m in mods_root.findall("item_modifier")}
MR = Resolver(MOD_EL)

blocks_root = xml("blocks.xml")
BLOCK_EL = {b.get("name"): b for b in blocks_root.findall("block")}
BR = Resolver(BLOCK_EL)

HIDDEN_MODES = {"none", "dev", "console", "test"}
HIDDEN_PREFIX = ("quest", "admin", "qt_", "qtest", "give", "twitch", "q_", "casino", "pimp", "note")

CATS = {
    "weapon_melee": ("Armas corpo a corpo", "Melee weapons"),
    "weapon_ranged": ("Armas de fogo e arcos", "Ranged weapons"),
    "tool": ("Ferramentas", "Tools"),
    "ammo": ("Munição", "Ammo"),
    "thrown": ("Explosivos e arremessáveis", "Explosives & throwables"),
    "armor": ("Armaduras", "Armor"),
    "clothing": ("Roupas e cosméticos", "Clothing & cosmetics"),
    "food": ("Comidas", "Food"),
    "drink": ("Bebidas", "Drinks"),
    "medical": ("Médicos e drogas", "Medical & drugs"),
    "resource": ("Recursos", "Resources"),
    "part": ("Peças de armas e ferramentas", "Weapon & tool parts"),
    "mod": ("Mods", "Mods"),
    "book": ("Livros e revistas", "Books & magazines"),
    "vehicle": ("Veículos", "Vehicles"),
    "seed": ("Sementes", "Seeds"),
    "block": ("Blocos e construções", "Blocks & building"),
    "workstation": ("Estações de trabalho", "Workstations"),
    "misc": ("Diversos", "Misc"),
}


def item_category(name, p):
    tags = set((p.get("Tags") or "").split(","))
    n = name
    if n.endswith("Parts") and (n.startswith("melee") or n.startswith("gun")):
        return "part"
    if "Schematic" in n or n.startswith("schematic"):
        return "book"
    if n.startswith("meleeWpn"):
        return "weapon_melee"
    if n.startswith("meleeTool") or n.startswith("tool"):
        return "tool"
    if n.startswith("gun"):
        return "part" if n.endswith("Parts") else "weapon_ranged"
    if n.startswith("ammo"):
        return "ammo"
    if n.startswith("thrown") or n.startswith("explosive"):
        return "thrown"
    if n.startswith("armor"):
        return "armor"
    if n.startswith("apparel") or n.startswith("clothing") or "cosmetic" in n.lower():
        return "clothing"
    if n.startswith("food"):
        return "food"
    if n.startswith("drink"):
        return "drink"
    if n.startswith("medical") or n.startswith("drug"):
        return "medical"
    if n.startswith("resource"):
        return "resource"
    if n.startswith("mod"):
        return "mod"
    if n.startswith("book") or n.startswith("magazine") or n.startswith("schematic") or "Schematic" in n:
        return "book"
    if n.startswith("vehicle"):
        return "vehicle"
    if n.startswith("planted") or "seed" in n.lower():
        return "seed"
    if n.endswith("Parts") or "parts" in tags:
        return "part"
    return "misc"


def item_visible(name, p):
    if (p.get("CreativeMode") or "").lower() in HIDDEN_MODES:
        return False
    if name.lower().startswith(HIDDEN_PREFIX):
        return False
    if name.endswith("Master") or "Template" in name or name.endswith("Demo"):
        return False
    return name in LOC


ITEMS = {}  # id -> dict


def make_entry(name, p, kind):
    e = {"id": name}
    if not put_text(e, "name", name):
        return None
    put_text(e, "desc", p.get("DescriptionKey") or name + "Desc")
    e["icon"] = icon_for(p.get("CustomIcon") or name, p.get("CustomIconTint"))
    if not e["icon"]:
        del e["icon"]
    e["kind"] = kind
    st = num(p.get("Stacknumber"))
    if st and st > 1:
        e["stack"] = st
    ev = num(p.get("EconomicValue"))
    if ev:
        e["value"] = ev
    tm = re.search(r"T(\d)", name)
    if tm and kind == "item" and (name.startswith("melee") or name.startswith("gun")):
        e["tier"] = int(tm.group(1))
    if (p.get("ShowQuality") or "").lower() == "true":
        e["quality"] = True
    if p.get("UnlockedBy"):
        e["unlockedBy"] = [x.strip() for x in p["UnlockedBy"].split(",") if x.strip()]
    tags = [x.strip() for x in (p.get("Tags") or "").split(",") if x.strip()]
    if tags:
        e["tags"] = tags
    return e


for name in ITEM_EL:
    p = IR.props(name)
    if not item_visible(name, p):
        continue
    e = make_entry(name, p, "item")
    if not e:
        continue
    e["cat"] = item_category(name, p)
    ITEMS[name] = e

for name in MOD_EL:
    p = MR.props(name)
    if not item_visible(name, p):
        continue
    e = make_entry(name, p, "mod")
    if not e:
        continue
    e["cat"] = "mod"
    m = MOD_EL[name]
    e["installs"] = [x for x in (m.get("installable_tags") or "").split(",") if x]
    e["modType"] = m.get("type") or "mod"
    ITEMS[name] = e

# ------------------------------------------------------------------ receitas
rec_root = xml("recipes.xml")
UNIT_ITEM = {
    "unit_iron": "resourceScrapIron", "unit_clay": "resourceClayLump", "unit_lead": "resourceScrapLead",
    "unit_glass": "resourceCrushedSand", "unit_stone": "resourceRockSmall", "unit_brass": "resourceScrapBrass",
}
raw_recipes = []
for r in rec_root.findall("recipe"):
    if r.find("wildcard_forge_category") is not None:
        continue
    tags = (r.get("tags") or "").split(",")
    if "replace_smelter" in tags:
        continue  # versão sem fundição; o jogo padrão usa as unidades da forja
    name = r.get("name")
    ing = []
    for g in r.findall("ingredient"):
        n, c = g.get("name"), num(g.get("count")) or 0
        if c <= 0:
            continue
        unit = n.startswith("unit_")
        n = UNIT_ITEM.get(n, n)
        ing.append({"ids": [n], "n": c, **({"unit": True} if unit else {})})
    if not ing:
        continue
    rec = {"item": name, "count": num(r.get("count")) or 1, "ing": ing}
    area = r.get("craft_area") or "backpack"
    rec["benches"] = [area]
    if r.get("craft_tool"):
        rec["tool"] = r.get("craft_tool")
    if r.get("craft_time"):
        rec["time"] = num(r.get("craft_time"))
    if "learnable" in tags:
        rec["learnable"] = True
    raw_recipes.append(rec)

# blocos que aparecem em receitas (resultado ou material) entram como itens
needed = {r["item"] for r in raw_recipes} | {i for r in raw_recipes for g in r["ing"] for i in g["ids"]} | {r.get("tool") for r in raw_recipes if r.get("tool")}
WORKSTATIONS = ["backpack", "workbench", "forge", "campfire", "chemistryStation", "cementMixer"]
for name in sorted(needed | set(WORKSTATIONS)):
    if name in ITEMS or name not in BLOCK_EL:
        continue
    p = BR.props(name)
    if (p.get("CreativeMode") or "").lower() in HIDDEN_MODES and name not in WORKSTATIONS:
        continue
    e = make_entry(name, p, "block")
    if not e:
        continue
    e["cat"] = "workstation" if name in WORKSTATIONS else "block"
    ITEMS[name] = e

recipes = [r for r in raw_recipes if r["item"] in ITEMS and all(i in ITEMS for g in r["ing"] for i in g["ids"])
           and not any(r["item"] in g["ids"] for g in r["ing"])]  # sem "receitas" que devolvem o próprio material

benches = {}
for b in WORKSTATIONS:
    if b == "backpack":
        benches[b] = {"name_pt": "Mochila (inventário)", "name_en": "Backpack (inventory)", "icon": icon_for("backpackMedium") or icon_for("cntBackpack01")}
    elif b in ITEMS:
        benches[b] = {"name_pt": ITEMS[b]["name_pt"], "name_en": ITEMS[b]["name_en"], "icon": ITEMS[b].get("icon")}
for r in recipes:
    if r.get("tool") and r["tool"] in ITEMS:
        it = ITEMS[r["tool"]]
        benches.setdefault("tool:" + r["tool"], {"name_pt": it["name_pt"], "name_en": it["name_en"], "icon": it.get("icon"), "tool": True})

# ------------------------------------------------------------------ revistas / perks (quem desbloqueia)
prog = xml("progression.xml")


def prog_entry(e):
    o = {"id": e.get("name")}
    ic = (e.get("icon") or "").replace("ui_game_symbol_", "")
    if ic and os.path.exists(os.path.join(ROOT, "assets", "img", "ui", ic + ".webp")):
        o["icon"] = "assets/img/ui/%s.webp" % ic   # recortado do UIAtlas por tools/build_icons.py
    if not put_text(o, "name", e.get("name_key") or e.get("name") + "Name"):
        put_text(o, "name", e.get("name"))
    put_text(o, "desc", e.get("desc_key") or e.get("name") + "Desc")
    if e.get("long_desc_key"):
        put_text(o, "long", e.get("long_desc_key"))
        if "NOT USED" in o.get("long_en", ""):
            o.pop("long_pt", None)
            o.pop("long_en", None)
    # "Atributo: Percepção" -> "Percepção"
    for k in ("name_pt", "name_en"):
        if k in o:
            o[k] = re.sub(r"^(Atributo|Attribute):\s*", "", o[k])
    return o


attributes = []
skills = {s.get("name"): s for s in prog.find("skills")}
perk_list = list(prog.find("perks"))
for a in prog.find("attributes"):
    att = prog_entry(a)
    att["max"] = len(a.findall("level_requirements")) or 10
    # custo em pontos de cada nível (reqGenericPoints01/02/03 = 1/2/3); o nível 1 é de graça
    costs = []
    for lr in sorted(a.findall("level_requirements"), key=lambda x: num(x.get("level")) or 0):
        rq = lr.find("requirement")
        m = re.search(r"Points(\d+)", (rq.get("desc_key") if rq is not None else "") or "")
        costs.append(int(m.group(1)) if m else 1)
    if costs:
        costs[0] = 0
    att["costs"] = costs
    att["fx"] = extract_fx(a.findall("effect_group"), att["max"])   # efeitos por nível do atributo
    att["levels"] = []
    for d in a.iter("effect_description"):
        lv = {"lv": num(d.get("level"))}
        put_text(lv, "name", d.get("desc_key"))
        put_text(lv, "desc", d.get("long_desc_key"))
        att["levels"].append(lv)
    att["skills"] = []
    for sname, s in skills.items():
        if s.get("parent") != a.get("name"):
            continue
        sk = prog_entry(s)
        sk["perks"] = []
        for pk in perk_list:
            if pk.get("parent") != sname:
                continue
            pe = prog_entry(pk)
            reqs = {}
            for lr in pk.findall("level_requirements"):
                for rq in lr.findall("requirement"):
                    if rq.get("name") == "ProgressionLevel":
                        reqs[num(lr.get("level"))] = {"att": rq.get("progression_name"), "lv": num(rq.get("value"))}
                    elif rq.get("name") == "PlayerLevel":
                        reqs.setdefault(num(lr.get("level")), {})["player"] = num(rq.get("value"))
            pe["max"] = num(pk.get("max_level")) or len(pk.findall("level_requirements")) or 1
            pe["levels"] = []
            for d in pk.iter("effect_description"):
                lv = {"lv": num(d.get("level"))}
                put_text(lv, "name", d.get("desc_key"))
                put_text(lv, "desc", d.get("long_desc_key"))
                if reqs.get(lv["lv"]):
                    lv["req"] = reqs[lv["lv"]]
                pe["levels"].append(lv)
            pe["levels"].sort(key=lambda x: x["lv"] or 0)
            pe["fx"] = extract_fx(pk.findall("effect_group"), max(1, len(pe["levels"]) or pe["max"]))
            if pe.get("name_pt"):
                sk["perks"].append(pe)
        if sk["perks"]:
            att["skills"].append(sk)
    if att.get("name_pt"):
        attributes.append(att)

magazines = []
for c in prog.find("crafting_skills"):
    m = prog_entry(c)
    m["max"] = num(c.get("max_level")) or 0
    m["parent"] = c.get("parent")
    m["unlocks"] = []
    for d in c.findall("display_entry"):
        ids = [x for x in (d.get("item") or "").split(",") if x]
        lvls = nums(d.get("unlock_level") or "")
        if ids:
            m["unlocks"].append({"items": ids, "levels": lvls})
    if m.get("name_pt"):
        magazines.append(m)

# livros: séries (book_group) com os volumes (book) e o bônus da coleção completa
book_item = {}
for name, it in ITEMS.items():
    u = IR.props(name).get("Unlocks") if it["kind"] == "item" else None
    if u and name.startswith("book"):
        book_item.setdefault(u, name)
books = []
for g in prog.find("skills"):
    if g.tag != "book_group":
        continue
    s = {"id": g.get("name")}
    if not put_text(s, "name", g.get("name_key")):
        continue
    put_text(s, "desc", g.get("desc_key"))
    s["books"] = []
    for b in perk_list:
        if b.tag != "book" or b.get("parent") != g.get("name"):
            continue
        e = {"id": b.get("name")}
        put_text(e, "desc", b.get("desc_key"))
        if b.get("name").endswith("Complete"):
            s["complete_pt"], s["complete_en"] = e.get("desc_pt", ""), e.get("desc_en", "")
            continue
        it = ITEMS.get(book_item.get(b.get("name")))
        if it:
            e["item"] = it["id"]
            e["name_pt"], e["name_en"] = it["name_pt"], it["name_en"]
        elif not put_text(e, "name", b.get("name") + "Name"):
            e["name_pt"] = e["name_en"] = b.get("name")
        s["books"].append(e)
    if s["books"]:
        books.append(s)
books.sort(key=lambda s: s["name_en"])

# nome de quem desbloqueia (perk, revista ou livro) para mostrar no item
unlock_names = {}
for a in attributes:
    for s in a["skills"]:
        for pk in s["perks"]:
            unlock_names[pk["id"]] = {"name_pt": pk["name_pt"], "name_en": pk["name_en"], "page": "habilidades"}
for m in magazines:
    unlock_names[m["id"]] = {"name_pt": m["name_pt"], "name_en": m["name_en"], "page": "revistas"}
for it in ITEMS.values():
    for u in it.get("unlockedBy", []):
        if u not in unlock_names and u in ITEMS:
            unlock_names[u] = {"name_pt": ITEMS[u]["name_pt"], "name_en": ITEMS[u]["name_en"], "item": u}

# ------------------------------------------------------------------ armas
WEAPON_TYPES = [
    ("meleeWpnBlade", "blade", ("Lâminas", "Blades")), ("meleeWpnClub", "club", ("Porretes", "Clubs")),
    ("meleeWpnBaton", "baton", ("Bastões", "Batons")), ("meleeWpnSpear", "spear", ("Lanças", "Spears")),
    ("meleeWpnSledge", "sledge", ("Marretas", "Sledgehammers")), ("meleeWpnKnuckles", "knuckles", ("Soqueiras", "Knuckles")),
    ("gunHandgun", "handgun", ("Armas curtas", "Handguns")), ("gunShotgun", "shotgun", ("Escopetas", "Shotguns")),
    ("gunRifle", "rifle", ("Fuzis", "Rifles")), ("gunMG", "mg", ("Metralhadoras", "Machine guns")),
    ("gunBow", "bow", ("Arcos e bestas", "Bows & crossbows")), ("gunExplosives", "launcher", ("Lançadores", "Launchers")),
    ("gunRobotic", "robotic", ("Robóticas", "Robotics")), ("meleeTool", "tool", ("Ferramentas", "Tools")),
]
WEAPON_STATS = ["EntityDamage", "BlockDamage", "AttacksPerMinute", "RoundsPerMinute", "MagazineSize", "MaxRange",
                "StaminaLoss", "DegradationMax", "ModSlots", "BurstRoundCount", "ReloadSpeedMultiplier"]
BUILD_STATS = WEAPON_STATS + ["DamageFalloffRange", "WeaponHandling", "DegradationPerUse", "KickDegreesVerticalMax",
                              "SpreadDegreesHorizontal", "SpreadMultiplierAiming", "TargetArmor"]
weapons = []
for name, it in ITEMS.items():
    if it["kind"] != "item" or it["cat"] not in ("weapon_melee", "weapon_ranged", "tool"):
        continue
    wtype = next((k for pre, k, _ in WEAPON_TYPES if name.startswith(pre)), None)
    if not wtype or name.endswith("Parts"):
        continue
    groups = IR.effect_groups(name)
    stats = {}
    # só efeitos que valem para a própria arma (tira o "+100% no ataque forte", tag secondary)
    own_w = set(it.get("tags", [])) | {name}
    for s in WEAPON_STATS:
        v = stat_calc(groups, s, own=own_w)
        if v is not None and any(v):
            stats[s] = v
    w = {"id": name, "type": wtype, "stats": stats}
    act = ITEM_EL[name].find("property[@class='Action0']")
    if act is not None:
        mag = next((p.get("value") for p in act.findall("property") if p.get("name") == "Magazine_items"), None)
        if mag:
            ammo = []
            for a in mag.split(","):
                a = a.strip()
                if a not in ITEMS:
                    continue
                ag = IR.effect_groups(a)
                base = stat_calc(ag, "EntityDamage")
                ammo_dmg = base[0] if base else 0
                # dano final por qualidade com essa munição: (munição + base_add da arma) * (1 + perc_add da arma)
                badd, perc = [0] * TIERS, [0] * TIERS
                for g in groups:
                    if g.find("requirement") is not None:
                        continue
                    for pe in g.findall("passive_effect"):
                        if pe.get("name") != "EntityDamage" or pe.find("requirement") is not None:
                            continue
                        v = tier_values(pe) or [0] * TIERS
                        op = (pe.get("operation") or "").lower()
                        if op == "base_add":
                            badd = [x + y for x, y in zip(badd, v)]
                        elif op == "perc_add":
                            perc = [x + y for x, y in zip(perc, v)]
                ammo.append({"id": a, "dmg": [round((ammo_dmg + x) * (1 + y), 1) for x, y in zip(badd, perc)]})
            if ammo:
                w["ammo"] = ammo
                stats.pop("EntityDamage", None)
    tags = set(it.get("tags", []))
    w["tags"] = sorted(tags)
    # partes de cada atributo (para a Bancada de armas somar os mods): {stat: [base[6], perc[6]]}
    parts = {}
    for s in BUILD_STATS:
        bp = stat_parts(groups, s, own=tags | {name})
        if bp:
            parts[s] = bp
    w["parts"] = parts
    for a in w.get("ammo", []):
        # efeitos da munição valem conforme as tags da arma que atira (ex.: perkMachineGunner)
        atags = set((IR.props(a["id"]).get("Tags") or "").split(",")) | {a["id"]} | tags
        ab = stat_calc(IR.effect_groups(a["id"]), "EntityDamage", own=atags)
        bb = stat_calc(IR.effect_groups(a["id"]), "BlockDamage", own=atags)
        a["base"] = ab[0] if ab else 0
        a["bbase"] = bb[0] if bb else 0
    if w.get("ammo") and not any(a["base"] for a in w["ammo"]):
        # "munição" que não dá dano (gasolina da motosserra, tinta): o dano é o da própria ferramenta
        del w["ammo"]
        dmg = stat_calc(groups, "EntityDamage")
        if dmg and any(dmg):
            stats["EntityDamage"] = dmg
    perk = next((t for t in it.get("tags", []) if t.startswith("perk")), None)
    att = next((t for t in tags if t in ("attPerception", "attStrength", "attFortitude", "attAgility", "attIntellect")), None)
    if perk:
        w["perk"] = perk
    if att:
        w["att"] = att
    weapons.append(w)
weapon_type_names = {k: {"pt": n[0], "en": n[1]} for _, k, n in WEAPON_TYPES}

# ------------------------------------------------------------------ mods: regras de encaixe, efeitos e armas compatíveis
def split_tags(v):
    return [x.strip() for x in (v or "").split(",") if x.strip()]


# tags de todos os itens equipáveis (armas, ferramentas, armaduras, veículos) para saber onde cada mod entra
ITEM_TAGS = {}
for _id, _it in ITEMS.items():
    if _it["kind"] == "item" and _it["cat"] in ("weapon_melee", "weapon_ranged", "tool", "armor", "vehicle") and _it.get("tags"):
        ITEM_TAGS[_id] = set(_it["tags"]) | {_id}
mods = []
for name, m in MOD_EL.items():
    if name not in ITEMS:
        continue
    installs = split_tags(m.get("installable_tags"))
    mtags = split_tags(m.get("modifier_tags"))
    blocked = split_tags(m.get("blocked_tags"))
    cosmetic = "dye" in mtags or m.get("cosmetic_install_chance") is not None
    eff = []
    procs = {}
    selfbuffs = []
    # valores de cvar definidos por qualidade do mod (ex.: $metalChain = 5..30) para resolver "@$cvar"
    cvars = {}
    for g in MR.effect_groups(name):
        gt = next((int(num(r.get("value")) or 0) for r in g.findall("requirement")
                   if r.get("name") == "RequirementItemModTier" and r.get("operation", "Equals") == "Equals"), None)
        for te in g.findall("triggered_effect"):
            if te.get("action") != "ModifyCVar" or (te.get("operation") or "") != "set" or (te.get("target") or "self") != "self":
                continue
            val = num(te.get("value"))
            if val is None:
                continue
            ct = next((int(num(r.get("value")) or 0) for r in te.findall("requirement")
                       if r.get("name") == "RequirementItemModTier"), gt)
            arr = cvars.setdefault(te.get("cvar"), [0] * TIERS)
            for q in range(TIERS):
                if ct is None or ct == q + 1:
                    arr[q] = val
    for g in MR.effect_groups(name):
        # buffs que o mod liga em quem equipa (ex.: bandoleira → velocidade de recarga)
        for te in g.findall("triggered_effect"):
            if te.get("action") == "AddBuff" and te.get("trigger") == "onSelfEquipStart" and (te.get("target") or "self") == "self":
                selfbuffs += split_tags(te.get("buff"))
        greq = [r for r in g.findall("requirement")]
        gtags, gnot, tier, chance, ok = [], [], None, None, True
        for r in greq:
            rn = r.get("name")
            if rn in ("ItemHasTags", "HoldingItemHasTags"):
                gtags += split_tags(r.get("tags"))
            elif rn in ("!ItemHasTags", "!HoldingItemHasTags"):
                gnot += split_tags(r.get("tags"))            # não vale para armas com essas tags
            elif rn == "CVarCompare" and (r.get("target") or "") == "other":
                pass                                          # condição no alvo (ex.: limite de sangramento)
            elif rn == "RequirementItemModTier" and r.get("operation", "Equals") == "Equals":
                tier = int(num(r.get("value")) or 0)       # efeito só nessa qualidade do mod
            elif rn == "RandomRoll":
                rv = (r.get("value") or "").strip()
                if rv.startswith("@"):                      # chance vinda de cvar por qualidade
                    chance = cvars.get(rv[1:])
                    if chance is None:
                        ok = False
                else:
                    chance = num(rv)                        # chance em % (ex.: atordoar)
            else:
                ok = False
        if not ok:
            continue
        # chance de causar um efeito no alvo (atordoar, sangrar...): procs[buff] = [chance por qualidade 1..6]
        if chance is not None:
            for te in g.findall("triggered_effect"):
                targets_other = (te.get("target") or "") in ("other", "otherAOE")
                bleed = te.get("action") == "ModifyCVar" and te.get("cvar") == "bleedCounter" and targets_other
                if (te.get("action") == "AddBuff" and targets_other) or bleed:
                    atk = "2" if "Secondary" in (te.get("trigger") or "") else ""   # 2 = ataque forte
                    for bf in (["buffInjuryBleeding"] if bleed else split_tags(te.get("buff"))):
                        arr = procs.setdefault(bf + ("|" + atk if atk else ""), [0] * TIERS)
                        for q in range(TIERS):
                            if tier is None or tier == q + 1:
                                c = chance[q] if isinstance(chance, list) else chance
                                arr[q] = max(arr[q], c)
        for pe in g.findall("passive_effect"):
            reqs = pe.findall("requirement")
            if any(r.get("name") != "ItemHasTags" for r in reqs):
                continue
            v = tier_values(pe)
            if v is None:
                continue
            if tier:
                v = [x if q + 1 == tier else 0 for q, x in enumerate(v)]
            op = {"perc_add": "perc", "base_add": "add", "base_set": "set", "perc_subtract": "perc", "base_subtract": "add"}.get((pe.get("operation") or "").lower())
            if not op:
                continue
            sign = -1 if "subtract" in (pe.get("operation") or "") else 1
            e = {"s": pe.get("name"), "op": op, "v": [round(x * sign, 4) for x in v]}
            need = gtags + [t for r in reqs for t in split_tags(r.get("tags"))]
            if need:
                e["need"] = need          # só vale se a arma tiver uma destas tags
            if gnot:
                e["not"] = gnot           # não vale se a arma tiver uma destas tags
            if pe.get("tags"):
                e["tags"] = split_tags(pe.get("tags"))  # idem (efeito marcado para certas armas)
            # mesmo atributo em grupos por qualidade do mod: junta num só
            same = next((x for x in eff if x["s"] == e["s"] and x["op"] == e["op"] and x.get("need") == e.get("need")
                         and x.get("tags") == e.get("tags") and x.get("not") == e.get("not")), None)
            if same and tier:
                same["v"] = [round(a + b, 4) for a, b in zip(same["v"], e["v"])]
            else:
                eff.append(e)
    # o nome do efeito (buff) é preenchido no fim, depois que buffs.xml é lido
    proc_list = []
    for key, arr in procs.items():
        bf, _, atk = key.partition("|")
        proc_list.append({"buff": bf, "chance": arr, **({"atk": 2} if atk else {})})
    compat = [i for i, tg in ITEM_TAGS.items() if set(installs) & tg and not set(blocked) & tg]
    ITEMS[name]["compat"] = compat
    mods.append({"id": name, "installs": installs, "mtags": mtags, "blocked": blocked,
                 "cosmetic": cosmetic, "quality": (MR.props(name).get("ShowQuality") or "").lower() == "true",
                 "eff": eff, "procs": proc_list, "weapons": compat,
                 "_selfbuffs": selfbuffs, "_cvars": cvars})

# ------------------------------------------------------------------ armaduras
# textos com {cvar(.nome:0)}: o valor fixo vem do buff que define a cvar (operation="set")
CVAR_VALUES = {}
BUFF_EL = {b.get("name"): b for b in xml("buffs.xml").findall("buff")}
for te in xml("buffs.xml").iter("triggered_effect"):
    if te.get("action") == "ModifyCVar" and te.get("operation") == "set" and te.get("cvar") and num(te.get("value")) is not None:
        CVAR_VALUES.setdefault(te.get("cvar"), num(te.get("value")))


def fill_cvars(s):
    def rep(m):
        v = CVAR_VALUES.get(m.group(1))
        return str(v) if v is not None else "?"
    return re.sub(r"\{cvar\(([^:)]+)(?::\d+)?\)\}", rep, s)


armor_sets = {}
ARMOR_STATS = ["PhysicalDamageResist", "ElementalDamageResist", "DegradationMax", "ModSlots", "CarryCapacity"]
for name, it in ITEMS.items():
    if it["cat"] != "armor" or it["kind"] != "item":
        continue
    p = IR.props(name)
    grp = p.get("ArmorGroup")
    slot = p.get("EquipSlot")
    if not grp or not slot:
        continue
    tags = set(it.get("tags", []))
    weight = "heavy" if "heavyArmor" in tags else "medium" if "mediumArmor" in tags else "light" if "lightArmor" in tags else "none"
    s = armor_sets.setdefault(grp, {"id": grp, "weight": weight, "pieces": []})
    groups = IR.effect_groups(name)
    stats = {}
    for st in ARMOR_STATS:
        v = stat_calc(groups, st)
        if v is not None and any(v):
            stats[st] = v
    s["pieces"].append({"id": name, "slot": slot, "stats": stats})
SLOT_ORDER = {"Head": 0, "Chest": 1, "Hands": 2, "Feet": 3}
armor_list = []
for grp, s in armor_sets.items():
    base = grp[5:] if grp.startswith("group") else grp
    if put_text(s, "name", "buff%sSetBonusName" % base):
        # "Bônus de Conjunto Completo de Sacerdote" -> "Sacerdote"; "Preacher Full Set Bonus" -> "Preacher"
        s["name_pt"] = re.sub(r"^B[ôo]nus de Conjunto Completo (?:d[eoa]s? )?", "", s["name_pt"]).strip()
        s["name_en"] = re.sub(r"\s*Full Set Bonus$", "", s["name_en"]).strip()
    else:
        first = ITEMS[s["pieces"][0]["id"]]
        s["name_pt"], s["name_en"] = first["name_pt"], first["name_en"]
    if put_text(s, "bonus", "buff%sSetBonusDesc" % base):
        s["bonus_pt"], s["bonus_en"] = fill_cvars(s["bonus_pt"]), fill_cvars(s["bonus_en"])
    sb = BUFF_EL.get("buff%sSetBonus" % base)
    if sb is not None:
        s["fx"] = extract_fx(sb.findall("effect_group"))   # bônus do conjunto completo, em números
    s["pieces"].sort(key=lambda x: SLOT_ORDER.get(x["slot"], 9))
    s["icon"] = ITEMS[s["pieces"][0]["id"]].get("icon")
    armor_list.append(s)
WEIGHT_ORDER = {"light": 0, "medium": 1, "heavy": 2, "none": 3}
armor_list.sort(key=lambda s: (WEIGHT_ORDER[s["weight"]], s["name_en"]))

# ------------------------------------------------------------------ comidas, bebidas e remédios
buffs_root = xml("buffs.xml")
BUFF_EL = {b.get("name"): b for b in buffs_root.findall("buff")}


def buff_name(b):
    e = BUFF_EL.get(b)
    key = (e.get("name_key") if e is not None else None) or b + "Name"
    t = tr(key) or tr(b)
    return t


# efeitos dos buffs de consumíveis (passive_effect do buffs.xml) em texto PT/EN
STAT_TXT = {
    "RunSpeed": ("Velocidade de corrida", "Run speed"), "StaminaChangeOT": ("Regeneração de vigor", "Stamina regen"),
    "EntityDamage": ("Dano", "Damage"), "WaterChangeOT": ("Água por segundo", "Water per second"),
    "PlayerExpGain": ("XP ganho", "XP gain"), "BarteringBuying": ("Negociação (compra)", "Bartering (buying)"),
    "BarteringSelling": ("Negociação (venda)", "Bartering (selling)"),
    "WaterLossPerStaminaPointGained": ("Água gasta ao recuperar vigor", "Water used per stamina regained"),
    "FoodLossPerStaminaPointGained": ("Comida gasta ao recuperar vigor", "Food used per stamina regained"),
    "HarvestCount": ("Quantidade coletada", "Harvest amount"), "HypothermalResist": ("Resistência ao frio", "Cold resistance"),
    "HyperthermalResist": ("Resistência ao calor", "Heat resistance"), "CarryCapacity": ("Capacidade de carga", "Carry capacity"),
    "GeneralDamageResist": ("Resistência a dano", "Damage resistance"),
    "ExplosionBlockDamage": ("Dano de explosão em blocos", "Explosion block damage"),
    "ExplosionEntityDamage": ("Dano de explosão", "Explosion damage"), "DamageBonus": ("Bônus de dano", "Damage bonus"),
    "LootStage": ("Nível de loot", "Loot stage"), "HealthMax": ("Vida máxima", "Max health"),
    "LockPickBreakChance": ("Chance de quebrar a gazua", "Lockpick break chance"),
    "AttributeLevel": ("Nível de atributo", "Attribute level"), "HealthChangeOT": ("Regeneração de vida", "Health regen"),
}
SKIP_STATS = {"BuffBlink", "FoodLossPerHealthPointGained"}
FRACTION_STATS = {"BarteringBuying", "BarteringSelling", "GeneralDamageResist", "DamageBonus"}  # 0,1 = 10%
# gatilhos de doença sem nome traduzido no jogo
BUFF_TRIGGER_NAMES = {
    "buffInfectionCatch": ("Infecção", "Infection"), "buffDysenteryCatchFood": ("Disenteria", "Dysentery"),
    "buffDysenteryCatchDrink": ("Disenteria", "Dysentery"), "buffAbrasionCatch": ("Escoriação", "Abrasion"),
}
QUAL_TAGS = [  # tag do efeito/requisito -> condição em texto
    ("melee", ("corpo a corpo", "melee")), ("perkBrawler", ("com os punhos/soqueiras", "with fists/knuckles")),
    ("perkGunslinger", ("armas de fogo e arcos", "guns and bows")), ("perkDemolitionsExpert", ("explosivos", "explosives")),
    ("Harvesting", ("ao coletar", "when harvesting")), ("oreWoodHarvest", ("minério e madeira", "ore and wood")),
    ("salvageHarvest", ("ao desmontar", "when salvaging")), ("perkMiner69r", ("ferramentas", "tools")),
    ("attFortitude", ("Robustez", "Fortitude")),
]


def fmt_val(op, v):
    perc = op.startswith("perc")
    neg = "subtract" in op
    x = -v if neg else v
    if op == "base_set":
        return "= %s" % (("%g" % v).replace(".", ","),), "= %g" % v
    s = ("%+g" % (x * 100 if perc else x))
    return s.replace(".", ",") + ("%" if perc else ""), s + ("%" if perc else "")


def buff_effects(b):
    """[{pt, en}] com os efeitos do buff (ignora os que dependem de outro buff)"""
    e = BUFF_EL.get(b)
    out = []
    if e is None:
        return out
    for g in e.findall("effect_group"):
        greq = g.findall("requirement")
        if any(r.get("name") == "HasBuff" for r in greq):
            continue
        for pe in g.findall("passive_effect"):
            name, op = pe.get("name"), (pe.get("operation") or "").lower()
            if name in SKIP_STATS:
                continue
            reqs = greq + pe.findall("requirement")
            if any(r.get("name") == "HasBuff" for r in reqs):
                continue
            vals = nums(pe.get("value") or "")
            if not vals:
                continue
            v = vals[-1]
            tags = (pe.get("tags") or "") + "," + ",".join(r.get("tags") or "" for r in reqs if r.get("name") == "HoldingItemHasTags")
            if name == "BuffResistance":
                names = []
                for t_ in (pe.get("tags") or "").split(","):
                    t_ = t_.strip()
                    nm = ({"pt": BUFF_TRIGGER_NAMES[t_][0], "en": BUFF_TRIGGER_NAMES[t_][1]} if t_ in BUFF_TRIGGER_NAMES
                          else buff_name(t_) or buff_name(re.sub(r"(Catch|Trigger|CHTrigger|Food|Drink|\d+.*)$", "", t_)))
                    if nm and nm["pt"] not in [x["pt"] for x in names]:
                        names.append(nm)
                if names:
                    lab = ("Imune a: " if v >= 1 else "Resistência a: ", "Immune to: " if v >= 1 else "Resists: ")
                    out.append({"pt": lab[0] + ", ".join(x["pt"] for x in names), "en": lab[1] + ", ".join(x["en"] for x in names)})
                continue
            lab = STAT_TXT.get(name, (re.sub(r"(?<=[a-z])(?=[A-Z])", " ", name),) * 2)
            qual = next((q for t_, q in QUAL_TAGS if re.search(r"(^|,)\s*%s\s*(,|$)" % t_, tags)), None)
            if any(r.get("name") == "InBiome" for r in reqs):
                qual = ("em alguns biomas", "in some biomes")
            vpt, ven = fmt_val("perc_add" if name in FRACTION_STATS and op == "base_add" else op, v)
            out.append({"pt": "%s %s%s" % (lab[0], vpt, " (%s)" % qual[0] if qual else ""),
                        "en": "%s %s%s" % (lab[1], ven, " (%s)" % qual[1] if qual else "")})
    # mesmo efeito repetido (ex.: dois biomas) aparece uma vez
    seen, uniq = set(), []
    for x in out:
        if x["pt"] not in seen:
            seen.add(x["pt"])
            uniq.append(x)
    return uniq


def buff_info(b, item_groups):
    """nome, descrição, efeitos e duração (segundos por uso / máximo acumulado) de um buff dado por um item"""
    bn = buff_name(b)
    if not bn:
        return None
    o = {"id": b, "name_pt": bn["pt"], "name_en": bn["en"]}
    e = BUFF_EL.get(b)
    if e is not None and e.get("description_key"):
        put_text(o, "desc", e.get("description_key"))
    if e is not None:
        fx = extract_fx([g for g in e.findall("effect_group") if not any(r.get("name") == "HasBuff" for r in g.findall("requirement"))])
        if fx:
            o["fx"] = fx   # mesmos efeitos em números (o Builder soma)
    eff = buff_effects(b)
    if eff:
        o["effects"] = eff
    cv = "$%sDuration" % b
    for g in item_groups:
        for te in g.iter("triggered_effect"):
            if te.get("action") == "ModifyCVar" and te.get("cvar") == cv and num(te.get("value")):
                if te.get("operation") == "add":
                    o["dur"] = num(te.get("value"))
                elif te.get("operation") == "set":
                    o["max"] = num(te.get("value"))
    return o


CVAR_MAP = {"$foodAmountAdd": "food", "$waterAmountAdd": "water", "foodHealthAmount": "health", ".foodStaminaBonusAdd": "stamina",
            "medicalHealthAmount": "health", "$healthAmountAdd": "health"}
IGNORED_BUFFS = {"buffProcessConsumables", "buffExtinguishFire"}
foods = []
for name, it in ITEMS.items():
    if it["cat"] not in ("food", "drink", "medical") or it["kind"] != "item":
        continue
    f = {"id": name, "cat": it["cat"]}
    buffs = []
    for g in IR.effect_groups(name):
        if any(r.get("name") == "HasBuff" for r in g.findall("requirement")):
            continue
        for te in g.findall("triggered_effect"):
            if te.find("requirement") is not None:
                continue
            if te.get("action") == "ModifyCVar" and te.get("cvar") in CVAR_MAP and (te.get("operation") or "") in ("add", "set"):
                k = CVAR_MAP[te.get("cvar")]
                v = num(te.get("value"))
                if v:
                    f[k] = f.get(k, 0) + v
            elif te.get("action") == "AddBuff":
                for b in (te.get("buff") or "").split(","):
                    if b and b not in IGNORED_BUFFS and b not in [x["id"] for x in buffs]:
                        info = buff_info(b, IR.effect_groups(name))
                        if info:
                            buffs.append(info)
            elif te.get("action") == "RemoveBuff":
                for b in (te.get("buff") or "").split(","):
                    bn = buff_name(b)
                    if bn and b not in [x["id"] for x in f.get("cures", [])]:
                        f.setdefault("cures", []).append({"id": b, "name_pt": bn["pt"], "name_en": bn["en"]})
    if buffs:
        f["buffs"] = buffs
    if len(f) > 2:
        foods.append(f)

# ------------------------------------------------------------------ zumbis e animais
ent_root = xml("entityclasses.xml")
ENT_EL = {e.get("name"): e for e in ent_root.findall("entity_class")}
# valores com "^" (vida e XP) vêm das listas replace_properties / replace_passive_effect
GLOBAL_PROPS = {p.get("name"): p.get("value") for sec in ("replace_properties", "replace_passive_effect")
                for s in ent_root.iter(sec) for p in s.findall("property")}
_ent_cache = {}


def ent_props(name):
    if name in _ent_cache:
        return _ent_cache[name]
    e = ENT_EL.get(name)
    if e is None:
        return {}, []
    parent = e.get("extends")
    props, groups = ent_props(parent) if parent and parent != name else ({}, [])
    props = dict(props)
    for p in e.findall("property"):
        if p.get("name"):
            props[p.get("name")] = p.get("value")
    own_groups = e.findall("effect_group")
    groups = list(groups) + own_groups
    drops = {}
    _ent_cache[name] = (props, groups)
    return props, groups


def ent_drops(name, seen=None):
    e = ENT_EL.get(name)
    if e is None:
        return []
    own = [d for d in e.findall("drop") if d.get("event") == "Harvest"]
    if own:
        return own
    parent = e.get("extends")
    return ent_drops(parent) if parent and parent != name else []


def ent_value(v):
    if v is None:
        return None
    v = v.strip()
    if v.startswith("^"):
        v = GLOBAL_PROPS.get(v[1:], v)
    n = nums(v)
    if not n:
        return None
    return n[0] if len(n) == 1 else round(sum(n) / len(n))


VARIANTS = ["Feral", "Radiated", "Charged", "Infernal"]
creatures = []
for name, e in ENT_EL.items():
    props, groups = ent_props(name)
    if (props.get("UserSpawnType") or "Menu") == "None" and not e.get("extends"):
        continue
    tags = set((props.get("Tags") or "").split(","))
    if "zombie" in tags:
        kind = "zombie"
    elif "animal" in tags:
        kind = "animal"
    else:
        continue
    if "Template" in name or (props.get("UserSpawnType") or "Menu") == "None":
        continue
    c = {"id": name, "kind": kind}
    if not put_text(c, "name", name):
        continue
    variant = next((v for v in VARIANTS if name.endswith(v)), "")
    c["variant"] = variant.lower() or "normal"
    c["base"] = name[: -len(variant)] if variant else name
    hp = None
    for g in groups:
        for pe in g.findall("passive_effect"):
            if pe.get("name") == "HealthMax" and (pe.get("operation") or "") == "base_set":
                hp = ent_value(pe.get("value"))
    if hp:
        c["hp"] = hp
    if not hp:
        continue  # sem vida definida = entidade auxiliar
    xp = ent_value(props.get("ExperienceGain"))
    if xp:
        c["xp"] = xp
    spd = nums(props.get("MoveSpeedAggro") or "")
    if spd:
        c["speed"] = spd[-1]
    if "hostile" in tags or kind == "zombie":
        c["hostile"] = True
    # ícone do jogo: animais usam o de rastreamento (MapIcon/TrackerIcon); zumbis, o ícone de zumbi
    ic = props.get("MapIcon") or props.get("TrackerIcon") or ""
    ic = ic.replace("ui_game_symbol_", "")
    if kind == "zombie" and not ic.startswith("tracking"):
        ic = "zombie"
    if ic and ic != "run":
        c["icon"] = "assets/img/ui/%s.webp" % ic
    # foto do modelo 3D (tools/build_creature_photos.py): a versão normal vale para feroz/radiado...
    for pid in (name, c["base"]):
        if os.path.exists(os.path.join(ROOT, "assets", "img", "creatures", pid + ".webp")):
            c["photo"] = "assets/img/creatures/%s.webp" % pid
            break
    harvest = {}
    for d in ent_drops(name):
        n = d.get("name")
        cnt = ent_value(d.get("count"))
        if n in ITEMS and cnt:
            harvest[n] = max(harvest.get(n, 0), cnt)
    if harvest:
        c["harvest"] = [{"id": k, "n": v} for k, v in harvest.items()]
    for t in ("feral", "radiated", "boss", "special"):
        if t in tags:
            c.setdefault("flags", []).append(t)
    creatures.append(c)
creatures.sort(key=lambda c: (c["kind"], c["name_en"]))

# ------------------------------------------------------------------ gravar
for it in ITEMS.values():
    it.pop("tags", None) if it["cat"] not in ("armor", "weapon_melee", "weapon_ranged", "tool") else None

meta = {
    "game": "7 Days to Die",
    "categories": {k: {"pt": v[0], "en": v[1]} for k, v in CATS.items()},
    "weaponTypes": weapon_type_names,
    "unlocks": unlock_names,
    "attributes": {a["id"]: {"pt": a["name_pt"], "en": a["name_en"]} for a in attributes},
}


def dump(name, data):
    path = os.path.join(OUT_DATA, name + ".json")
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    print("%-16s %6d  (%d KB)" % (name, len(data), os.path.getsize(path) // 1024))


item_list = sorted(ITEMS.values(), key=lambda x: x["name_en"].lower())
dump("items", item_list)
dump("recipes", recipes)
dump("benches", benches)
dump("weapons", weapons)
dump("armor-sets", armor_list)
dump("foods", foods)
dump("creatures", creatures)
dump("perks", attributes)
dump("magazines", magazines)
dump("books", books)
for _m in mods:
    named = []
    for _p in _m.get("procs", []):
        _bn = buff_name(_p["buff"]) or buff_name(re.sub(r"\d+$", "", _p["buff"]))
        if _bn:
            named.append({**_p, "name_pt": _bn["pt"], "name_en": _bn["en"]})
    _m["procs"] = named
    # efeitos dos buffs que o mod liga em quem equipa, com valor da cvar por qualidade
    _cv = _m.pop("_cvars")
    for _b in _m.pop("_selfbuffs"):
        _el = BUFF_EL.get(_b)
        if _el is None:
            continue
        for _g in _el.findall("effect_group"):
            if _g.findall("requirement"):
                continue
            for _pe in _g.findall("passive_effect"):
                _op = {"perc_add": "perc", "base_add": "add"}.get((_pe.get("operation") or "").lower())
                _val = (_pe.get("value") or "").strip()
                _arr = _cv.get(_val[1:]) if _val.startswith("@") else None
                if _op and _arr and not _pe.findall("requirement"):
                    _m["eff"].append({"s": _pe.get("name"), "op": _op, "v": _arr})
    # sem número no status: mostra o texto oficial do mod (ex.: reduz dano de queda)
    if not _m["eff"] and not _m["procs"] and not _m["cosmetic"]:
        _d = tr(_m["id"] + "Desc")
        if _d:
            _m["note_pt"], _m["note_en"] = _d["pt"].split("\n")[0], _d["en"].split("\n")[0]
            # um único valor exibido pelo jogo em fração (ex.: pontas de metal 5%..30%) vira % por qualidade
            _dv = [d for g in MR.effect_groups(_m["id"]) for d in g.findall("display_value")]
            if len(_dv) == 1:
                _vals = [num(x) for x in (_dv[0].get("value") or "").split(",")]
                if len(_vals) == TIERS and all(v is not None and 0 < abs(v) <= 1 for v in _vals):
                    _m["note_v"] = [round(abs(v) * 100) for v in _vals]
dump("mods", mods)
dump("meta", meta)
print("ícones:", len(_icon_done))

# no fim: compara com o retrato da versão anterior do jogo e escreve o rascunho de notas (tools/update_draft.md)
try:
    import subprocess
    subprocess.run([sys.executable, os.path.join(ROOT, "tools", "compare_game_update.py")], check=False)
except OSError as _err:
    print("aviso: compare_game_update.py não rodou (%s)" % _err)
