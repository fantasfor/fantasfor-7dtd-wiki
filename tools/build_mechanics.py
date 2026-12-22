# Gera assets/data/mechanics.json para as páginas de mecânicas (Eletricidade e armadilhas, Agricultura,
# Clima e temperatura, Veículos) e os números de loot stage usados na calculadora da página Horda.
#   python tools/build_mechanics.py                      (usa a pasta padrão da Steam)
#   python tools/build_mechanics.py "D:\SteamLibrary\steamapps\common\7 Days To Die"
# Lê só arquivos do jogo: Data/Config/blocks.xml, biomes.xml, buffs.xml, items.xml, progression.xml, vehicles.xml,
# entityclasses.xml, loot.xml e Localization.csv (nomes e descrições oficiais em PT-BR e EN).
import csv
import json
import os
import re
import sys
import xml.etree.ElementTree as ET

DEFAULT_GAME = r"C:\Program Files (x86)\Steam\steamapps\common\7 Days To Die"
GAME = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_GAME
CONFIG = os.path.join(GAME, "Data", "Config")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "assets", "data", "mechanics.json")


def xml(name):
    return ET.parse(os.path.join(CONFIG, name)).getroot()


LOC = {}
with open(os.path.join(CONFIG, "Localization.csv"), encoding="utf-8") as f:
    for row in csv.DictReader(f):
        LOC[row["Key"]] = row
COLOR_TAG = re.compile(r"\[(?:[0-9a-fA-F]{6}|-)\]")


def tr(key):
    r = LOC.get(key)
    if not r or not r.get("english"):
        return None
    clean = lambda s: COLOR_TAG.sub("", (s or "").replace("\\n", "\n")).strip()
    en = clean(r["english"])
    return {"pt": clean(r.get("brazilian")) or en, "en": en}


def num(v, d=None):
    try:
        f = float(v)
        return int(f) if f.is_integer() else f
    except (TypeError, ValueError):
        return d


# ------------------------------------------------------------------ blocos (com herança "Extends")
BLOCKS = {b.get("name"): b for b in xml("blocks.xml").findall("block")}


def bprops(name, seen=None):
    """propriedades do bloco já com as herdadas; as classes (<property class=X>) viram 'X.chave'"""
    b = BLOCKS.get(name)
    if b is None:
        return {}
    seen = seen or set()
    out = {}
    ext = next((p for p in b.findall("property") if p.get("name") == "Extends"), None)
    if ext is not None and ext.get("value") not in seen:
        seen.add(name)
        out.update(bprops(ext.get("value"), seen))
        for k in (ext.get("param1") or "").split(","):
            out.pop(k.strip(), None)
    def walk(node, prefix):
        for p in node.findall("property"):
            if p.get("class"):
                walk(p, p.get("class"))
            elif p.get("name"):
                out[f"{prefix}.{p.get('name')}" if prefix else p.get("name")] = p.get("value")
                if prefix:
                    out.setdefault(p.get("name"), p.get("value"))
    walk(b, "")
    return out


def drops(name, event):
    b = BLOCKS.get(name)
    return [] if b is None else [d.attrib for d in b.findall("drop") if d.get("event") == event]


# ------------------------------------------------------------------ eletricidade e armadilhas
SOURCES = ["generatorbank", "batterybank", "solarbank"]
CONSUMERS = ["electricwirerelay", "switch", "pressureplate", "pressureplateLong", "tripwirepost", "electrictimerrelay",
             "motionsensor", "speaker", "industrialLight01_player", "ceilingLight07_player"]
TRAPS = ["electricfencepost", "bladeTrap", "dartTrap", "autoTurret", "trapSpikesWoodDmg0", "trapSpikesIronDmg0"]


def power_block(bid):
    p = bprops(bid)
    o = {"id": bid, "class": p.get("Class"), "name": tr(bid)}
    for k_src, k_out in [("RequiredPower", "power"), ("MaxPower", "maxPower"), ("OutputPerStack", "perSlot"),
                         ("SlotItem", "slot"), ("MaxFuel", "maxFuel"), ("OutputPerFuel", "perFuel"),
                         ("MaxDamage", "hp"), ("Damage", "damage"), ("EntityDamage", "damage"),
                         ("MaxDistance", "range"), ("AmmoItem", "ammo"), ("BurstRoundCount", "burst"),
                         ("BurstFireRate", "fireRate"), ("Buff", "buff"), ("DamageReceived", "selfDamage")]:
        if p.get(k_src) is not None and k_out not in o:
            v = p[k_src]
            o[k_out] = num(v, v.split("+")[0] if isinstance(v, str) else v)
    if p.get("CustomIcon"):
        o["icon"] = p["CustomIcon"]
    return o


