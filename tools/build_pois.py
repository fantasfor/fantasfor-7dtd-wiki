# Dados da página POIs (#pois): todas as construções do jogo (prefabs de Data/Prefabs/POIs) com nome oficial,
# dificuldade (DifficultyTier), tamanho (PrefabSize), tipos de missão (QuestTags), onde podem aparecer
# (AllowedTownships), tipo (Zoning/EditorGroups, a mesma regra do mapa), zumbis (SleeperVolumeGroup),
# contêineres de loot (blocos do .tts/.blocks.nim) e foto (o .jpg do prefab).
# Para os POIs de Navezgane (Data/Worlds/Navezgane/prefabs.xml): quantos existem, bioma (biomes.png) e cidade mais
# perto; e o que dá para desmontar lá (assets/data/salvage-where.json, de tools/build_salvage.py).
#   python tools/build_pois.py
#   python tools/build_pois.py "D:\SteamLibrary\steamapps\common\7 Days To Die"
# Rode depois de build_map.py e build_salvage.py. Reaproveita as funções do build_map.py (sem redesenhar o mapa).
import json
import math
import os
import re
import sys
import xml.etree.ElementTree as ET
from collections import Counter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_map as bm  # noqa: E402

from PIL import Image  # noqa: E402

ROOT = bm.ROOT
OUT = os.path.join(ROOT, "assets", "data", "pois.json")
IMG_DIR = os.path.join(ROOT, "assets", "img", "poi")
SKIP_TAGS = {"part", "hideui", "devonly", "biomeonly"}      # peças, enfeites e prefabs de teste
BIOME_KEY = {"forest": "pine_forest", "burnt": "burnt_forest", "desert": "desert", "snow": "snow", "wasteland": "wasteland"}
BIOME_LOC = {k: "biome_" + k for k in ("pine_forest", "burnt_forest", "desert", "snow", "wasteland")}
TOWNSHIPS = ("city", "town", "rural", "wilderness")
QUESTS = ("clear", "fetch", "restore_power", "infested")
TOWN_PART = re.compile(r"_city_blk|_street_|_median_", re.I)


