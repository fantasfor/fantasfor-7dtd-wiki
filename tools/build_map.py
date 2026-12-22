# Mapa interativo da Navezgane (o mapa fixo do 7 Days to Die).
#   python tools/build_map.py                      (usa a pasta padrão da Steam)
#   python tools/build_map.py "D:\SteamLibrary\steamapps\common\7 Days To Die"
#
# Desenha assets/img/map/navezgane.webp a partir de Data/Worlds/Navezgane (biomas, relevo, água e estradas)
# e gera assets/data/map-pois.json com cada POI (nome oficial PT/EN, nível de dificuldade, tipo e posição).
import csv
import glob
import json
import os
import sys
import xml.etree.ElementTree as ET

import numpy as np
from PIL import Image
from scipy import ndimage

Image.MAX_IMAGE_PIXELS = None
DEFAULT_GAME = r"C:\Program Files (x86)\Steam\steamapps\common\7 Days To Die"
_args = [a for a in sys.argv[1:] if not a.startswith("--")]
GAME = _args[0] if _args else DEFAULT_GAME
DATA = os.path.join(GAME, "Data")
WORLD = os.path.join(DATA, "Worlds", "Navezgane")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_IMG = os.path.join(ROOT, "assets", "img", "map")
OUT_DATA = os.path.join(ROOT, "assets", "data")
WORLD_SIZE = 6144          # metros (blocos) de lado; o centro do mundo é 0,0
IMG = 3072                 # pixels do desenho (2 m por pixel)
HALF = WORLD_SIZE // 2

# cores do terreno por bioma (biomes.png), no tom das cores de mapa do jogo (MapColor dos blocos de terreno)
BIOMES = {
    (0, 64, 0): ("forest", (62, 98, 60)),
    (186, 0, 255): ("burnt", (74, 70, 64)),
    (255, 228, 119): ("desert", (204, 180, 128)),
    (255, 255, 255): ("snow", (218, 222, 232)),
    (255, 168, 0): ("wasteland", (128, 114, 94)),
}
TILE = 256
MAX_Z = 5                       # zoom 5 = 1 metro por pixel
CANVAS = TILE * 2 ** MAX_Z      # 8192: o mundo de 6144 m fica no canto de baixo à esquerda
ROT_SIGN = -1                   # sentido da rotação dos prédios (conferido com as ruas)

# cor dos prédios pelo material do bloco do topo (os blocos de construção não têm MapColor no jogo)
MATERIAL_COLORS = [
    ("glass", (150, 176, 190)), ("wood", (128, 96, 66)), ("brick", (146, 84, 70)), ("adobe", (170, 128, 96)),
    ("concrete", (150, 150, 146)), ("cement", (150, 150, 146)), ("asphalt", (64, 64, 66)),
    ("steel", (112, 118, 126)), ("metal", (112, 118, 126)), ("iron", (112, 118, 126)), ("scrap", (120, 110, 100)),
    ("stone", (128, 124, 116)), ("cobble", (128, 124, 116)), ("rock", (128, 124, 116)), ("granite", (132, 128, 122)),
    ("plant", (66, 104, 56)), ("leaf", (52, 92, 50)), ("tree", (46, 82, 46)), ("grass", (72, 110, 60)), ("hay", (176, 150, 92)),
    ("cloth", (140, 118, 100)), ("carpet", (140, 118, 100)), ("plastic", (164, 164, 160)), ("paper", (170, 152, 114)),
    ("dirt", (112, 92, 64)), ("sand", (196, 176, 130)), ("snow", (220, 224, 234)), ("water", (60, 96, 132)),
]
DEFAULT_BLOCK = (138, 134, 126)


def block_color(name, blocks):
    if name.startswith("terrAsphalt"):
        return (62, 62, 64)  # o MapColor do jogo é bege; no mapa fica igual às ruas
    p = blocks.props(name)
    mc = p.get("MapColor")
    if mc:
        try:
            return tuple(int(float(v)) for v in mc.split(",")[:3])
        except ValueError:
            pass
    key = (p.get("Material") or "").lower() + " " + name.lower()
    for k, c in MATERIAL_COLORS:
        if k in key:
            return c
    return DEFAULT_BLOCK