power = {
    "sources": [power_block(b) for b in SOURCES],
    "consumers": [power_block(b) for b in CONSUMERS],
    "traps": [power_block(b) for b in TRAPS],
}
# dano do dardo (munição da armadilha de dardos)
ITEMS = {i.get("name"): i for i in xml("items.xml").findall("item")}


def iprops(name, seen=None):
    it = ITEMS.get(name)
    if it is None:
        return {}
    out = {}
    ext = next((p for p in it.findall("property") if p.get("name") == "Extends"), None)
    if ext is not None and (seen is None or ext.get("value") not in seen):
        out.update(iprops(ext.get("value"), (seen or set()) | {name}))
    for p in it.iter("property"):
        if p.get("name") and p.get("value") is not None:
            out[p.get("name")] = p.get("value")
    for pe in it.iter("passive_effect"):
        out[f"pe.{pe.get('name')}"] = pe.get("value")
    return out


dart = iprops("ammoDartIron")
for t in power["traps"]:
    if t["id"] == "dartTrap":
        t["damage"] = num(dart.get("pe.EntityDamage") or dart.get("EntityDamage"))
    p = bprops(t["id"])
    if t["id"].startswith("trapSpikes"):
        # espinhos: dano por contato e vida do bloco
        t["damage"] = num(p.get("Damage") or p.get("DamageEntity"))
        t["hp"] = num(p.get("MaxDamage"))

# ------------------------------------------------------------------ agricultura
growing = bprops("cropsGrowingMaster")
crops = []
for name in BLOCKS:
    if not re.fullmatch(r"planted\w+1", name):
        continue
    p = bprops(name)
    if p.get("CreativeMode") != "Player" or "PlantGrowing.Next" not in p:
        continue
    chain, cur, rate_total = [], name, 0.0
    while cur and cur in BLOCKS and len(chain) < 6:
        cp = bprops(cur)
        chain.append(cur)
        if cp.get("Class") != "PlantGrowing" and "PlantGrowing.GrowthRate" not in cp:
            break
        rate_total += float(cp.get("PlantGrowing.GrowthRate") or 0)
        cur = cp.get("PlantGrowing.Next")
    final = chain[-1]
    # a versão "Player" da colheita herda as gotas da versão do mapa
    base_final = final
    while base_final in BLOCKS and not drops(base_final, "Harvest"):
        base_final = bprops(base_final).get("Extends") or ""
        if not base_final:
            break
    hv = drops(base_final, "Harvest") if base_final else []
    harvest = {}
    for d in hv:
        tag = d.get("tag", "")
        harvest.setdefault(d.get("name"), {})[tag] = {"count": num(d.get("count")), "prob": num(d.get("prob"), 1)}
    if not any("cropHarvest" in v for v in harvest.values()):
        continue  # grama decorativa e afins: não é plantação de colher
    crops.append({
        "seed": name, "stages": len(chain), "growthMinutes": num(round(rate_total, 1)),
        "fertile": num(p.get("PlantGrowing.FertileLevel")),
        "harvest": [{"id": k, **v} for k, v in harvest.items()],
        "unlockedBy": p.get("UnlockedBy"),
    })
crops.sort(key=lambda c: c["seed"])

# perk Viver da Terra (Living Off The Land) e armadura de Fazendeiro
lotl = None
for perk in xml("progression.xml").iter("perk"):
    if perk.get("name") == "perkLivingOffTheLand":
        lotl = {"id": "perkLivingOffTheLand", "max": num(perk.get("max_level")), "name": tr(perk.get("name_key"))}
