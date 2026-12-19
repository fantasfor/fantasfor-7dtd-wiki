"""Gera páginas de entrada para o Google: item/<id>.html (itens principais) e zumbi/<id>.html (zumbis e animais).

Por quê: o site é uma página só com rotas "#" (index.html#itens?item=X) e o Google ignora tudo depois do "#".
Para um item aparecer na busca ele precisa de um endereço real. Cada página aqui é pequena (cerca de 3 KB), feita
só com HTML (título, descrição, ícone, atributos, receita e cartão para Discord/WhatsApp) e um botão
"Abrir na wiki" que abre o site com a janela do item já aberta. Não há redirecionamento automático, para o Google
indexar a própria página (redirecionar faria ele mostrar só a inicial).

Para não estourar o tamanho do site, entram só os tipos que as pessoas mais procuram: armas, ferramentas,
armaduras, mods, munição, explosivos, remédios, comidas, bebidas, veículos e estações (cerca de 430 itens), mais os
zumbis e animais (51). Blocos, livros soltos, recursos simples e peças ficam de fora (continuam achados pela busca
do site e pela página Itens). O build_seo.py coloca todas estas páginas no sitemap.xml.

    python tools/build_item_pages.py   (depois rode python tools/build_seo.py)
"""
from __future__ import annotations

import html
import json
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / 'assets' / 'data'
SITE_URL = 'https://fantasfor.github.io/fantasfor-7dtd-wiki/'
SITE_NAME = '7 Days to Die Fantasfor Wiki'
CATS = ['weapon_ranged', 'weapon_melee', 'tool', 'armor', 'mod', 'ammo', 'thrown', 'medical', 'food', 'drink',
        'vehicle', 'workstation']
STAT_PT = {'EntityDamage': 'Dano', 'BlockDamage': 'Dano a blocos', 'AttacksPerMinute': 'Ataques por minuto',
           'RoundsPerMinute': 'Disparos por minuto', 'MagazineSize': 'Pente', 'MaxRange': 'Alcance',
           'DegradationMax': 'Durabilidade', 'ModSlots': 'Espaços de mod', 'PhysicalDamageResist': 'Resistência física',
           'ElementalDamageResist': 'Resistência elemental', 'CarryCapacity': 'Capacidade de carga'}
CSS = ('body{margin:0;background:#0b0a09;color:#f3efe8;font:16px/1.55 Inter,Arial,sans-serif}'
       'main{max-width:720px;margin:0 auto;padding:28px 16px}a{color:#e07a7d}'
       '.top{display:flex;gap:16px;align-items:center}.top img{width:96px;height:96px;object-fit:contain;'
       'background:#191a1a;border:1px solid #3a3d40}h1{margin:0;font:700 1.6rem Cinzel,Georgia,serif}'
       'h2{font-size:1.05rem;color:#e5484d}small{color:#b6a993}table{border-collapse:collapse}'
       'td,th{padding:4px 10px 4px 0;text-align:left}.btn{display:inline-block;margin:18px 0;padding:10px 18px;'
       'border:1px solid #c24a4e;background:#191a1a;color:#f3efe8;text-decoration:none;font-weight:700}')


def load(name):
    return json.loads((DATA / f'{name}.json').read_text(encoding='utf-8'))


def e(s) -> str:
    return html.escape(str(s or ''), quote=True)


def num(v) -> str:
    return (f'{v:.1f}'.rstrip('0').rstrip('.') if isinstance(v, float) else str(v)).replace('.', ',')


def rng(arr, stat) -> str:
    suf = '%' if stat.endswith('Resist') else ''
    a, b = arr[0], arr[-1]
    return f'{num(a)}{suf}' if a == b else f'{num(a)}{suf} – {num(b)}{suf}'


def short(s: str, n: int = 150) -> str:
    s = ' '.join((s or '').split())
    return s if len(s) <= n else s[:n].rsplit(' ', 1)[0] + '…'