class PrefabTops:
    """visão de cima de cada prefab: cor e altura (acima do chão) do bloco mais alto de cada coluna"""

    def __init__(self, blocks):
        self.blocks = blocks
        self.files = {}
        for f in glob.glob(os.path.join(DATA, "Prefabs", "**", "*.tts"), recursive=True):
            self.files.setdefault(os.path.basename(f)[:-4].lower(), f[:-4])
        self.cache = {}
        self.colors = {}

    def color(self, name):
        if name not in self.colors:
            self.colors[name] = block_color(name.split(":")[0], self.blocks)
        return self.colors[name]

    def get(self, name):
        key = name.lower()
        if key in self.cache:
            return self.cache[key]
        base = self.files.get(key)
        res = None
        if base and os.path.exists(base + ".blocks.nim"):
            names = read_nim(base + ".blocks.nim")
            t = open(base + ".tts", "rb").read()
            sx, sy, sz = [int(v) for v in np.frombuffer(t, "<u2", 3, 8)]
            ids = (np.frombuffer(t, "<u4", sx * sy * sz, 14) & 0xFFFF).reshape(sz, sy, sx)
            yoff = 0
            xml_path = base + ".xml"
            if os.path.exists(xml_path):
                for e in ET.parse(xml_path).getroot().findall("property"):
                    if e.get("name") == "YOffset":
                        yoff = int(num(e.get("value"), 0))
            skip = {i for i, n in names.items() if n in ("air", "terrainFiller") or n.startswith("terrainFiller")}
            valid = ~np.isin(ids, list(skip | {0}))
            has = valid.any(axis=1)
            top = sy - 1 - np.argmax(valid[:, ::-1, :], axis=1)           # (sz, sx)
            ground = -yoff
            paint = has & (top >= ground - 1)
            top_ids = np.take_along_axis(ids, top[:, None, :], axis=1)[:, 0, :]
            lut = np.zeros((max(names) + 1 if names else 1, 3), np.float32)
            for i, n in names.items():
                lut[i] = self.color(n)
            col = lut[np.clip(top_ids, 0, len(lut) - 1)]
            height = np.clip(top - ground + 1, 0, 60).astype(np.float32)
            res = (paint, col, height, sx, sz)
        self.cache[key] = res
        return res


def hillshade(h, z=1.0):
    gy, gx = np.gradient(h)
    return np.clip(1.0 + (-gx - gy) * 0.35 * z, 0.55, 1.4)


