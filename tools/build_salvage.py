# Reciclagem, recursos e "sucatear o mapa", direto dos arquivos do jogo (Data/Config + Data/Prefabs/POIs).
#   python tools/build_salvage.py                      (usa a pasta padrão da Steam)
#   python tools/build_salvage.py "D:\SteamLibrary\steamapps\common\7 Days To Die"
#
# Gera (rode depois de tools/build_data.py e tools/build_map.py, que geram items.json e map-pois.json):
#   assets/data/scrap.json      item -> [recurso, quantidade] ao reciclar no inventário
#   assets/data/resources.json  recursos: onde achar (bioma, bloco, quantidade), forja (peso/unidades)
#   assets/data/salvage.json    objetos do mapa que dão sucata: o que cai com cada ferramenta e em quais POIs aparecem
#
# Regras copiadas do código do jogo (Assembly-CSharp, 7 Days to Die 1.x):
#  - Peso do item (ItemClass.AutoCalcWeight): "Weight" do XML; sem ele, soma dos ingredientes da 1ª receita do item
#    que têm a MESMA categoria de forja (materials.xml forge_category) do item; dividida por "count" da receita
#    quando entram 2 ou mais ingredientes. Blocos usam o "Weight" do bloco.
#  - Reciclar (CraftingManager.GetScrapableRecipe + ItemActionEntryScrap): 1ª receita "salvageScrap"
#    (<wildcard_forge_category/>) cuja saída tem a mesma categoria de forja e peso <= peso do item;
#    quantidade = int(int(peso do item / peso da saída) * 0.75), no mínimo 1 (0.75 = forja ligada, o padrão).
#  - Coleta (HarvestCount): o jogador começa com 1 em allHarvest/oreWoodHarvest/allToolsHarvest; salvageHarvest só
#    com chave inglesa/catraca/parafusadeira; armas comuns têm -0.75 em oreWoodHarvest (25%). Outras tags só com
#    perk/livro (progression.xml).
import csv
import json
import os
import re
import struct
import sys
import xml.etree.ElementTree as ET
from collections import Counter, defaultdict

try:
    import numpy as np
except ImportError:
    np = None
try:
    from PIL import Image
except ImportError:
    Image = None

DEFAULT_GAME = r"C:\Program Files (x86)\Steam\steamapps\common\7 Days To Die"
GAME = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_GAME
CONFIG = os.path.join(GAME, "Data", "Config")
ICONS = os.path.join(GAME, "Data", "ItemIcons")
POIS = os.path.join(GAME, "Data", "Prefabs", "POIs")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DATA = os.path.join(ROOT, "assets", "data")
OUT_IMG = os.path.join(ROOT, "assets", "img", "game")
ICON_URL = "assets/img/game/"


def xml(name):
    return ET.parse(os.path.join(CONFIG, name)).getroot()


# ------------------------------------------------------------------ textos (Localization.csv oficial)
LOC = {}
with open(os.path.join(CONFIG, "Localization.csv"), encoding="utf-8") as f:
    for row in csv.DictReader(f):
        LOC[row["Key"]] = row
COLOR_TAG = re.compile(r"\[(?:[0-9a-fA-F]{6}|-)\]")


def tr(key):
    r = LOC.get(key or "")
    if not r or not r.get("english"):
        return None
    en = COLOR_TAG.sub("", r["english"].replace("\\n", "\n")).strip()
    pt = COLOR_TAG.sub("", (r.get("brazilian") or "").replace("\\n", "\n")).strip() or en
    return {"pt": pt, "en": en}


def num(v, d=None):
    try:
        x = float(v)
        return int(x) if x.is_integer() else round(x, 4)
    except (TypeError, ValueError):
        return d


def rng(v):
    """'3,12' -> [3, 12]; '5' -> [5, 5]"""
    p = [num(x, 0) for x in str(v or "1").split(",") if x.strip()]
    return [p[0], p[-1]] if p else [1, 1]


class Resolver:
    """Herança de 'Extends' (itens e blocos): propriedades do pai, menos as de param1."""
    NOT_INHERITED = {"CreativeMode", "Extends"}

    def __init__(self, elements):
        self.el = elements
        self.cache = {}

    def parent(self, name):
        e = self.el.get(name)
        ext = e.find("property[@name='Extends']") if e is not None else None
        v = ext.get("value") if ext is not None else None
        return v if v in self.el and v != name else None

    def props(self, name):
        if name in self.cache:
            return self.cache[name]
        e = self.el.get(name)
        if e is None:
            return {}
        own = {p.get("name"): p.get("value") for p in e.findall("property") if p.get("name")}
        out = {}
        par = self.parent(name)
        if par:
            ext = e.find("property[@name='Extends']")
            skip = {x.strip() for x in (ext.get("param1") or "").split(",")}
            for k, v in self.props(par).items():
                if k not in skip and k not in self.NOT_INHERITED:
                    out[k] = v
        out.update(own)
        self.cache[name] = out
        return out

    def drops(self, name):
        """drops do bloco: os próprios; sem nenhum, os do pai"""
        e = self.el.get(name)
        if e is None:
            return []
        own = e.findall("drop")
        if own:
            return own
        par = self.parent(name)
        return self.drops(par) if par else []


