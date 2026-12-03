"""Gera assets/data/search-index.json: o índice da busca geral da barra lateral (assets/js/search.js).

Junta, a partir dos dados que o site já tem, uma entrada por coisa que dá para achar: páginas do menu, itens,
receitas, mods, zumbis, animais, POIs, comerciantes, perks, livros e revistas e comandos de console.
Cada entrada: [tipo, nome PT, nome EN, ícone (sem "assets/img/"), link (#página?...), palavras extras].
O site só baixa este arquivo quando a pessoa começa a digitar na busca.

Rode depois de mudar os dados (build_data, build_pois, build_traders, build_commands...) ou o menu:
    python tools/build_search.py
"""
from __future__ import annotations

import json
import re
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / 'assets' / 'data'
OUT = DATA / 'search-index.json'
TYPES = ['page', 'item', 'recipe', 'mod', 'zombie', 'animal', 'poi', 'trader', 'perk', 'bookmag', 'command']
T = {k: i for i, k in enumerate(TYPES)}


def load(name):
    return json.loads((DATA / f'{name}.json').read_text(encoding='utf-8'))


def ico(path: str | None) -> str:
    return (path or '').removeprefix('assets/img/')


def q(s: str) -> str:
    return quote(s, safe='')


def pages() -> list:
    sidebar = (ROOT / 'components' / 'sidebar.html').read_text(encoding='utf-8')
    i18n = (ROOT / 'assets' / 'js' / 'i18n.js').read_text(encoding='utf-8')
    out = []
    for page, key in re.findall(r'data-page="([^"]+)"[^>]*data-i18n="([^"]+)"', sidebar):
        vals = re.findall(r"'" + re.escape(key) + r"':\s*'((?:[^'\\]|\\.)*)'", i18n)
        if not vals:
            continue
        pt, en = vals[0], vals[1] if len(vals) > 1 else vals[0]
        icon = f'home-icons/{page}.webp' if (ROOT / 'assets' / 'img' / 'home-icons' / f'{page}.webp').exists() else ''
        out.append([T['page'], pt, en, icon, f'#{page}' if page != 'home' else '#home', page])
    return out


def main() -> None:
    e = pages()
    items = load('items')
    recipes = load('recipes')
    with_recipe = {r['item'] for r in recipes}
    for it in items:
        t = T['mod'] if it.get('cat') == 'mod' else T['item']
        e.append([t, it['name_pt'], it['name_en'], ico(it.get('icon')), f"#itens?item={q(it['id'])}", it['id']])
    # receita: [tipo, índice da entrada do item] (o nome e o ícone vêm do item; o link vai para a Bancada)
    item_idx = {row[5]: i for i, row in enumerate(e) if row[0] in (T['item'], T['mod'])}
    for it in items:
        if it['id'] in with_recipe:
            e.append([T['recipe'], item_idx[it['id']]])
    for c in load('creatures'):
        if c['variant'] != 'normal':
            continue
        kind = 'zombie' if c['kind'] == 'zombie' else 'animal'
        page = 'zumbis' if kind == 'zombie' else 'animais'
        e.append([T[kind], c['name_pt'], c['name_en'], ico(c.get('icon')), f"#{page}?c={q(c['id'])}", c['id']])
    for p in load('pois')['pois']:
        e.append([T['poi'], p['name_pt'], p['name_en'], ico(p.get('img')), f"#pois?poi={q(p['id'])}", p['id']])
    for tr in load('traders')['traders']:
        e.append([T['trader'], tr['name_pt'], tr['name_en'], '', f"#comerciantes?t={q(tr['id'])}", tr['id']])
    for a in load('perks'):
        for s in a.get('skills', []):
            for p in s.get('perks', []):
                e.append([T['perk'], p['name_pt'], p['name_en'], ico(p.get('icon') or a.get('icon')), f"#habilidades?q={q(p['name_en'])}", p['id']])
    for b in load('books'):
        e.append([T['bookmag'], b['name_pt'], b['name_en'], ico((next((it for it in items if it['id'] == (b['books'][0].get('item') if b['books'] else '')), {}) or {}).get('icon')),
                  f"#livros-revistas?tipo=livros&q={q(b['name_pt'])}", ''])
    for m in load('magazines'):
        if m.get('unlocks'):
            e.append([T['bookmag'], m['name_pt'], m['name_en'], ico(m.get('icon')), f"#livros-revistas?tipo=revistas&q={q(m['name_pt'])}", ''])
    for c in load('commands')['list']:
        e.append([T['command'], c['c'], c['c'], '', f"#comandos?q={q(c['c'])}", ' '.join(c['alt'] + [c['en'][:60]])])
    for row in e:   # nome EN igual ao PT: guarda vazio
        if len(row) > 2 and row[2] == row[1]:
            row[2] = ''
    OUT.write_text(json.dumps({'types': TYPES, 'e': e}, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(f'{len(e)} entradas -> {OUT.relative_to(ROOT)} ({OUT.stat().st_size // 1024} KB)')


if __name__ == '__main__':
    main()