# ------------------------------------------------------------------ desenho do mapa
def render():
    N = WORLD_SIZE
    print("lendo altura...")
    h = np.fromfile(os.path.join(WORLD, "dtm.raw"), dtype="<u2").reshape(N, N).astype(np.float32) / 256.0
    h = np.flipud(h)  # dtm.raw começa no sul; a imagem começa no norte

    print("biomas...")
    bio = np.array(Image.open(os.path.join(WORLD, "biomes.png")).convert("RGB").resize((N, N), Image.NEAREST))
    img = np.zeros((N, N, 3), np.float32)
    for src, (_, col) in BIOMES.items():
        img[np.all(bio == src, axis=-1)] = col
    del bio
    img = np.stack([ndimage.uniform_filter(img[..., c], 15) for c in range(3)], axis=-1)
    # variação leve de cor pelo relevo (vales mais escuros)
    lift = np.clip((h - ndimage.uniform_filter(h, 64)) / 12, -0.12, 0.12)
    img *= (1 + lift[..., None])

    print("água...")
    water = np.zeros((N, N), bool)
    winfo = os.path.join(WORLD, "water_info.xml")
    if os.path.exists(winfo):
        for w in ET.parse(winfo).getroot().iter("Water"):
            x, y, z = [float(v) for v in w.get("pos").split(",")]
            px, py = int(x + HALF), int(HALF - z)
            if not (0 <= px < N and 0 <= py < N) or water[py, px]:
                continue
            lab, _ = ndimage.label(h < y - 0.3)
            l = lab[py, px]
            if l:
                water |= lab == l

    print("estradas...")
    sp = np.array(Image.open(os.path.join(WORLD, "splat3.png")).convert("RGB")).astype(np.float32) / 255
    asphalt, gravel = sp[..., 0], sp[..., 1]
    del sp
    img = img * (1 - asphalt[..., None]) + np.array([58, 58, 60], np.float32) * asphalt[..., None]
    img = img * (1 - gravel[..., None] * 0.85) + np.array([152, 136, 112], np.float32) * gravel[..., None] * 0.85

    print("prédios...")
    blocks = Blocks()
    tops = PrefabTops(blocks)
    bh = np.zeros((N, N), np.float32)                 # altura do prédio acima do chão
    decos = ET.parse(os.path.join(WORLD, "prefabs.xml")).getroot().findall("decoration")
    # peças (calçadas, quadras) primeiro, depois os POIs por cima
    decos.sort(key=lambda d: 0 if (d.get("name") or "").lower().startswith(("part_", "rwg_", "street", "road")) else 1)
    painted = 0
    for d in decos:
        tp = tops.get(d.get("name"))
        if not tp:
            continue
        paint, col, height, sx, sz = tp
        x0, _, z0 = [int(float(v)) for v in d.get("position").split(",")]
        r = int(d.get("rotation") or 0) % 4
        # (sz, sx) com z para o norte -> imagem com o norte em cima, girada
        P = np.rot90(np.flipud(paint), k=ROT_SIGN * r)
        C = np.rot90(np.flipud(col), k=ROT_SIGN * r)
        H = np.rot90(np.flipud(height), k=ROT_SIGN * r)
        dz, dx = P.shape
        r0, c0 = HALF - (z0 + dz), x0 + HALF
        r1, c1 = r0 + dz, c0 + dx
        if r0 < 0 or c0 < 0 or r1 > N or c1 > N:
            continue
        sub = img[r0:r1, c0:c1]
        sub[P] = C[P]
        bsub = bh[r0:r1, c0:c1]
        bsub[P] = np.maximum(bsub[P], H[P])
        water[r0:r1, c0:c1][P] = False
        painted += 1
    print("  prefabs desenhados:", painted)

    print("água e sombra...")
    depth = np.clip(ndimage.distance_transform_edt(water) / 18, 0, 1)
    wcol = np.array([66, 104, 130], np.float32)
    img[water] = wcol * (1 - 0.3 * depth[water, None])
    # relevo + prédios: o sombreado mostra as bordas dos telhados
    shade = hillshade(np.where(water, h.max(), h) * 0.6 + bh * 0.9)
    img *= shade[..., None]
    # sombra projetada dos prédios (para sudeste)
    cast = ndimage.shift(bh, (2, 2), order=0, mode="constant") > bh + 1.5
    img[cast & (bh == 0)] *= 0.72
    del h, bh, shade

    print("radiação...")
    rad = np.array(Image.open(os.path.join(WORLD, "radiation.png")).convert("L").resize((N, N), Image.NEAREST)) > 128
    img[rad] = img[rad] * 0.6 + np.array([150, 24, 28], np.float32) * 0.4

    im = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8))
    del img
    os.makedirs(OUT_IMG, exist_ok=True)
    im.resize((768, 768), Image.LANCZOS).save(os.path.join(OUT_IMG, "navezgane-small.webp"), "WEBP", quality=80)
    tiles(im)


