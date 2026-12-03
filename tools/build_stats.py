# Números da página inicial (itens, receitas, zumbis, habilidades) num arquivo pequeno, para a home não precisar
# baixar items.json, recipes.json, creatures.json e perks.json inteiros só para contar.
#   python tools/build_stats.py      (rode depois de tools/build_data.py)
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D = os.path.join(ROOT, "assets", "data")


def load(name):
    with open(os.path.join(D, name + ".json"), encoding="utf-8") as f:
        return json.load(f)


perks = load("perks")
stats = {
    "items": len(load("items")),
    "recipes": len(load("recipes")),
    "zombies": sum(1 for c in load("creatures") if c.get("kind") == "zombie"),
    "perks": sum(len(s["perks"]) for a in perks for s in a["skills"]),
}
with open(os.path.join(D, "stats.json"), "w", encoding="utf-8") as f:
    json.dump(stats, f, separators=(",", ":"))
print("OK:", stats)