def page(*, url, title, desc, image, crumbs, h1, sub, body, app_href, button):
    ld = {'@context': 'https://schema.org', '@graph': [
        {'@type': 'WebPage', '@id': url + '#webpage', 'url': url, 'name': title, 'description': desc,
         'inLanguage': 'pt-BR', 'isPartOf': {'@type': 'WebSite', 'name': SITE_NAME, 'url': SITE_URL},
         **({'primaryImageOfPage': {'@type': 'ImageObject', 'url': SITE_URL + image}} if image else {})},
        {'@type': 'BreadcrumbList', 'itemListElement': [
            {'@type': 'ListItem', 'position': i + 1, 'name': n, 'item': u} for i, (n, u) in enumerate(crumbs)]}]}
    nav = ' › '.join(f'<a href="{e(u.replace(SITE_URL, "../"))}">{e(n)}</a>' for n, u in crumbs[:-1]) + f' › {e(crumbs[-1][0])}'
    return f'''<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{e(title)}</title>
<meta name="description" content="{e(desc)}">
<link rel="canonical" href="{e(url)}">
<meta property="og:site_name" content="{e(SITE_NAME)}">
<meta property="og:title" content="{e(h1)} — 7 Days to Die">
<meta property="og:description" content="{e(desc)}">
<meta property="og:type" content="website">
<meta property="og:url" content="{e(url)}">
{f'<meta property="og:image" content="{e(SITE_URL + image)}">' if image else ''}
<meta name="twitter:card" content="summary">
<link rel="icon" type="image/png" sizes="32x32" href="../assets/img/favicon-32.png"><link rel="icon" type="image/png" sizes="192x192" href="../assets/img/favicon-192.png"><link rel="apple-touch-icon" href="../assets/img/favicon-180.png">
<script type="application/ld+json">{json.dumps(ld, ensure_ascii=False)}</script>
<style>{CSS}</style>
</head>
<body>
<main>
<p><small>{nav}</small></p>
<div class="top">{f'<img src="../{e(image)}" alt="" width="96" height="96">' if image else ''}<div><h1>{e(h1)}</h1><small>{e(sub)}</small></div></div>
{body}
<a class="btn" href="{e(app_href)}">{e(button)}</a>
</main>
</body>
</html>
'''