def tiles(im):
    """pirâmide de tiles 256 px: assets/img/map/tiles/{z}/{x}/{y}.webp (z=5 é 1 m por pixel)"""
    import shutil
    out = os.path.join(OUT_IMG, "tiles")
    if os.path.exists(out):
        shutil.rmtree(out)
    total = 0
    for z in range(MAX_Z + 1):
        s = 2 ** z / 2 ** MAX_Z
        size = int(WORLD_SIZE * s)
        level = im if size == WORLD_SIZE else im.resize((size, size), Image.LANCZOS)
        offy = int((CANVAS - WORLD_SIZE) * s)          # o mundo fica embaixo no quadro de 8192
        n = 2 ** z
        for tx in range(n):
            for ty in range(n):
                x0, y0 = tx * TILE, ty * TILE - offy
                if x0 >= size or y0 + TILE <= 0 or y0 >= size:
                    continue
                tile = Image.new("RGB", (TILE, TILE), (18, 15, 14))
                tile.paste(level.crop((x0, max(0, y0), min(size, x0 + TILE), min(size, y0 + TILE))), (0, max(0, -y0)))
                d = os.path.join(out, str(z), str(tx))
                os.makedirs(d, exist_ok=True)
                tile.save(os.path.join(d, "%d.webp" % ty), "WEBP", quality=80, method=4)
                total += 1
        print("  zoom", z, "ok")
    print("tiles:", total)


# ------------------------------------------------------------------ loot (loot.xml) e containers (blocks.xml)
LOOT_STAGE = 50  # nível de loot usado nas chances (meio de jogo)


def num(v, d=1.0):
    try:
        return float(v)
    except (TypeError, ValueError):
        return d


def avg_count(v):
    if v is None:
        return 1.0
    if v == "all":
        return "all"
    parts = [num(x, 0) for x in str(v).split(",")]
    return sum(parts) / len(parts)


class Loot:
    def __init__(self):
        r = ET.parse(os.path.join(DATA, "Config", "loot.xml")).getroot()
        self.groups = {g.get("name"): g for g in r.findall("lootgroup")}
        self.containers = {c.get("name"): c for c in r.findall("lootcontainer")}
        self.templates = {}
        for t in r.iter("lootprobtemplate"):
            self.templates[t.get("name")] = [(*[num(x) for x in l.get("level").split(",")], num(l.get("prob"))) for l in t.findall("loot")]
        self.cache = {}

    def prob(self, e):
        if e.get("prob") is not None:
            return num(e.get("prob"))
        t = self.templates.get(e.get("loot_prob_template"))
        if t:
            for lo, hi, p in t:
                if lo <= LOOT_STAGE <= hi:
                    return p
            return 0.0
        return 1.0

    def expand(self, entries, count, depth=0):
        """número esperado de vezes que cada item sai, para uma lista de entradas sorteadas 'count' vezes"""
        out = {}
        if depth > 12:
            return out
        entries = list(entries)

        def add(e, k):
            if k <= 0:
                return
            if e.get("group"):
                g = self.groups.get(e.get("group"))
                if g is None:
                    return
                for it, v in self.expand(g.findall("item"), avg_count(g.get("count")), depth + 1).items():
                    out[it] = out.get(it, 0) + v * k
            elif e.get("name"):
                out[e.get("name")] = out.get(e.get("name"), 0) + k

        if count == "all":
            for e in entries:
                add(e, min(1.0, self.prob(e)))
            return out
        forced = [e for e in entries if (e.get("force_prob") or "").lower() == "true"]
        normal = [e for e in entries if e not in forced]
        for e in forced:
            add(e, min(1.0, self.prob(e)))
        total = sum(self.prob(e) for e in normal)
        if total > 0:
            for e in normal:
                add(e, count * self.prob(e) / total)
        return out

    def container(self, name):
        """{item: chance 0..1 de aparecer ao abrir o container}"""
        if name in self.cache:
            return self.cache[name]
        c = self.containers.get(name)
        res = {}
        if c is not None:
            exp = self.expand(c.findall("item"), avg_count(c.get("count")))
            res = {k: 1 - np.exp(-v) for k, v in exp.items()}
        self.cache[name] = res
        return res