farmer_roll = []
farmer = ITEMS.get("armorFarmerOutfit")
if farmer is not None:
    for eg in farmer.findall("effect_group"):
        tier = next((r.get("value") for r in eg.findall("requirement") if r.get("name") == "RequirementItemTier"), None)
        bonus = [pe for pe in eg.findall("passive_effect") if pe.get("tags") == "farmerBonusHarvest"]
        if tier and bonus:
            roll = next((r.get("value") for r in eg.findall("requirement") if r.get("name") == "RandomRoll"), "100")
            farmer_roll.append([num(tier), num(roll)])

farm = {
    "growthRate": num(growing.get("PlantGrowing.GrowthRate")),
    "fertileLevel": num(growing.get("PlantGrowing.FertileLevel")),
    "crops": crops,
    "perk": lotl,
    "farmerArmor": farmer_roll,
}

# ------------------------------------------------------------------ clima, tempestades e temperatura
BIOMES = ["pine_forest", "burnt_forest", "desert", "snow", "wasteland"]
HAZARD = {"burnt_forest": "Burnt", "desert": "Desert", "snow": "Snow", "wasteland": "Wasteland"}
biomes = []
for b in xml("biomes.xml").iter("biome"):
    bid = b.get("name")
    if bid not in BIOMES:
        continue
    weathers = []
    storm = {}
    for w in b.findall("weather"):
        name = w.get("name")
        t = w.find("Temperature")
        rng = [num(x) for x in (t.get("range") or "").split(",")] if t is not None and t.get("range") else None
        if name == "storm":
            storm = {"duration": num(w.get("duration")), "delay": [num(x) for x in (w.get("delay") or "").split(",") if x], "temp": rng}
        elif name == "stormbuild":
            storm["build"] = num(w.get("duration"))
        elif num(w.get("prob"), 0) and not name.startswith("twitch"):
            weathers.append({"id": name, "prob": num(w.get("prob")), "temp": rng})
    biomes.append({
        "id": bid,
        "name": tr(f"biome_{bid}") or tr(bid),
        "lootMod": num(b.get("lootstage_modifier")), "lootBonus": num(b.get("lootstage_bonus")),
        "gsMod": num(b.get("gamestage_modifier")), "gsBonus": num(b.get("gamestage_bonus")),
        "difficulty": num(b.get("difficulty")),
        "weathers": weathers, "storm": storm,
        "stormName": tr(f"buff{HAZARD[bid]}_StormName") if bid in HAZARD else None,
        "stormDesc": tr(f"buff{HAZARD[bid]}_Storm_Stage02Desc") if bid in HAZARD else None,
    })
biomes.sort(key=lambda x: BIOMES.index(x["id"]))

# limites de temperatura do corpo (buffStatusCheck em buffs.xml) e efeitos de cada estado
BUFFS = {x.get("name"): x for x in xml("buffs.xml").findall("buff")}
thresholds = {}
for b in BUFFS.values():
    for te in b.iter("triggered_effect"):
        if te.get("action") == "AddOrRemoveBuff" and te.get("buff") in ("buffElementHot", "buffElementSweltering", "buffElementCold", "buffElementFreezing"):
            for r in te.findall("requirement"):
                if r.get("cvar") == "_coretemp":
                    thresholds.setdefault(te.get("buff"), []).append([r.get("operation"), num(r.get("value"))])


def buff_info(name):
    b = BUFFS.get(name)
    eff = {}
    if b is not None:
        for pe in b.iter("passive_effect"):
            n = pe.get("name")
            if n in ("WalkSpeed", "RunSpeed", "ReloadSpeedMultiplier", "JumpStrength", "FoodChangeOT", "WaterLossPerStaminaPointGained", "FoodLossPerStaminaPointGained", "WaterChangeOT"):
                v = num(pe.get("value"))
                eff[n] = -v if pe.get("operation") == "perc_subtract" else v
    return {"id": name, "name": tr(f"{name}Name"), "desc": tr(f"{name}Desc"), "effects": eff, "when": thresholds.get(name, [])}


temperature = [buff_info(n) for n in ("buffElementHot", "buffElementSweltering", "buffElementCold", "buffElementFreezing", "buffElementWet")]

# ------------------------------------------------------------------ veículos
ENT = {e.get("name"): e for e in xml("entityclasses.xml").findall("entity_class")}