def main() -> None:
    items = load('items')
    by_id = {x['id']: x for x in items}
    meta = load('meta')
    recipes = {}
    for r in load('recipes'):
        recipes.setdefault(r['item'], r)
    benches = load('benches')
    weapons = {w['id']: w for w in load('weapons')}
    pieces = {p['id']: p for s in load('armor-sets') for p in s['pieces']}
    cat_name = {k: v['pt'] for k, v in meta['categories'].items()}
    unlock = meta.get('unlocks', {})

    for d in ('item', 'zumbi'):
        shutil.rmtree(ROOT / d, ignore_errors=True)
        (ROOT / d).mkdir()

    n_items = 0
    for it in items:
        if it.get('cat') not in CATS:
            continue
        iid = it['id']
        name, name_en = it['name_pt'], it['name_en']
        cat = cat_name.get(it['cat'], '')
        desc_pt = it.get('desc_pt') or ''
        parts = []
        if desc_pt:
            parts.append(f'<p>{e(desc_pt).replace(chr(10), "<br>")}</p>')
        stats = (weapons.get(iid) or {}).get('stats') or (pieces.get(iid) or {}).get('stats') or {}
        rows = [(STAT_PT.get(k, k), rng(v, k)) for k, v in stats.items() if k in STAT_PT and v]
        if rows:
            parts.append('<h2>Atributos (qualidade 1 → 6)</h2><table>' + ''.join(f'<tr><th>{e(a)}</th><td>{e(b)}</td></tr>' for a, b in rows) + '</table>')
        r = recipes.get(iid)
        rec_txt = ''
        if r:
            ings = [f"{by_id.get(g['ids'][0], {}).get('name_pt', g['ids'][0])} ×{g['n']}" for g in r['ing']]
            where = ', '.join(benches[b]['name_pt'] for b in r.get('benches', []) if b in benches)
            parts.append('<h2>Receita</h2><ul>' + ''.join(f'<li>{e(x)}</li>' for x in ings) + '</ul>'
                         + (f'<p><small>Fabricar em: {e(where)}</small></p>' if where else ''))
            rec_txt = ' Receita: ' + ', '.join(ings[:3]) + ('…' if len(ings) > 3 else '') + '.'
        unl = [unlock[u]['name_pt'] for u in it.get('unlockedBy', []) if u in unlock]
        if unl:
            parts.append(f'<p><small>Liberado por: {e(", ".join(unl))}</small></p>')
        if it.get('desc_en'):
            parts.append(f'<p><small>{e(name_en)}: {e(short(it["desc_en"], 220))}</small></p>')
        url = f'{SITE_URL}item/{iid}.html'
        desc = short(f'{cat} de 7 Days to Die. {desc_pt}', 120) + rec_txt
        (ROOT / 'item' / f'{iid}.html').write_text(page(
            url=url, title=f'{name} ({name_en}) — 7 Days to Die | Fantasfor Wiki' if name != name_en else f'{name} — 7 Days to Die | Fantasfor Wiki',
            desc=short(desc, 155), image=it.get('icon', ''),
            crumbs=[(SITE_NAME, SITE_URL), ('Itens e Receitas', SITE_URL + 'itens.html'), (name, url)],
            h1=name, sub=f'{name_en} · {cat}', body='\n'.join(parts),
            app_href=f'../#itens?item={iid}', button='Abrir na wiki: janela completa, onde achar no mapa e mais'),
            encoding='utf-8', newline='\n')
        n_items += 1

    n_cr = 0
    for c in load('creatures'):
        if c['variant'] != 'normal':
            continue
        zombie = c['kind'] == 'zombie'
        sec, sec_url = ('Zumbis', 'zumbis.html') if zombie else ('Animais', 'animais.html')
        url = f'{SITE_URL}zumbi/{c["id"]}.html'
        facts = [(k, v) for k, v in (('Vida', c.get('hp')), ('XP', c.get('xp')), ('Velocidade', c.get('speed'))) if v]
        harvest = ', '.join(f"{by_id.get(h['id'], {}).get('name_pt', h['id'])} ×{h['n']}" for h in c.get('harvest') or [])
        body = ('<table>' + ''.join(f'<tr><th>{e(a)}</th><td>{e(num(b))}</td></tr>' for a, b in facts) + '</table>'
                + (f'<h2>Ao esquartejar</h2><p>{e(harvest)}</p>' if harvest else ''))
        kind = 'Zumbi' if zombie else 'Animal'
        desc = f'{kind} de 7 Days to Die: ' + ', '.join(f'{a.lower()} {num(b)}' for a, b in facts) + (f'. Dá {harvest}.' if harvest else '.')
        (ROOT / 'zumbi' / f'{c["id"]}.html').write_text(page(
            url=url, title=f'{c["name_pt"]} — {kind} de 7 Days to Die | Fantasfor Wiki',
            desc=short(desc, 155), image=c.get('photo') or c.get('icon', ''),
            crumbs=[(SITE_NAME, SITE_URL), (sec, SITE_URL + sec_url), (c['name_pt'], url)],
            h1=c['name_pt'], sub=f'{c["name_en"]} · {kind}', body=body,
            app_href=f'../#{"zumbis" if zombie else "animais"}?c={c["id"]}', button='Abrir na wiki: todas as versões e detalhes'),
            encoding='utf-8', newline='\n')
        n_cr += 1

    size = sum(p.stat().st_size for d in ('item', 'zumbi') for p in (ROOT / d).glob('*.html'))
    print(f'{n_items} itens em item/, {n_cr} criaturas em zumbi/ ({size // 1024} KB no total)')


if __name__ == '__main__':
    main()