class Blocks:
    def __init__(self):
        self.el = {b.get("name"): b for b in ET.parse(os.path.join(DATA, "Config", "blocks.xml")).getroot().findall("block")}
        self.cache = {}

    def props(self, name, depth=0):
        if name in self.cache:
            return self.cache[name]
        b = self.el.get(name)
        if b is None or depth > 10:
            return {}
        own = {}
        for p in b.findall("property"):
            if p.get("name"):
                own[p.get("name")] = p.get("value")
        loot = b.find("property[@class='CompositeFeatures']/property[@class='TEFeatureStorage']/property[@name='LootList']")
        if loot is None:
            loot = b.find("property[@name='LootList']")
        if loot is not None:
            own["LootList"] = loot.get("value")
        out = {}
        if own.get("Extends"):
            out.update(self.props(own["Extends"], depth + 1))
        out.update(own)
        self.cache[name] = out
        return out

    def loot_list(self, name):
        p = self.props(name)
        if p.get("LootList"):
            return p["LootList"], False
        d = p.get("DowngradeBlock")
        if d and self.props(d).get("LootList"):
            return self.props(d)["LootList"], True  # precisa quebrar primeiro (caixotes)
        return None, False

    def label_key(self, name, loc):
        n, seen = name, set()
        while n and n not in seen:
            seen.add(n)
            if n in loc and "RandomLootHelper" not in n and "LootHelper" not in n:
                return n
            n = self.props(n).get("Extends")
        return None


def read_nim(path):
    import struct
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
    """contagem de cada bloco do POI (arquivos .tts + .blocks.nim)"""
    from collections import Counter
    if not (os.path.exists(base + ".tts") and os.path.exists(base + ".blocks.nim")):
        return Counter()
    names = read_nim(base + ".blocks.nim")
    t = open(base + ".tts", "rb").read()
    sx, sy, sz = np.frombuffer(t, "<u2", 3, 8)
    n = int(sx) * int(sy) * int(sz)
    raw = np.frombuffer(t, "<u4", n, 14) & 0xFFFF
    ids, counts = np.unique(raw, return_counts=True)
    return Counter({names.get(int(i), "?"): int(c) for i, c in zip(ids, counts) if int(i)})


def sleepers(p):
    vals = [x.strip() for x in (p.get("SleeperVolumeGroup") or "").split(",")]
    mn = mx = vols = 0
    groups = {}
    for i in range(0, len(vals) - 2, 3):
        g, a, b = vals[i], int(num(vals[i + 1], 0)), int(num(vals[i + 2], 0))
        vols += 1
        mn += a
        mx += b
        groups[g] = groups.get(g, 0) + b
    boss = "true" in (p.get("SleeperIsBossVolume") or "").lower()
    return {"min": mn, "max": mx, "vol": vols, "boss": boss, "groups": groups}


# ------------------------------------------------------------------ POIs
def poi_kind(name, p):
    """tipo do POI no mapa (cor e filtro); usado também por tools/build_poi_catalog.py"""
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


def biome_reader(path, world=WORLD_SIZE):
    """bioma (forest, burnt, desert, snow, wasteland) num ponto x,z do mundo, lido do biomes.png (norte em cima)"""
    bio = np.array(Image.open(path).convert("RGB"))
    hgt, wid = bio.shape[:2]
    names = {k: v[0] for k, v in BIOMES.items()}
    half = world / 2

    def at(x, z):
        px = min(wid - 1, max(0, int((x + half) * wid / world)))
        py = min(hgt - 1, max(0, int((half - z) * hgt / world)))
        return names.get(tuple(int(c) for c in bio[py, px]), "forest")
    return at


