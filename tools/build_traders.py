# Comerciantes e missões (assets/data/traders.json) para a página "Comerciantes e missões".
#
# Uso: python tools/build_traders.py ["C:\...\7 Days To Die"]
# Lê Data/Config/traders.xml, npc.xml, quests.xml, loot.xml, items.xml, blocks.xml, progression.xml e
# Localization.csv. Nomes e ícones dos itens vêm de assets/data/items.json (tools/build_data.py); o que não
# está lá usa o nome do Localization.csv e o ícone de Data/ItemIcons. Posição dos traders: assets/data/map-pois.json.
#
# Regras confirmadas no código do jogo (Assembly-CSharp):
#  - tier de missões: cada missão concluída dá pontos = tier da missão; o tier N termina com N x 10 pontos
#    (Quest.QuestsPerTier = 10, QuestJournal.GetCurrentFactionTier); max_quest_tier vem do quests.xml.
#  - recompensas: o jogo mostra reward_choices_count opções e o jogador escolhe 1 (QuestRewardChoiceCount, base 1).
import csv
import json
import math
import os
import re
import sys
import xml.etree.ElementTree as ET

DEFAULT_GAME = r"C:\Program Files (x86)\Steam\steamapps\common\7 Days To Die"
GAME = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_GAME
CONFIG = os.path.join(GAME, "Data", "Config")
ICONS = os.path.join(GAME, "Data", "ItemIcons")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "assets", "data")
IMG = os.path.join(ROOT, "assets", "img", "game")


def xml(name):
    return ET.parse(os.path.join(CONFIG, name)).getroot()


def num(v):
    try:
        f = float(v)
        return int(f) if f.is_integer() else round(f, 3)
    except (TypeError, ValueError):
        return None


def rng(v):
    """'4,8' -> [4, 8]; '8' -> [8, 8]; vazio -> None"""
    if not v:
        return None
    p = [num(x) for x in v.split(",") if x.strip()]
    p = [x for x in p if x is not None]
    return [p[0], p[-1]] if p else None


def load(name):
    with open(os.path.join(DATA, name + ".json"), encoding="utf-8") as f:
        return json.load(f)


COLOR = re.compile(r"\[(?:[0-9a-fA-F]{6}|-)\]")
LOC = {}
with open(os.path.join(CONFIG, "Localization.csv"), encoding="utf-8") as f:
    for row in csv.DictReader(f):
        LOC[row["Key"]] = row


def tr(key):
    r = LOC.get(key or "")
    if not r or not r.get("english"):
        return None
    clean = lambda s: COLOR.sub("", (s or "").replace("\\n", "\n")).strip()
    en = clean(r["english"])
    return {"pt": clean(r.get("brazilian")) or en, "en": en}


ITEMS = {i["id"]: i for i in load("items")}
ICON_FILES = {f.lower(): f for f in os.listdir(ICONS)} if os.path.isdir(ICONS) else {}

# propriedades de itens e blocos (com Extends), para nome/ícone de quem não está em items.json
ELS = {}
for fname, tag in (("items.xml", "item"), ("blocks.xml", "block")):
    for e in xml(fname).iter(tag):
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


EXTRA = {}


def ensure_item(name):
    """True se o item existe (em items.json ou criado aqui a partir do jogo)."""
    if name in ITEMS or name in EXTRA:
        return True
    if name not in ELS:
        return False
    t = tr(name) or tr(prop(name, "DescriptionKey") or "")
    if not t:
        return False
    e = {"id": name, "name_pt": t["pt"], "name_en": t["en"]}
    d = tr(name + "Desc")
    if d:
        e["desc_pt"], e["desc_en"] = d["pt"], d["en"]
    icon = prop(name, "CustomIcon") or name
    src = ICON_FILES.get(icon.lower() + ".png")
    if src:
        out = icon.lower() + ".webp"
        dst = os.path.join(IMG, out)
        if not os.path.exists(dst):
            from PIL import Image
            Image.open(os.path.join(ICONS, src)).convert("RGBA").save(dst, "WEBP", quality=85)
        e["icon"] = "assets/img/game/" + out
    EXTRA[name] = e
    return True


