# Compara os dados da wiki antes e depois de uma atualização do jogo e escreve um RASCUNHO de notas.
#
# Uso:
#   python tools/compare_game_update.py           -> compara assets/data com o último retrato e grava um retrato novo
#   python tools/compare_game_update.py --snap    -> só grava o retrato atual (sem comparar)
# Retrato: tools/game_snapshot/*.json. Rascunho: tools/update_draft.md e tools/update_draft.json (formato do
# updates.json: pt/en com added/changed/fixed). Nunca grava no assets/data/updates.json: o usuário revisa e copia.
import json
import os
import shutil
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "assets", "data")
SNAP = os.path.join(ROOT, "tools", "game_snapshot")
OUT_MD = os.path.join(ROOT, "tools", "update_draft.md")
OUT_JSON = os.path.join(ROOT, "tools", "update_draft.json")

# arquivo -> (nome PT, nome EN, caminho da lista dentro do JSON ou None se já é lista)
SOURCES = {
    "items": ("Itens", "Items", None),
    "recipes": ("Receitas", "Recipes", None),
    "weapons": ("Armas", "Weapons", None),
    "armor-sets": ("Armaduras", "Armor", None),
    "mods": ("Mods", "Mods", None),
    "foods": ("Comidas e remédios", "Food and medicine", None),
    "perks": ("Perks", "Perks", None),
    "creatures": ("Zumbis e animais", "Zombies and animals", None),
    "pois": ("POIs", "POIs", "pois"),
    "traders": ("Comerciantes", "Traders", "traders"),
    "books": ("Livros", "Books", None),
    "magazines": ("Revistas", "Magazines", None),
}
SKIP_KEYS = {"icon", "img", "photo"}   # caminhos de imagem mudam sem mudar o jogo


def load(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def as_list(obj, key):
    if key and isinstance(obj, dict):
        obj = obj.get(key, [])
    if isinstance(obj, dict):   # dicionário id -> dados
        return [dict(v, id=k) if isinstance(v, dict) else {"id": k, "v": v} for k, v in obj.items()]
    return [x for x in obj if isinstance(x, dict)]


def key_of(x, i):
    return str(x.get("id") or x.get("name") or x.get("item") or i)


NAMES = {}   # id -> item de items.json (armas, mods e comidas não trazem nome próprio)


def label(x, lang):
    it = NAMES.get(x.get("id"), {})
    return str(x.get("name_" + lang) or x.get("name_en") or it.get("name_" + lang) or it.get("name_en")
               or x.get("id") or x.get("name") or "?")


def diff_fields(a, b, prefix=""):
    """Lista de (campo, antes, depois) com valores simples diferentes."""
    out = []
    for k in sorted(set(a) | set(b)):
        if k in SKIP_KEYS:
            continue
        va, vb = a.get(k), b.get(k)
        if va == vb:
            continue
        if isinstance(va, dict) and isinstance(vb, dict):
            out += diff_fields(va, vb, prefix + k + ".")
        else:
            out.append((prefix + k, va, vb))
    return out


def short(v):
    s = json.dumps(v, ensure_ascii=False)
    return s if len(s) <= 60 else s[:57] + "..."


def main():
    snap_only = "--snap" in sys.argv
    has_snap = os.path.isdir(SNAP) and os.listdir(SNAP)
    if not snap_only and not has_snap:
        print("Ainda não há retrato anterior: gravando o retrato atual. Rode de novo depois do próximo patch.")
        snap_only = True
    if snap_only:
        os.makedirs(SNAP, exist_ok=True)
        for name in SOURCES:
            src = os.path.join(DATA, name + ".json")
            if os.path.exists(src):
                shutil.copyfile(src, os.path.join(SNAP, name + ".json"))
        print("Retrato gravado em", SNAP)
        return

    for p in (os.path.join(SNAP, "items.json"), os.path.join(DATA, "items.json")):   # nomes antigos e novos
        if os.path.exists(p):
            NAMES.update({i["id"]: i for i in load(p) if isinstance(i, dict) and "id" in i})
    draft = {"pt": {"added": [], "changed": [], "fixed": []}, "en": {"added": [], "changed": [], "fixed": []}}
    md = ["# Rascunho de notas (revise antes de copiar para o updates.json)", ""]
    total = 0
    for name, (pt, en, sub) in SOURCES.items():
        new_p, old_p = os.path.join(DATA, name + ".json"), os.path.join(SNAP, name + ".json")
        if not (os.path.exists(new_p) and os.path.exists(old_p)):
            continue
        old = {key_of(x, i): x for i, x in enumerate(as_list(load(old_p), sub))}
        new = {key_of(x, i): x for i, x in enumerate(as_list(load(new_p), sub))}
        added = [new[k] for k in new if k not in old]
        removed = [old[k] for k in old if k not in new]
        changed = [(new[k], diff_fields(old[k], new[k])) for k in new if k in old and old[k] != new[k]]
        changed = [(x, d) for x, d in changed if d]
        if not (added or removed or changed):
            continue
        total += len(added) + len(removed) + len(changed)
        md += ["## " + pt, ""]
        if added:
            names_pt = ", ".join(label(x, "pt") for x in added[:15]) + (" e mais %d" % (len(added) - 15) if len(added) > 15 else "")
            names_en = ", ".join(label(x, "en") for x in added[:15]) + (" and %d more" % (len(added) - 15) if len(added) > 15 else "")
            draft["pt"]["added"].append("%s novos: %s" % (pt, names_pt))
            draft["en"]["added"].append("New %s: %s" % (en.lower(), names_en))
            md += ["- Novos (%d): %s" % (len(added), names_pt)]
        if removed:
            names_pt = ", ".join(label(x, "pt") for x in removed[:15])
            names_en = ", ".join(label(x, "en") for x in removed[:15])
            draft["pt"]["changed"].append("%s removidos do jogo: %s" % (pt, names_pt))
            draft["en"]["changed"].append("%s removed from the game: %s" % (en, names_en))
            md += ["- Removidos (%d): %s" % (len(removed), names_pt)]
        if changed:
            names_pt = ", ".join(label(x, "pt") for x, _ in changed[:15]) + (" e mais %d" % (len(changed) - 15) if len(changed) > 15 else "")
            names_en = ", ".join(label(x, "en") for x, _ in changed[:15]) + (" and %d more" % (len(changed) - 15) if len(changed) > 15 else "")
            draft["pt"]["changed"].append("%s com valores atualizados pelo patch: %s" % (pt, names_pt))
            draft["en"]["changed"].append("%s with values updated by the patch: %s" % (en, names_en))
            md += ["- Alterados (%d):" % len(changed)]
            for x, d in changed[:60]:
                md.append("  - %s: %s" % (label(x, "pt"), "; ".join("%s %s -> %s" % (f, short(a), short(b)) for f, a, b in d[:6])))
        md.append("")

    if not total:
        print("Nada mudou nos dados desde o último retrato.")
        return
    with open(OUT_JSON, "w", encoding="utf-8") as f:
        json.dump(draft, f, ensure_ascii=False, indent=2)
    with open(OUT_MD, "w", encoding="utf-8") as f:
        f.write("\n".join(md))
    print("%d mudanças. Rascunho em %s e %s (revise e copie para o updates.json)." % (total, OUT_MD, OUT_JSON))
    print("Para aceitar este estado como base nova: python tools/compare_game_update.py --snap")


if __name__ == "__main__":
    main()
