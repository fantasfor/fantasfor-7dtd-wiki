# Fotos dos zumbis e animais tiradas dos modelos 3D do jogo.
#   python tools/build_creature_photos.py                 (todas)
#   python tools/build_creature_photos.py zombieBoe       (só uma, para testar)
#
# Para cada criatura de assets/data/creatures.json, acha o prefab (propriedade Mesh/Prefab do entityclasses.xml),
# procura o objeto raiz com esse nome nos asset bundles (Data/Addressables) e renderiza com tools/render3d.py.
# Zumbis: retrato em busto, de frente e levemente de lado. Animais: corpo inteiro, de lado.
# Gera assets/img/creatures/<id>.webp. Precisa de UnityPy, numpy e Pillow.
import glob
import json
import os
import sys
import time
import xml.etree.ElementTree as ET

import UnityPy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import render3d  # noqa: E402

GAME = r"C:\Program Files (x86)\Steam\steamapps\common\7 Days To Die"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "assets", "img", "creatures")
BUNDLES = os.path.join(GAME, "Data", "Addressables", "Standalone")


def entity_props():
    root = ET.parse(os.path.join(GAME, "Data", "Config", "entityclasses.xml")).getroot()
    el = {e.get("name"): e for e in root.findall("entity_class")}

    def prop(name, key, depth=0):
        e = el.get(name)
        if e is None or depth > 12:
            return None
        for p in e.findall("property"):
            if p.get("name") == key:
                return p.get("value")
        return prop(e.get("extends"), key, depth + 1)
    return prop


def prefab_name(path):
    if not path:
        return None
    return os.path.basename(path.replace("\\", "/")).replace(".prefab", "")


def main():
    only = set(sys.argv[1:])
    os.makedirs(OUT, exist_ok=True)
    prop = entity_props()
    creatures = json.load(open(os.path.join(ROOT, "assets", "data", "creatures.json"), encoding="utf-8"))
    # uma foto por zumbi base (as versões feroz/radiado usam o mesmo modelo) e por animal
    wanted = {}
    for c in creatures:
        if c["variant"] != "normal":
            continue
        if only and c["id"] not in only:
            continue
        mesh = prop(c["id"], "Mesh") if c["kind"] == "zombie" else None
        pf = prefab_name(mesh) or prefab_name(prop(c["id"], "Prefab"))
        if pf:
            wanted[c["id"]] = (pf, c["kind"] == "zombie" and not c["id"].startswith("animal"))
    print("criaturas:", len(wanted))
    zdir = os.path.join(BUNDLES, "zombies_assets_entities", "zombies")
    zfiles = sorted(glob.glob(os.path.join(zdir, "*.bundle")))
    common = os.path.join(zdir, "common.bundle")
    groups = [[f, common] if f != common else [f] for f in zfiles]
    groups.append([os.path.join(BUNDLES, "automatic_assets_entities", "animals.bundle")])
    need = {pf for pf, _ in wanted.values()}
    done = set()
    for files in groups:
        if not need - done:
            break
        t = time.time()
        # o pacote de cada zumbi junto com o "common" (peças compartilhadas)
        env = UnityPy.load(*files)
        rts = render3d.roots(env)
        found = [pf for pf in need - done if pf in rts]
        for pf in found:
            try:
                parts = render3d.parts_under(rts[pf])
            except Exception as e:
                print("  erro:", pf, e)
                continue
            if not parts:
                print("  sem malha:", pf)
                continue
            for cid, (p2, human) in wanted.items():
                if p2 != pf:
                    continue
                try:
                    if human:
                        im = render3d.render(parts, size=360, yaw=18, pitch=4, bust=True)
                    elif "Snake" in cid:
                        im = render3d.render(parts, size=360, yaw=-30, pitch=70)   # cobra: vista de cima
                    else:
                        im = render3d.render(parts, size=360, yaw=-62, pitch=12)
                    im = im.resize((256, 256), resample=1)
                    im.save(os.path.join(OUT, cid + ".webp"), "WEBP", quality=86)
                    print("  ok:", cid, "(" + pf + ")")
                except Exception as e:
                    print("  erro ao desenhar:", cid, e)
            done.add(pf)
        if found:
            print(os.path.basename(files[0]), round(time.time() - t, 1), "s")
    missing = sorted(cid for cid, (pf, _) in wanted.items() if pf not in done)
    print("sem foto:", missing)


if __name__ == "__main__":
    main()