# ------------------------------------------------------------------ estágio do comerciante de cada item
traders_root = xml("traders.xml")
TEMPLATES = {}
for t in traders_root.iter("traderstage_template"):
    rows = []
    for en in t.findall("entry"):
        lo, hi, q = num(en.get("min")), num(en.get("max")), num(en.get("quality"))
        if lo is None or lo >= 999999:
            continue
        rows.append({"q": q or 0, "min": lo, **({"max": hi} if hi and hi < 999999 else {})})
    TEMPLATES[t.get("name")] = rows


def stage_of(name):
    """nome do modelo de estágio (as faixas ficam uma vez só em "stageTemplates")"""
    tpl = prop(name, "TraderStageTemplate")
    return tpl if tpl and TEMPLATES.get(tpl) else None


# ------------------------------------------------------------------ grupos de itens dos comerciantes
GROUP_EL = {g.get("name"): g for g in traders_root.iter("trader_item_group")}
GROUPS = {}


def trader_group(name, seen=()):
    if name in GROUPS:
        return GROUPS[name]
    g = GROUP_EL.get(name)
    if g is None or name in seen:
        return None
    out = []
    for it in g.findall("item"):
        if it.get("group"):
            sub = trader_group(it.get("group"), seen + (name,))
            if sub:
                for x in sub:
                    if x["id"] not in [y["id"] for y in out]:
                        out.append(x)
            continue
        n = it.get("name")
        if not n or not ensure_item(n):
            continue
        e = {"id": n}
        q = rng(it.get("quality"))
        if q:
            e["q"] = q
        c = rng(it.get("count"))
        if c and c != [1, 1]:
            e["n"] = c
        st = stage_of(n)
        if st:
            e["stage"] = st
        if e["id"] not in [y["id"] for y in out]:
            out.append(e)
    GROUPS[name] = out
    return out


def stock_list(el):
    out = []
    for it in el.findall("item"):
        e = {}
        if it.get("group"):
            if not trader_group(it.get("group")):
                continue
            e["group"] = it.get("group")
        elif it.get("name") and ensure_item(it.get("name")):
            e["item"] = it.get("name")
            st = stage_of(it.get("name"))
            if st:
                e["stage"] = st
        else:
            continue
        c = rng(it.get("count"))
        if c:
            e["n"] = c
        if it.get("unique_only") == "true":
            e["unique"] = True
        out.append(e)
    return out


# ------------------------------------------------------------------ comerciantes (npc.xml + traders.xml + mapa)
INFO = {t.get("id"): t for t in traders_root.findall("trader_info")}
pois = load("map-pois")
TOWNS = pois.get("towns", [])
POI_BY_ID = {p["id"]: p for p in pois.get("pois", []) if p.get("k") == "trader"}


def nearest_town(x, z):
    best = None
    for tw in TOWNS:
        d = math.hypot(tw["x"] - x, tw["z"] - z)
        if best is None or d < best[0]:
            best = (d, tw)
    return best


# bioma de cada lugar onde o comerciante foi colocado (Data/Worlds/Navezgane/prefabs.xml + biomes.png),
# contando os pixels do bioma em toda a área do prédio. Cores de biomes.png iguais às de tools/build_map.py.
WORLD = os.path.join(GAME, "Data", "Worlds", "Navezgane")
WORLD_SIZE, HALF = 6144, 3072
BIOME_COLORS = {(0, 64, 0): "pine_forest", (186, 0, 255): "burnt_forest", (255, 228, 119): "desert",
                (255, 255, 255): "snow", (255, 168, 0): "wasteland"}