def eprops(name, seen=None):
    e = ENT.get(name)
    if e is None:
        return {}
    out = {}
    ext = e.get("extends")
    if ext and ext != name:
        out.update(eprops(ext))
    for p in e.findall("property"):
        if p.get("name"):
            out[p.get("name")] = p.get("value")
    return out


LOOT = {}
for lc in xml("loot.xml").iter("lootcontainer"):
    LOOT[lc.get("name")] = lc.get("size")
vehicles = []
for v in xml("vehicles.xml").findall("vehicle"):
    vid = v.get("name")
    if vid not in ("vehicleBicycle", "vehicleMinibike", "vehicleMotorcycle", "vehicleTruck4x4", "vehicleGyrocopter"):
        continue
    top = {p.get("name"): p.get("value") for p in v.findall("property") if p.get("name")}
    cls = {p.get("class"): {q.get("name"): q.get("value") for q in p.findall("property")} for p in v.findall("property") if p.get("class")}
    vel = [num(x.strip()) for x in (top.get("velocityMax_turbo") or "").split(",") if x.strip()]
    ep = eprops(vid)
    size = LOOT.get(ep.get("LootList") or vid)
    ip = iprops(top.get("recipeName") or "")
    vehicles.append({
        "id": vid,
        "item": top.get("recipeName"),
        "speed": vel[0] if vel else None, "turbo": vel[2] if len(vel) > 2 else None,
        "fuel": num((cls.get("fuelTank") or {}).get("capacity")),
        "kmPerL": num((cls.get("engine") or {}).get("fuelKmPerL") or top.get("fuelKmPerL")),
        "seats": sum(1 for k in cls if re.fullmatch(r"seat\d+", k or "")),
        "storage": [num(x) for x in size.split(",")] if size else None,
        "hp": num(ip.get("pe.DegradationMax")),
        "modSlots": num(ip.get("pe.ModSlots")),
        "hop": "hopForce" in top,
        "fly": vid == "vehicleGyrocopter",
        "usesGas": "usesGas" in (ep.get("Tags") or ""),
    })
VORDER = ["vehicleBicycle", "vehicleMinibike", "vehicleMotorcycle", "vehicleTruck4x4", "vehicleGyrocopter"]
vehicles.sort(key=lambda x: VORDER.index(x["id"]))

# ------------------------------------------------------------------ loot stage (calculadora da página Horda)
LOOT_BLOCKS = ["cntWallSafeInsecure", "cntGunSafeInsecure", "cntLootChestHeroInsecure", "cntHardenedChestInsecure"]
loot_bonus = []
for bid in LOOT_BLOCKS:
    p = bprops(bid)
    if p.get("LootStageMod") or p.get("LootStageBonus"):
        loot_bonus.append({"id": bid, "name": tr(bid), "mod": num(p.get("LootStageMod"), 0), "bonus": num(p.get("LootStageBonus"), 0)})


def perc_bonus(buff_name):
    """bônus 'perc_add' de LootStage de um buff, por grupo de efeito"""
    b = BUFFS.get(buff_name)
    vals = []
    if b is not None:
        for pe in b.iter("passive_effect"):
            if pe.get("name") == "LootStage":
                vals.append([pe.get("operation"), num(pe.get("value"))])
    return vals


lootstage = {
    "formula": "floor((Level x (1 + biome mod + container mod) + biome bonus + container bonus) x (1 + bonus %) + flat bonus)",
    "containers": loot_bonus,
    "scavengerSet": [v for op, v in perc_bonus("buffScavengerSetBonus") if op == "perc_add"],
    "eyeKandy": perc_bonus("buffDrugEyeKandy"),
    "names": {"scavenger": tr("buffScavengerSetBonusName"), "eyeKandy": tr("drugEyeKandy")},
}

out = {
    "source": "blocks.xml, biomes.xml, buffs.xml, items.xml, progression.xml, vehicles.xml, entityclasses.xml, loot.xml, Localization.csv",
    "power": power, "farm": farm, "biomes": biomes, "temperature": temperature,
    "vehicles": vehicles, "lootstage": lootstage,
}
with open(OUT, "w", encoding="utf-8") as f:
    json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
print("ok", OUT, os.path.getsize(OUT), "bytes")