def pois():
    loc = {}
    with open(os.path.join(DATA, "Config", "Localization.csv"), encoding="utf-8") as f:
        for row in csv.DictReader(f):
            loc[row["Key"]] = row
    files = {os.path.basename(p)[:-4].lower(): p for p in glob.glob(os.path.join(DATA, "Prefabs", "POIs", "*.xml"))}

    def props(name):
        p = files.get(name.lower())
        if not p:
            return None
        out = {}
        for e in ET.parse(p).getroot().findall("property"):
            if e.get("name"):
                out[e.get("name")] = e.get("value") or ""
        return out

    kind = poi_kind
    biome_at = biome_reader(os.path.join(WORLD, "biomes.png"))

    import re
    TOWN_PART = re.compile(r"_city_blk|_street_|_median_", re.I)
    towns = {}
    out = []
    cache = {}
    for d in ET.parse(os.path.join(WORLD, "prefabs.xml")).getroot().findall("decoration"):
        name = d.get("name")
        if name not in loc:
            continue
        if TOWN_PART.search(name):
            # quadras e ruas da cidade: viram o nome da cidade no mapa, não um local
            x, _, z = [float(v) for v in d.get("position").split(",")]
            r = loc[name]
            t = towns.setdefault(r["english"].strip(), {"name_en": r["english"].strip(), "name_pt": (r.get("brazilian") or r["english"]).strip(), "xs": [], "zs": []})
            t["xs"].append(x)
            t["zs"].append(z)
            continue
        if name not in cache:
            cache[name] = props(name)
        p = cache[name]
        if not p:
            continue
        x, _, z = [int(float(v)) for v in d.get("position").split(",")]
        size = [int(float(v)) for v in (p.get("PrefabSize") or "0,0,0").split(",")]
        rot = int(d.get("rotation") or 0)
        sx, sz = (size[0], size[2]) if rot % 2 == 0 else (size[2], size[0])
        cx, cz = x + sx / 2, z + sz / 2
        tier = int(float(p.get("DifficultyTier") or 0))
        r = loc[name]
        out.append({
            "id": name,
            "name_en": r["english"].strip(),
            "name_pt": (r.get("brazilian") or r["english"]).strip(),
            "k": kind(name, p),
            "t": tier,
            "x": round(cx),
            "z": round(cz),
            "b": biome_at(cx, cz),
        })
    out.sort(key=lambda p: (p["k"] != "trader", -p["t"], p["name_en"]))
    with open(os.path.join(OUT_DATA, "map-pois.json"), "w", encoding="utf-8") as f:
        town_list = [{"name_en": t["name_en"], "name_pt": t["name_pt"], "x": round(sum(t["xs"]) / len(t["xs"]) + 25), "z": round(sum(t["zs"]) / len(t["zs"]) + 25)} for t in towns.values()]
        json.dump({"world": WORLD_SIZE, "pois": out, "towns": town_list}, f, ensure_ascii=False, separators=(",", ":"))
        print("cidades:", [t["name_en"] for t in town_list])
    from collections import Counter
    print("POIs:", len(out), Counter(p["k"] for p in out), Counter(p["t"] for p in out))
    details(sorted({p["id"] for p in out}), cache, files, loc)


def pretty_group(g, loc):
    if g in loc:
        return loc[g]["english"], (loc[g].get("brazilian") or loc[g]["english"])
    import re
    s = g.replace("S_-", "").replace("_", " ").replace("-", " ")
    s = re.sub(r"(?<=[a-z])(?=[A-Z])", " ", s)
    s = re.sub(r"^\s*Group\s*", "", s).strip() or g
    return s, s


import re as _re
BAD_LABEL = _re.compile(r"empty|broken|no loot|random|helper|filler|quest|=", _re.I)
HELPER_WORDS = _re.compile(r"\s*(=\s*)?(random\s*)?(loot\s*)?helper\s*(=\s*)?|\s*ajudante aleat[oó]rio\s*", _re.I)


def human(s):
    s = _re.sub(r"(?<=[a-z])(?=[A-Z0-9])", " ", s)
    return s[:1].upper() + s[1:]