BIOME_NAMES = {k: (tr("biome_" + k) or {"pt": k, "en": k}) for k in BIOME_COLORS.values()}
PLACES = {}
try:
    from PIL import Image
    _bio = Image.open(os.path.join(WORLD, "biomes.png")).convert("RGB")
    _bw, _bh = _bio.size
    for d in ET.parse(os.path.join(WORLD, "prefabs.xml")).getroot().findall("decoration"):
        name = (d.get("name") or "").lower()
        if not name.startswith("trader_"):
            continue
        pf = os.path.join(GAME, "Data", "Prefabs", "POIs", name + ".xml")
        size = [60, 0, 60]
        if os.path.exists(pf):
            for pr in ET.parse(pf).getroot().iter("property"):
                if pr.get("name") == "PrefabSize":
                    size = [int(float(v)) for v in pr.get("value").split(",")]
        x, _, z = [float(v) for v in d.get("position").split(",")]
        rot = int(d.get("rotation") or 0)
        sx, sz = (size[0], size[2]) if rot % 2 == 0 else (size[2], size[0])
        cnt = {}
        for wx in range(int(x), int(x + sx), 2):
            for wz in range(int(z), int(z + sz), 2):
                px = min(_bw - 1, max(0, int((wx + HALF) * _bw / WORLD_SIZE)))
                py = min(_bh - 1, max(0, int((HALF - wz) * _bh / WORLD_SIZE)))
                b = BIOME_COLORS.get(_bio.getpixel((px, py)))
                if b:
                    cnt[b] = cnt.get(b, 0) + 1
        place = {"x": round(x + sx / 2), "z": round(z + sz / 2)}
        if cnt:
            total = sum(cnt.values())
            order = sorted(cnt, key=lambda k: -cnt[k])
            place["bio"] = order[0]
            others = [k for k in order[1:] if cnt[k] / total >= 0.1]   # outro bioma em 10% ou mais do terreno
            if others:
                place["bioAlso"] = others
        PLACES.setdefault(name, []).append(place)
except (ImportError, OSError, ET.ParseError) as err:
    print("aviso: sem bioma dos comerciantes (%s)" % err)


def trader_entry(info):
    e = {"traderId": num(info.get("id"))}
    for k, src in (("reset", "reset_interval"), ("open", "open_time"), ("close", "close_time")):
        if info.get(src):
            e[k] = num(info.get(src)) if k == "reset" else info.get(src)
    if info.get("override_buy_markup"):
        e["markup"] = num(info.get("override_buy_markup"))
    if info.get("allow_sell") == "false":
        e["noSell"] = True
    lists = info.findall("trader_items")
    e["stock"] = [stock_list(l) for l in lists]
    tiers = []
    for ti in info.findall("tier_items"):
        tiers.append({"level": num(ti.get("level")), "items": stock_list(ti)})
    if tiers:
        e["tierItems"] = tiers
    return e


traders = []
for npc in xml("npc.xml").findall("npc_info"):
    tid = npc.get("trader_id")
    ql = npc.get("quest_list") or ""
    if not ql.startswith("trader_") or tid not in INFO:
        continue   # sem o comerciante de teste e o drone
    name = tr(npc.get("localization_id")) or tr(npc.get("name_key")) or {"pt": npc.get("name"), "en": npc.get("name")}
    t = {"id": npc.get("id"), "name_pt": name["pt"], "name_en": name["en"], "stance": npc.get("stance"),
         "questList": ql, **trader_entry(INFO[tid])}
    poi_id = (npc.get("voice_set") or "").lower()   # trader_joel, trader_jen...
    p = POI_BY_ID.get(poi_id)
    if p:
        t["map"] = {"poi": p["id"], "name": p["name_en"], "x": p["x"], "z": p["z"]}
        nt = nearest_town(p["x"], p["z"])
        if nt and nt[0] < 1200:
            t["map"]["town"] = nt[1]["name_en"]
            t["map"]["townDist"] = round(nt[0])
    places = []
    for pl in PLACES.get(poi_id, []):
        nt = nearest_town(pl["x"], pl["z"])
        if nt and nt[0] < 1200:
            pl = dict(pl, town=nt[1]["name_en"], townDist=round(nt[0]))
        places.append(pl)
    if places:
        t["places"] = places
    traders.append(t)