ITEM_EL = {i.get("name"): i for i in xml("items.xml").findall("item")}
IR = Resolver(ITEM_EL)
BLOCK_EL = {b.get("name"): b for b in xml("blocks.xml").findall("block")}
BR = Resolver(BLOCK_EL)
FORGE = {}
for m in xml("materials.xml").findall("material"):
    fc = m.find("property[@name='forge_category']")
    FORGE[m.get("id")] = fc.get("value") if fc is not None else None


def forge_cat(name):
    if name in ITEM_EL:
        return FORGE.get(IR.props(name).get("Material"))
    if name in BLOCK_EL:
        return FORGE.get(BR.props(name).get("Material"))
    return None


# ------------------------------------------------------------------ receitas (na ordem do recipes.xml)
RECIPES = []
for r in xml("recipes.xml").findall("recipe"):
    RECIPES.append({
        "name": r.get("name"),
        "count": num(r.get("count"), 1) or 1,
        "material_based": (r.get("material_based") or "").lower() == "true",
        "wildcard": r.find("wildcard_forge_category") is not None,
        "tags": r.get("tags") or "",
        "area": r.get("craft_area") or "",
        "ing": [(i.get("name"), num(i.get("count"), 1)) for i in r.findall("ingredient")],
    })
FIRST_RECIPE = {}
for r in RECIPES:
    FIRST_RECIPE.setdefault(r["name"], r)

# ------------------------------------------------------------------ peso (ItemClass.AutoCalcWeight / GetWeight)
_weight = {}


def own_weight(name):
    p = IR.props(name) if name in ITEM_EL else BR.props(name) if name in BLOCK_EL else {}
    w = num(p.get("Weight"))
    return int(w) if w is not None else None


def weight(name):
    if name in _weight:
        return max(0, _weight[name])          # -1 = em cálculo (receita circular) -> 0, como no jogo
    w = own_weight(name)
    if w is not None:
        _weight[name] = w
        return w
    _weight[name] = -1
    total = n = 0
    r = FIRST_RECIPE.get(name)
    fc_out = forge_cat(name)
    if r:
        for ing, cnt in r["ing"]:
            fc_in = forge_cat(ing)
            if not fc_out or not fc_in or fc_out.lower() != fc_in.lower():
                continue
            if r["material_based"]:
                total += weight(ing) * cnt
            else:
                wi = weight(ing)
                total += wi * cnt
            n += 1
        total = total // (r["count"] if n > 1 else 1)
    _weight[name] = total
    return total


SCRAP_RECIPES = [r for r in RECIPES if r["wildcard"]]