def block_label(name, blocks, loc):
    """nome do container como o jogador vê (sem "Random Helper", "vazio" etc. quando der)"""
    if name in loc:
        en = HELPER_WORDS.sub(" ", loc[name]["english"]).strip(" =,")
        pt = HELPER_WORDS.sub(" ", loc[name].get("brazilian") or loc[name]["english"]).strip(" =,")
        if en and not BAD_LABEL.search(en):
            return en, pt
    key = blocks.label_key(name, loc)
    if key:
        return loc[key]["english"], loc[key].get("brazilian") or loc[key]["english"]
    return None


def details(names, cache, files, loc):
    """map-poi-details.json: zumbis, containers e chance de loot de cada POI, mais a foto (Data/Prefabs/POIs/*.jpg)"""
    items_path = os.path.join(OUT_DATA, "items.json")
    valid = {i["id"] for i in json.load(open(items_path, encoding="utf-8"))} if os.path.exists(items_path) else set()
    loot, blocks = Loot(), Blocks()
    img_dir = os.path.join(ROOT, "assets", "img", "poi")
    os.makedirs(img_dir, exist_ok=True)
    prefabs, used, labels = {}, set(), {}
    for name in names:
        p = cache.get(name) or {}
        base = files[name.lower()][:-4]
        z = sleepers(p)
        grp = {}
        for g, n in z.pop("groups").items():
            en, pt = pretty_group(g, loc)
            grp.setdefault(en, [pt, 0])[1] += n
        z["g"] = [[en, pt, n] for en, (pt, n) in sorted(grp.items(), key=lambda x: -x[1][1])]
        cont = {}
        for blk, n in prefab_blocks(base).items():
            bname = blk.split(":")[0]
            lst, brk = blocks.loot_list(bname)
            if not lst or lst not in loot.containers:
                continue
            label = block_label(bname, blocks, loc)
            if label and BAD_LABEL.search(label[0]) and "Filler" in label[0]:
                continue  # "Cabinet Filler (No Loot)": só enfeite
            c = cont.setdefault((lst, bool(brk)), {"l": lst, "n": 0, "labels": {}, **({"brk": 1} if brk else {})})
            c["n"] += n
            if label:
                c["labels"][label] = c["labels"].get(label, 0) + n
            used.add(lst)
        clist = []
        for c in cont.values():
            labels = c.pop("labels")
            good = [l for l in labels if not BAD_LABEL.search(l[0])]
            best = max(good or labels, key=lambda l: labels[l]) if labels else None
            c["en"], c["pt"] = best if best else (human(c["l"]), human(c["l"]))
            clist.append(c)
        d = {"z": z, "c": sorted(clist, key=lambda c: -c["n"])}
        jpg = base + ".jpg"
        if os.path.exists(jpg):
            dst = os.path.join(img_dir, name.lower() + ".webp")
            if not os.path.exists(dst):
                im = Image.open(jpg).convert("RGB")
                im.thumbnail((360, 360))
                im.save(dst, "WEBP", quality=78)
            d["img"] = "assets/img/poi/%s.webp" % name.lower()
        prefabs[name] = d
    tables = {}
    for lst in sorted(used):
        ch = loot.container(lst)
        rows = sorted(((k, v) for k, v in ch.items() if k in valid and v >= 0.001), key=lambda x: -x[1])
        c = loot.containers[lst]
        tables[lst] = {"rolls": c.get("count") or "1", "items": [[k, round(v * 100, 1)] for k, v in rows[:60]], "total": len(rows)}
    with open(os.path.join(OUT_DATA, "map-poi-details.json"), "w", encoding="utf-8") as f:
        json.dump({"stage": LOOT_STAGE, "prefabs": prefabs, "loot": tables}, f, ensure_ascii=False, separators=(",", ":"))
    print("detalhes:", len(prefabs), "POIs,", len(tables), "tipos de container,",
          os.path.getsize(os.path.join(OUT_DATA, "map-poi-details.json")) // 1024, "KB")


if __name__ == "__main__":
    pois()
    if "--no-image" not in sys.argv:
        render()