# máquinas de venda (comida e bebida): ids com itens e sem NPC
vending = []
for tid, info in INFO.items():
    if any(x["traderId"] == num(tid) for x in traders):
        continue
    if not info.findall("trader_items") or tid == "9":
        continue
    v = trader_entry(info)
    vending.append(v)

# ------------------------------------------------------------------ o que o comerciante NÃO compra
not_sellable = sorted(n for n in ITEMS if (prop(n, "SellableToTrader") or "").lower() == "false")

# ------------------------------------------------------------------ perks que mexem com comércio e missões
PERK_FX = {}
for pk in xml("progression.xml").iter("perk"):
    for pe in pk.iter("passive_effect"):
        n = pe.get("name")
        if n in ("BarteringBuying", "BarteringSelling", "QuestRewardChoiceCount", "QuestBonusItemReward"):
            PERK_FX.setdefault(n, []).append({"perk": pk.get("name"), "level": pe.get("level"), "value": pe.get("value"),
                                              "op": pe.get("operation")})
perk_names = {}
for a in load("perks"):
    for s in a["skills"]:
        for p in s["perks"]:
            perk_names[p["id"]] = {"name_pt": p["name_pt"], "name_en": p["name_en"]}
for v in PERK_FX.values():
    for x in v:
        x.update(perk_names.get(x["perk"], {}))

# ------------------------------------------------------------------ missões
qroot = xml("quests.xml")
QUEST_EL = {q.get("id"): q for q in qroot.findall("quest")}
loot_root = xml("loot.xml")
LOOT_EL = {g.get("name"): g for g in loot_root.iter("lootgroup")}
LOOT = {}


def loot_items(name, seen=()):
    if name in LOOT:
        return LOOT[name]
    g = LOOT_EL.get(name)
    if g is None or name in seen:
        return []
    out = []
    for it in g.findall("item"):
        if it.get("group"):
            for x in loot_items(it.get("group"), seen + (name,)):
                if x["id"] not in [y["id"] for y in out]:
                    out.append(x)
        elif it.get("name") and ensure_item(it.get("name")):
            e = {"id": it.get("name")}
            c = rng(it.get("count"))
            if c and c != [1, 1]:
                e["n"] = c
            if e["id"] not in [y["id"] for y in out]:
                out.append(e)
    LOOT[name] = out
    return out


def qprops(q):
    """propriedades da missão, já com as variáveis do template trocadas"""
    base = QUEST_EL.get(q.get("template")) if q.get("template") else None
    vars_ = {v.get("name"): v.get("value") for v in q.findall("variable")}
    props = {}
    for src in ([base] if base is not None else []) + [q]:
        for p in src.findall("property"):
            val = p.get("value")
            if p.get("param1") and p.get("param1") in vars_:
                val = vars_[p.get("param1")]
            props[p.get("name")] = val
    return props, vars_, base


def quest_kind(qid):
    for k in ("nexttrader", "buried_supplies", "clear_infested", "fetch_clear", "restore_power", "fetch", "clear"):
        if k in qid:
            return k
    return "other"


def rewards_of(q, base):
    src = q if q.findall("reward") else base
    out = []
    for r in (src.findall("reward") if src is not None else []):
        e = {"type": r.get("type")}
        if r.get("value"):
            e["value"] = num(r.get("value"))
        if r.get("ischosen") == "true":
            e["chosen"] = True
        if r.get("isfixed") == "true":
            e["fixed"] = True
        if r.get("type") == "LootItem":
            # um dos grupos é sorteado; os itens de cada grupo ficam uma vez só em "lootGroups"
            e["groups"] = [g for g in (r.get("id") or "").split(",") if loot_items(g)]
            if not e["groups"]:
                continue
        elif r.get("type") == "Item":
            if not ensure_item(r.get("id")):
                continue
            e["item"] = r.get("id")
        elif r.get("type") == "Quest":
            e["quest"] = r.get("id")
        out.append(e)
    return out


