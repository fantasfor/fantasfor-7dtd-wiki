# Catálogo de todos os POIs do jogo, para o mapa de mundos gerados (RWG) que o jogador abre no navegador.
#   python tools/build_poi_catalog.py                      (usa a pasta padrão da Steam)
#   python tools/build_poi_catalog.py "D:\SteamLibrary\steamapps\common\7 Days To Die"
#
# Gera assets/data/poi-catalog.json: { "p": { "<id em minúsculas>": [nome_en, nome_pt, tipo, caveiras, largura, fundo] } }
# e completa assets/data/map-pois.json com o bioma de cada POI da Navezgane ("b"), sem refazer o resto do mapa.
import csv
import glob
import json
import os
import re
import xml.etree.ElementTree as ET

import build_map as bm

TOWN_PART = re.compile(r"_city_blk|_street_|_median_", re.I)
SKIP = ("part_", "rwg_tile", "street_", "road_", "deco_", "spawn_")


def catalog():
    loc = {}
    with open(os.path.join(bm.DATA, "Config", "Localization.csv"), encoding="utf-8") as f:
        for row in csv.DictReader(f):
            loc[row["Key"]] = row
    out = {}
    for path in glob.glob(os.path.join(bm.DATA, "Prefabs", "POIs", "*.xml")):
        name = os.path.basename(path)[:-4]
        low = name.lower()
        if name not in loc or TOWN_PART.search(name) or low.startswith(SKIP):
            continue
        p = {}
        for e in ET.parse(path).getroot().findall("property"):
            if e.get("name"):
                p[e.get("name")] = e.get("value") or ""
        size = [int(float(v)) for v in (p.get("PrefabSize") or "0,0,0").split(",")]
        r = loc[name]
        en = r["english"].strip()
        pt = (r.get("brazilian") or en).strip()
        out[low] = [en, pt, bm.poi_kind(name, p), int(float(p.get("DifficultyTier") or 0)), size[0], size[2]]
    dst = os.path.join(bm.OUT_DATA, "poi-catalog.json")
    with open(dst, "w", encoding="utf-8") as f:
        json.dump({"p": dict(sorted(out.items()))}, f, ensure_ascii=False, separators=(",", ":"))
    print("catálogo:", len(out), "POIs,", os.path.getsize(dst) // 1024, "KB")


def navezgane_biomes():
    path = os.path.join(bm.OUT_DATA, "map-pois.json")
    data = json.load(open(path, encoding="utf-8"))
    at = bm.biome_reader(os.path.join(bm.WORLD, "biomes.png"), data["world"])
    for p in data["pois"]:
        p["b"] = at(p["x"], p["z"])
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    from collections import Counter
    print("biomas da Navezgane:", Counter(p["b"] for p in data["pois"]))


if __name__ == "__main__":
    catalog()
    navezgane_biomes()