def main():
    import csv
    loc = {}
    with open(os.path.join(bm.DATA, "Config", "Localization.csv"), encoding="utf-8") as f:
        for row in csv.DictReader(f):
            loc[row["Key"]] = row
    files = {os.path.basename(p)[:-4]: p for p in __import__("glob").glob(os.path.join(bm.DATA, "Prefabs", "POIs", "*.xml"))}

    def props(path):
        return {e.get("name"): e.get("value") or "" for e in ET.parse(path).getroot().findall("property") if e.get("name")}

    def kind(name, p):   # a mesma regra do mapa (build_map.pois)
        if (p.get("TraderArea") or "").lower() == "true":
            return "trader"
        z = (p.get("Zoning") or "").lower()
        g = (p.get("EditorGroups") or "").lower()
        n = name.lower()
        if "downtown" in z or n.startswith("skyscraper"):
            return "downtown"
        if "industrial" in z or "industrial" in g or n.startswith(("factory", "utility", "warehouse")):
            return "industrial"
        if "commercial" in z or "commercial" in g or n.startswith(("store", "shop")):
            return "commercial"
        if "residential" in z or "house" in g or n.startswith(("house", "apartment")):
            return "residential"
        return "wild"

    # ---------------------------------------------------------- Navezgane: onde cada prefab foi colocado
    bio = Image.open(os.path.join(bm.WORLD, "biomes.png")).convert("RGB")
    bw, bh = bio.size
    towns = json.load(open(os.path.join(ROOT, "assets", "data", "map-pois.json"), encoding="utf-8")).get("towns", [])
    lower = {k.lower(): k for k in files}
    nav = {}
    for d in ET.parse(os.path.join(bm.WORLD, "prefabs.xml")).getroot().findall("decoration"):
        name = lower.get((d.get("name") or "").lower())
        if not name or name not in loc:
            continue
        p = props(files[name])
        x, _, z = [float(v) for v in d.get("position").split(",")]
        size = [int(float(v)) for v in (p.get("PrefabSize") or "0,0,0").split(",")]
        rot = int(d.get("rotation") or 0)
        sx, sz = (size[0], size[2]) if rot % 2 == 0 else (size[2], size[0])
        cx, cz = x + sx / 2, z + sz / 2
        px = min(bw - 1, max(0, int((cx + bm.HALF) * bw / bm.WORLD_SIZE)))
        py = min(bh - 1, max(0, int((bm.HALF - cz) * bh / bm.WORLD_SIZE)))
        b = bm.BIOMES.get(bio.getpixel((px, py)))
        e = nav.setdefault(name, {"n": 0, "bio": Counter(), "town": Counter()})
        e["n"] += 1
        if b:
            e["bio"][BIOME_KEY[b[0]]] += 1
        near = min(towns, key=lambda t: math.hypot(t["x"] - cx, t["z"] - cz), default=None)
        if near and math.hypot(near["x"] - cx, near["z"] - cz) < 350:
            e["town"][near["name_en"]] += 1

    # ---------------------------------------------------------- o que dá para desmontar em cada POI (Sucatear o mapa)
    sv_path = os.path.join(ROOT, "assets", "data", "salvage-where.json")
    salv = {}
    if os.path.exists(sv_path):
        sw = json.load(open(sv_path, encoding="utf-8"))
        for oid, (pt, en, where) in sw["o"].items():
            for idx, n in where:
                salv.setdefault(sw["pois"][idx], []).append([pt, en, n])

    # ---------------------------------------------------------- prefabs
    blocks, loot = bm.Blocks(), bm.Loot()
    os.makedirs(IMG_DIR, exist_ok=True)
    out = []
    for name, path in sorted(files.items()):
        if name not in loc or TOWN_PART.search(name) or loc[name]["english"].lower().startswith("z-"):
            continue     # quadras e ruas de cidade não são locais; "z-..." é nome de trabalho do jogo
        p = props(path)
        if "DifficultyTier" not in p or not p.get("PrefabSize"):
            continue
        tags = {t.strip().lower() for t in (p.get("Tags") or "").split(",") if t.strip()}
        if name not in nav and (tags & SKIP_TAGS or "navonly" in tags):
            continue
        r = loc[name]
        o = {"id": name, "name_en": r["english"].strip(), "name_pt": (r.get("brazilian") or r["english"]).strip(),
             "t": int(float(p.get("DifficultyTier") or 0)), "k": kind(name, p),
             "size": [int(float(v)) for v in p["PrefabSize"].split(",")]}
        q = [x.strip() for x in (p.get("QuestTags") or "").split(",") if x.strip() in QUESTS]
        if q:
            o["q"] = q
        tw = [x.strip().lower() for x in (p.get("AllowedTownships") or "").split(",") if x.strip().lower() in TOWNSHIPS]
        if tw:
            o["tw"] = sorted(set(tw), key=TOWNSHIPS.index)
        zs = bm.sleepers(p)
        if zs["max"]:
            o["zmb"] = [zs["min"], zs["max"]]
        if zs["boss"]:
            o["boss"] = 1
        cont = Counter()
        lab = {}
        for blk, n in bm.prefab_blocks(path[:-4]).items():
            bname = blk.split(":")[0]
            lst, _brk = blocks.loot_list(bname)
            if not lst or lst not in loot.containers:
                continue
            label = bm.block_label(bname, blocks, loc)
            if not label or bm.BAD_LABEL.search(label[0]):
                continue
            cont[label] += n
        if cont:
            o["c"] = [[pt, en_, n] for (en_, pt), n in cont.most_common(10)]
            o["cn"] = sum(cont.values())
        jpg = path[:-4] + ".jpg"
        dst = os.path.join(IMG_DIR, name.lower() + ".webp")
        if os.path.exists(jpg) and not os.path.exists(dst):
            im = Image.open(jpg).convert("RGB")
            im.thumbnail((360, 360))
            im.save(dst, "WEBP", quality=78)
        if os.path.exists(dst):
            o["img"] = "assets/img/poi/%s.webp" % name.lower()
        if name in nav:
            e = nav[name]
            o["nav"] = e["n"]
            if e["bio"]:
                o["bio"] = [b for b, _ in e["bio"].most_common()]
            if e["town"]:
                o["town"] = [t for t, _ in e["town"].most_common(3)]
        if name in salv:
            o["sv"] = sorted(salv[name], key=lambda x: -x[2])[:10]
        out.append(o)

    biomes = {}
    for k, key in BIOME_LOC.items():
        r = loc.get(key)
        biomes[k] = {"pt": (r.get("brazilian") or r["english"]).strip(), "en": r["english"].strip()} if r else {"pt": k, "en": k}
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump({"biomes": biomes, "pois": out}, f, ensure_ascii=False, separators=(",", ":"))
    print(f"OK: {len(out)} POIs ({sum(1 for o in out if 'nav' in o)} em Navezgane), "
          f"{Counter(o['k'] for o in out)}, {Counter(o['t'] for o in out)} -> {OUT} ({os.path.getsize(OUT) // 1024} KB)")


if __name__ == "__main__":
    main()