def quest_entry(qid):
    q = QUEST_EL.get(qid)
    if q is None:
        return None
    props, vars_, base = qprops(q)
    e = {"id": qid, "kind": quest_kind(qid), "tier": num(props.get("difficulty_tier")) or 0}
    for k, key in (("name", "name_key"), ("subtitle", "subtitle_key"), ("desc", "description_key")):
        t = tr(props.get(key))
        if t:
            e[k + "_pt"], e[k + "_en"] = t["pt"], t["en"]
    if props.get("reward_choices_count"):
        e["options"] = num(props.get("reward_choices_count"))
    if props.get("biome_filter_type"):
        e["biome"] = props.get("biome_filter_type")
    if (props.get("repeatable") or "").lower() == "true":
        e["repeatable"] = True
    if props.get("add_to_tier_complete") == "false":
        e["noTierPoints"] = True
    for k in ("spawn_multiplier", "gamestage_bonus", "poi_tier"):
        if vars_.get(k):
            e[k] = num(vars_[k])
    if e["kind"] == "other" and "tiercomplete" in (props.get("extra_tags") or ""):
        e["kind"] = "tiercomplete"
    e["rewards"] = rewards_of(q, base)
    return e


lists = {}
for ql in qroot.findall("quest_list"):
    if ql.get("id", "").startswith("trader_"):
        lists[ql.get("id")] = [x.get("id") for x in ql.findall("quest")]
quest_ids = []
for ids in lists.values():
    for i in ids:
        if i not in quest_ids:
            quest_ids.append(i)
tier_rewards = []
for tr_el in qroot.iter("quest_tier_reward"):
    for r in tr_el.findall("reward"):
        if r.get("type") == "Quest":
            tier_rewards.append({"tier": num(tr_el.get("tier")), "quest": r.get("id")})
            if r.get("id") not in quest_ids:
                quest_ids.append(r.get("id"))
quests = [q for q in (quest_entry(i) for i in quest_ids) if q]

max_tier = num(qroot.get("max_quest_tier")) or 5
QUESTS_PER_TIER = 10   # Quest.QuestsPerTier no código do jogo
tiers = []
total = 0
for n in range(1, max_tier + 1):
    total += n * QUESTS_PER_TIER
    tiers.append({"tier": n, "points": n * QUESTS_PER_TIER, "total": total})

out = {
    "globals": {
        "buyMarkup": num(traders_root.get("buy_markup")),
        "sellMarkdown": num(traders_root.get("sell_markdown")),
        "qualityMod": rng(traders_root.get("quality_mod")),
        "questTierMod": [num(x) for x in (traders_root.get("quest_tier_mod") or "").split(",") if x],
        "currency": traders_root.get("currency_item"),
        "maxQuestTier": max_tier,
        "questsPerTier": QUESTS_PER_TIER,
    },
    "traders": traders,
    "vending": vending,
    "groups": GROUPS,
    "stageTemplates": TEMPLATES,
    "lootGroups": LOOT,
    "notSellable": not_sellable,
    "perks": PERK_FX,
    "questLists": lists,
    "quests": quests,
    "tierRewards": tier_rewards,
    "tiers": tiers,
    "extraItems": list(EXTRA.values()),
}
out["biomes"] = BIOME_NAMES
ensure_item(out["globals"]["currency"] or "casinoCoin")
out["extraItems"] = list(EXTRA.values())

path = os.path.join(DATA, "traders.json")
with open(path, "w", encoding="utf-8") as f:
    json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
print("traders.json: %d comerciantes, %d máquinas, %d grupos, %d missões, %d itens extras (%d KB)" % (
    len(traders), len(vending), len(GROUPS), len(quests), len(EXTRA), os.path.getsize(path) // 1024))
