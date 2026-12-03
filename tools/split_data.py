# Divide os JSONs grandes em pedaços menores, para o site baixar só o que a página precisa (mais rápido no celular).
#   python tools/split_data.py      (rode depois de build_map.py e build_pois.py)
#
# - map-poi-details.json -> assets/data/map-poi/p0..p15.json (detalhes dos POIs, divididos pelo nome) + loot.json
#   O clique num POI do Mapa baixa só o pedaço dele; a busca de item no mapa junta todos.
#   O arquivo inteiro continua lá e é usado se os pedaços faltarem.
# - pois.json -> pois.json (o que os cartões mostram) + pois-more.json (o que fica em "Mostrar mais").
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D = os.path.join(ROOT, "assets", "data")
CHUNKS = 16   # o mesmo número fica em assets/js/pages/map.js (POI_CHUNKS)
CARD_CONTAINERS = 4   # contêineres que o cartão de POI mostra antes do "Mostrar mais" (pois.js)


def chunk_of(pid):
    """o mesmo hash do map.js (poiChunk): soma dos códigos das letras"""
    return sum(ord(ch) for ch in pid) % CHUNKS


def dump(path, obj):
    with open(path, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
    return os.path.getsize(path) // 1024


# ---------------------------------------------------------------- mapa
src = os.path.join(D, "map-poi-details.json")
if os.path.exists(src):
    d = json.load(open(src, encoding="utf-8"))
    out = os.path.join(D, "map-poi")
    os.makedirs(out, exist_ok=True)
    parts = [{} for _ in range(CHUNKS)]
    for pid, v in d["prefabs"].items():
        parts[chunk_of(pid)][pid] = v
    sizes = [dump(os.path.join(out, f"p{i}.json"), {"prefabs": p}) for i, p in enumerate(parts)]
    lk = dump(os.path.join(out, "loot.json"), {"stage": d["stage"], "loot": d["loot"]})
    print(f"mapa: {CHUNKS} pedaços ({min(sizes)}-{max(sizes)} KB) + loot {lk} KB")

# ---------------------------------------------------------------- POIs
src = os.path.join(D, "pois.json")
if os.path.exists(src):
    d = json.load(open(src, encoding="utf-8"))
    more = {}
    for p in d["pois"]:
        if "more" in p:
            continue   # já dividido
        extra = {}
        if len(p.get("c", [])) > CARD_CONTAINERS:
            extra["c"] = p["c"][CARD_CONTAINERS:]
            p["c"] = p["c"][:CARD_CONTAINERS]
        if p.get("sv"):
            extra["sv"] = p.pop("sv")
        if extra:
            more[p["id"]] = extra
            p["more"] = 1
    a = dump(src, d)
    b = dump(os.path.join(D, "pois-more.json"), more)
    print(f"POIs: pois.json {a} KB + pois-more.json {b} KB")