def scrap_of(name):
    p = IR.props(name) if name in ITEM_EL else BR.props(name)
    if (p.get("NoScrapping") or "").lower() == "true":
        return None
    fc = forge_cat(name)
    if not fc:
        return None
    w = weight(name)
    for r in SCRAP_RECIPES:
        out = r["name"]
        if out == name or forge_cat(out) != fc:
            continue
        wo = weight(out)
        if wo and w >= wo:
            n = int(int(w // wo) * 0.75)
            return [out, max(1, n)]
    return None


# ------------------------------------------------------------------ ícones (mesma regra do build_data.py)
ICON_FILES = {f[:-4].lower(): f for f in os.listdir(ICONS) if f.lower().endswith(".png")} if os.path.isdir(ICONS) else {}
_icon_done = {}


def icon_for(icon_name, tint=None):
    if not icon_name:
        return None
    key = icon_name.lower()
    src = ICON_FILES.get(key)
    if not src:
        return None
    rgb = None
    t = (tint or "").strip().lstrip("#")
    if len(t) >= 6 and "," not in t:
        try:
            rgb = tuple(int(t[i:i + 2], 16) for i in (0, 2, 4))
        except ValueError:
            rgb = None
    if rgb == (255, 255, 255):
        rgb = None
    out = key + ("_%02x%02x%02x" % rgb if rgb else "") + ".webp"
    if out in _icon_done:
        return _icon_done[out]
    dst = os.path.join(OUT_IMG, out)
    if Image and not os.path.exists(dst):
        im = Image.open(os.path.join(ICONS, src)).convert("RGBA")
        if rgb:
            r, g, b, a = im.split()
            r = r.point(lambda x, k=rgb[0]: x * k // 255)
            g = g.point(lambda x, k=rgb[1]: x * k // 255)
            b = b.point(lambda x, k=rgb[2]: x * k // 255)
            im = Image.merge("RGBA", (r, g, b, a))
        im.save(dst, "WEBP", quality=85)
    _icon_done[out] = ICON_URL + out
    return _icon_done[out]


def block_icon(name):
    p = BR.props(name)
    return icon_for(p.get("CustomIcon") or name, p.get("CustomIconTint")) or icon_for(name)


def block_text(name):
    """nome oficial do bloco (ou do primeiro pai que tiver nome)"""
    n = name
    while n:
        t = tr(n)
        if t:
            return t
        n = BR.parent(n)
    return None


# ------------------------------------------------------------------ como cada drop sai (tags de coleta)
DEFAULT_TAGS = {"allHarvest", "oreWoodHarvest", "cropHarvest", "wildCropsHarvest", "allToolsHarvest", "butcherHarvest",
                "salvageHarvest", "lumberjackHarvest", "perkJunkMiner"}
TAG_SOURCE = {}   # tag de coleta que só vale com perk/livro -> nome do perk/livro
for pk in xml("progression.xml").iter("perk"):
    for pe in pk.iter("passive_effect"):
        if pe.get("name") != "HarvestCount" or (pe.get("operation") or "") != "base_set":
            continue
        for tg in (pe.get("tags") or "").split(","):
            tg = tg.strip()
            if tg and tg not in DEFAULT_TAGS and tg not in TAG_SOURCE:
                TAG_SOURCE[tg] = tr(pk.get("name_key") or "") or tr((pk.get("name") or "") + "Name")


def how_of(d):
    """salvage | salvageEnd | any | mine | destroy | perk:<tag> | None (não sai)"""
    ev = d.get("event")
    tags = {x.strip() for x in (d.get("tag") or "").split(",") if x.strip()}
    gated = [t for t in tags if t not in DEFAULT_TAGS]
    if gated:
        return ("perk:" + gated[0]) if TAG_SOURCE.get(gated[0]) else None
    if ev == "Harvest":
        if "salvageHarvest" in tags or (d.get("tool_category") == "Disassemble" and not tags):
            return "salvage"
        if "oreWoodHarvest" in tags or "lumberjackHarvest" in tags:
            return "mine"
        if "butcherHarvest" in tags:
            return None
        return "any"
    if ev == "Destroy":
        if "salvageHarvest" in tags or d.get("tool_category") == "Disassemble":
            return "salvageEnd"
        return "destroy"
    return None


def drop_list(block):
    out = []
    for d in BR.drops(block):
        name = d.get("name")
        if not name or name == block:
            continue
        cnt = rng(d.get("count"))
        if cnt[1] <= 0:
            continue
        how = how_of(d)
        if not how:
            continue
        x = {"id": name, "n": cnt, "how": how}
        p = num(d.get("prob"), 1)
        if p is not None and p < 1:
            x["p"] = p
        if "perkJunkMiner" in (d.get("tag") or ""):
            x["jm"] = 1
        out.append(x)
    return out


# ------------------------------------------------------------------ prefabs: contagem de blocos (mesmo formato do build_map.py)
def read_nim(path):
    b = open(path, "rb").read()
    _, cnt = struct.unpack_from("<ii", b, 0)
    o, out = 8, {}
    for _ in range(cnt):
        i, = struct.unpack_from("<i", b, o)
        o += 4
        n = b[o]
        o += 1
        out[i] = b[o:o + n].decode("utf-8", "replace")
        o += n
    return out


def prefab_blocks(base):
    if np is None or not (os.path.exists(base + ".tts") and os.path.exists(base + ".blocks.nim")):
        return Counter()
    names = read_nim(base + ".blocks.nim")
    t = open(base + ".tts", "rb").read()
    sx, sy, sz = np.frombuffer(t, "<u2", 3, 8)
    n = int(sx) * int(sy) * int(sz)
    raw = np.frombuffer(t, "<u4", n, 14) & 0xFFFF
    ids, counts = np.unique(raw, return_counts=True)
    return Counter({names.get(int(i), "?").split(":")[0]: int(c) for i, c in zip(ids, counts) if int(i)})


PLACEHOLDER = {}
for ph in xml("blockplaceholders.xml").findall("placeholder"):
    opts = [(b.get("name"), num(b.get("prob"), 1) or 1) for b in ph.findall("block")]
    tot = sum(p for _, p in opts) or 1
    share = defaultdict(float)
    for b, p in opts:
        share[b] += p / tot
    PLACEHOLDER[ph.get("name")] = dict(share)


def expand(counter):
    out = Counter()
    for b, c in counter.items():
        if b in PLACEHOLDER:
            for nb, s in PLACEHOLDER[b].items():
                out[nb] += c * s
        else:
            out[b] += c
    return out


# ------------------------------------------------------------------ 1) reciclagem
items_json = json.load(open(os.path.join(OUT_DATA, "items.json"), encoding="utf-8"))
SITE_ITEMS = {x["id"] for x in items_json}
scrap = {}
for it in items_json:
    s = scrap_of(it["id"]) if (it["id"] in ITEM_EL or it["id"] in BLOCK_EL) else None
    if s and s[0] in SITE_ITEMS:
        scrap[it["id"]] = s

# ------------------------------------------------------------------ biomas: blocos que nascem em cada um (biomes.xml)
BIOMES = {}
biome_names = {}
PLACEHOLDER_BIOMES = defaultdict(set)
for ph in xml("blockplaceholders.xml").findall("placeholder"):
    for b in ph.findall("block"):
        if b.get("biome"):
            PLACEHOLDER_BIOMES[b.get("name")].add(b.get("biome"))
block_biomes = defaultdict(set)
for bio in xml("biomes.xml").iter("biome"):
    bn = bio.get("name")
    if not bn or bn == "underwater":
        continue
    biome_names[bn] = tr("biome_" + bn) or {"pt": bn, "en": bn}
    for e in bio.iter():
        for attr in ("blockname", "name"):
            v = e.get(attr)
            if not v or (attr == "name" and e.tag != "decoration") or (e.tag == "decoration" and e.get("type") == "prefab"):
                continue
            for b in ([*PLACEHOLDER[v]] if v in PLACEHOLDER else [v]):
                if b in BLOCK_EL:
                    block_biomes[b].add(bn)


# ------------------------------------------------------------------ 2) objetos do mapa que dão sucata
map_pois = json.load(open(os.path.join(OUT_DATA, "map-pois.json"), encoding="utf-8"))["pois"]
POI_KIND = {}
for p in map_pois:
    POI_KIND.setdefault(p["id"], p["k"])
prefab_counts = {}
for pid in POI_KIND:
    c = expand(prefab_blocks(os.path.join(POIS, pid)))
    if c:
        prefab_counts[pid] = c
print("prefabs lidos:", len(prefab_counts))

groups = {}
for name, el in BLOCK_EL.items():
    drops = drop_list(name)
    if not any(d["how"] in ("salvage", "salvageEnd") for d in drops):
        continue
    txt = block_text(name)
    if not txt:
        continue
    sig = json.dumps(sorted((d["id"], d["how"], d["n"], d.get("p", 1)) for d in drops))
    key = (txt["en"], sig)
    g = groups.get(key)
    if not g:
        g = groups[key] = {"blocks": [], "name": txt, "drops": drops, "icon": None}
    g["blocks"].append(name)

salvage = []
# todos os POIs de cada objeto (para o filtro "Mostrar no mapa"): índice em where_pois + quantidade
where_pois = sorted(prefab_counts)
where_idx = {pid: i for i, pid in enumerate(where_pois)}
where_all = {}
used_ids = set()
for (en, _), g in groups.items():
    where = Counter()
    for pid, c in prefab_counts.items():
        n = sum(c.get(b, 0) for b in g["blocks"])
        if n >= 0.5:
            where[pid] += n
    kinds = Counter()
    for pid in where:
        kinds[POI_KIND[pid]] += 1
    drops = [d for d in g["drops"] if d["id"] in SITE_ITEMS]
    wild = sorted({bn for b in g["blocks"] for bn in block_biomes.get(b, ())})
    # só o que existe no mapa: em algum POI de Navezgane ou espalhado pela natureza (carros, postes...)
    if not drops or (not where and not wild):
        continue
    icon = next((i for i in (block_icon(b) for b in g["blocks"]) if i), "")
    used_ids.update(d["id"] for d in drops)
    entry = {
        "id": g["blocks"][0],
        "name_pt": g["name"]["pt"], "name_en": g["name"]["en"],
        "icon": icon,
        "drops": drops,
        "pois": len(where),
        "kinds": dict(kinds),
        "top": [[pid, round(n)] for pid, n in where.most_common(6)],
    }
    if wild:
        entry["wild"] = wild
    salvage.append(entry)
    if where:
        where_all[entry["id"]] = [g["name"]["pt"], g["name"]["en"], [[where_idx[pid], max(1, round(n))] for pid, n in where.most_common()]]
# mesmo nome com tabelas diferentes (variantes): mantém as duas, com o número de POIs para diferenciar
salvage.sort(key=lambda x: (-x["pois"], x["name_en"].lower()))

perk_names = {tag: src for tag, src in TAG_SOURCE.items() if src}

# ------------------------------------------------------------------ 3) recursos
# minérios em pedregulhos de superfície e outros blocos naturais: tudo que aparece em biomes.xml
natural = defaultdict(list)    # recurso -> fontes
for b, bios in block_biomes.items():
    txt = block_text(b)
    dl = drop_list(b)
    # objetos de desmontar (carros, postes...) ficam na página Sucatear o mapa
    if not txt or any(d["how"] in ("salvage", "salvageEnd") for d in dl):
        continue
    for d in dl:
        if d["how"] == "perk:bonusCropHarvest" or d["id"].startswith("resourceCrop"):
            continue
        if d["id"] in SITE_ITEMS and d["id"].startswith("resource") and (d["how"] in ("any", "mine", "destroy") or d["how"].startswith("perk:")):
            natural[d["id"]].append({"block": b, "name_pt": txt["pt"], "name_en": txt["en"], "icon": b,
                                     "biomes": sorted(bios), **{k: v for k, v in d.items() if k != "id"}})

# recursos: os que nascem na natureza, os que saem de objetos do mapa e os metais/cimento feitos na forja
# (munição e peças feitas na forja, como pontas de flecha, ficam de fora: são produtos, não recursos)
FORGE_BASIC = {"resourceForgedIron", "resourceForgedSteel", "resourceCement"}
salvage_res = Counter(d["id"] for s in salvage for d in {x["id"]: x for x in s["drops"]}.values())
res_ids = {x for x in set(natural) | set(salvage_res) | FORGE_BASIC if x.startswith("resource") and x in SITE_ITEMS}


def dedupe(srcs):
    """mesmo nome e mesma quantidade (variações de cor/modelo): fica um só, com os biomas somados"""
    out = {}
    for s in srcs:
        k = (s["name_en"], s["how"], tuple(s["n"]), s.get("p", 1))
        if k in out:
            out[k]["biomes"] = sorted(set(out[k]["biomes"]) | set(s["biomes"]))
        else:
            out[k] = dict(s)
    return list(out.values())
UNIT_NAME = {"iron": "unit_iron", "brass": "unit_brass", "lead": "unit_lead", "glass": "unit_glass", "stone": "unit_stone", "clay": "unit_clay"}
EMPTY = {}   # categoria -> (recurso que sai ao esvaziar a forja, unidades por recurso)
for r in RECIPES:
    # receitas de esvaziar a forja (as primeiras do recipes.xml): 1 unidade de ferro = 1 sucata de ferro...
    if "use_smelter" in r["tags"] and r["material_based"] and r["name"].startswith("resource") and len(r["ing"]) == 1:
        u, c = r["ing"][0]
        for cat, un in UNIT_NAME.items():
            if un == u:
                EMPTY.setdefault(cat, [r["name"], c])
resources = []
for rid in sorted(res_ids):
    fc = forge_cat(rid)
    srcs = sorted(dedupe(natural.get(rid, [])), key=lambda s: (s["how"].startswith("perk:"), -s["n"][1] * s.get("p", 1), s["name_en"]))
    resources.append({
        "id": rid,
        "forge": fc if fc in UNIT_NAME else None,
        "w": weight(rid),
        "src": [{**s, "icon": block_icon(s["icon"]) or ""} for s in srcs[:10]],   # ícone só dos que ficam
        "salvage": salvage_res.get(rid, 0),
    })

meta = {
    "biomes": biome_names,
    "forge": {cat: {"empty": EMPTY.get(cat), "unit": UNIT_NAME[cat]} for cat in UNIT_NAME},
    "perks": perk_names,
}


def dump(name, data):
    path = os.path.join(OUT_DATA, name + ".json")
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    print("%-12s %6d  (%d KB)" % (name, len(data), os.path.getsize(path) // 1024))


dump("scrap", scrap)
dump("salvage-where", {"pois": where_pois, "o": where_all})
dump("salvage", {"meta": meta, "objects": salvage})
dump("resources", {"meta": meta, "list": resources})
print("ícones novos:", len(_icon_done))
