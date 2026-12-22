"""Gera o SEO do site (Google), igual ao Soulmask Fantasfor Wiki: uma página real por seção,
sitemap.xml e robots.txt.

O site usa rotas com "#" (index.html#mapa). O Google ignora tudo depois do "#", então para cada
seção existir na busca ela precisa de um endereço próprio. Este script cria, na raiz, um arquivo
por seção (mapa.html, itens.html, ...) que é uma cópia do index.html com título, descrição e
endereço canônico próprios. Ao abrir, o main.js mostra a seção certa e troca o endereço para ./#mapa.

Rode depois de adicionar/renomear páginas ou mudar textos abaixo:
    python tools/build_seo.py
"""
from __future__ import annotations

import datetime as _dt
import html
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE_URL = 'https://fantasfor.github.io/fantasfor-7dtd-wiki/'
SITE_NAME = '7 Days to Die Fantasfor Wiki'
OG_IMAGE_FILE = ROOT / 'assets' / 'img' / 'og-banner.jpg'   # opcional (1200x630)
OG_IMAGE = SITE_URL + 'assets/img/og-banner.jpg?v=2'
OG_IMAGE_SIZE = (1200, 630)

# Código de verificação do Google Search Console (só o valor de content="..."), quando houver.
GOOGLE_SITE_VERIFICATION = ''

ROOT_SITE = {'@type': 'WebSite', 'name': SITE_NAME, 'url': 'https://fantasfor.github.io/'}
TITLE_SUFFIX = ' | Fantasfor Wiki'
MAX_TITLE, MAX_DESC = 60, 155

# página (pages/<nome>.html) -> (nome curto, título para o Google, descrição para o Google)
PAGES: dict[str, tuple[str, str, str]] = {
    'home': ('Início', '7 Days to Die Wiki PT-BR: mapa, itens, builds',
             'Wiki de 7 Days to Die em português e inglês: mapa interativo, itens e receitas, armas, mods, '
             'perks, zumbis e Builder Maker, com dados do jogo.'),
    'mapa': ('Mapa interativo', 'Mapa interativo 7 Days to Die (Navezgane)',
             'Mapa de Navezgane com cidades, POIs, traders, zumbis de cada local e loot. Procure um item e veja '
             'onde encontrar.'),
    'itens': ('Itens e receitas', '7 Days to Die itens e receitas (crafting)',
              'Todos os itens e receitas de 7 Days to Die: materiais, bancada, tempo, como liberar e atributos.'),
    'builder-maker': ('Builder Maker', '7 Days to Die Builder Maker: monte sua build',
                      'Monte e compartilhe builds de 7 Days to Die: perks, armadura, armas, mods e comidas, com o '
                      'status total calculado.'),
    'bancada-armas': ('Bancada de armas', '7 Days to Die bancada de armas: mods',
                      'Monte sua arma com mods em 7 Days to Die e veja dano, cadência e cada atributo mudar, seguindo '
                      'as regras do jogo.'),
    'bancada': ('Bancada de trabalho', '7 Days to Die árvore de fabricação',
                'Árvore completa de fabricação de qualquer item de 7 Days to Die: materiais, bancadas e total de '
                'recursos.'),
    'armas': ('Armas', '7 Days to Die armas: dano e atributos',
              'Todas as armas de 7 Days to Die com dano, cadência, pente, alcance e durabilidade por qualidade.'),
    'armaduras': ('Armaduras', '7 Days to Die armaduras: conjuntos e bônus',
                  'Todos os conjuntos de armadura de 7 Days to Die com peças, resistências e bônus de conjunto.'),
    'alimentos': ('Comidas e remédios', '7 Days to Die comidas e remédios: efeitos',
                  'Comidas, bebidas e remédios de 7 Days to Die com fome, sede, vida, bônus e duração de cada efeito.'),
    'cozinha': ('Cozinha', '7 Days to Die cozinha: receitas de comida',
                'Receitas de comidas e bebidas de 7 Days to Die: ingredientes, fogueira, panela ou grelha, tempo, '
                'efeitos e o que dá para fazer com o que você tem.'),
    'comerciantes': ('Comerciantes e missões', '7 Days to Die traders e missões',
                     'Traders de 7 Days to Die: onde ficam, horário, o que vendem e compram, reset do estoque; '
                     'missões por tier, como subir de tier e recompensas.'),
    'zumbis': ('Zumbis', '7 Days to Die zumbis: vida e dano',
               'Todos os zumbis de 7 Days to Die com vida, dano, velocidade, variantes e o que deixam ao morrer.'),
    'animais': ('Animais', '7 Days to Die animais: vida e o que dão',
                'Animais de 7 Days to Die: vida, dano, comportamento e o que dão ao esquartejar.'),
    'habilidades': ('Habilidades (Perks)', '7 Days to Die perks: todas as habilidades',
                    'Todos os perks de 7 Days to Die por atributo, com o efeito de cada nível e o nível necessário.'),
    'livros-revistas': ('Livros e revistas', '7 Days to Die livros e revistas',
                        'Livros e revistas de 7 Days to Die: o bônus de cada volume e da coleção, e o que cada revista '
                        'libera e quantas ler.'),
    'mods': ('Mods', '7 Days to Die mods: efeitos e armas',
             'Todos os mods de 7 Days to Die: efeito por qualidade e em quais armas, ferramentas e armaduras '
             'cada um encaixa.'),
    'construcao': ('Guia de construção', '7 Days to Die guia de construção e blocos',
                   'Como a sustentação funciona em 7 Days to Die: HP, massa e distância máxima de cada bloco, custo '
                   'de upgrade e dicas de base para a horda.'),
    'recursos': ('Recursos', '7 Days to Die recursos: onde achar minérios',
                 'Onde achar ferro, chumbo, carvão, nitrato, xisto, argila, areia, pedra e madeira em 7 Days to Die: '
                 'bioma, quanto cada bloco dá e a forja.'),
    'sucatear': ('Sucatear o mapa', '7 Days to Die: sucata de cada objeto',
                 'O que cai ao desmontar carros, ar-condicionado, geladeiras, pias e canos em 7 Days to Die, com cada '
                 'ferramenta, e em quais POIs achar.'),
    'pois': ('POIs (construções)', '7 Days to Die POIs: lista de construções',
             'Todos os POIs de 7 Days to Die: dificuldade, tamanho, missões, zumbis e contêineres de loot, com '
             'bioma e mapa de Navezgane.'),
    'comandos': ('Comandos de console', '7 Days to Die comandos de console e admin',
                 'Todos os comandos de console de 7 Days to Die: dm, giveself, spawnentity, settime, teleport, kick, '
                 'ban, sg e mais, com sintaxe e exemplo.'),
    'horda': ('Horda / Lua de Sangue', '7 Days to Die Lua de Sangue e horda',
              'Lua de Sangue de 7 Days to Die: quando vem, quantos zumbis e quais por gamestage, zumbis especiais '
              'e dicas de base.'),
    'eletricidade': ('Eletricidade e armadilhas', '7 Days to Die eletricidade, geradores e armadilhas',
                     'Eletricidade em 7 Days to Die: gerador, bateria e painel solar, quanto cada aparelho gasta, '
                     'sensores, relés e o dano das armadilhas, com dados do jogo.'),
    'agricultura': ('Agricultura', '7 Days to Die agricultura: plantar e colher',
                    'Como plantar em 7 Days to Die: canteiro, tempo de crescimento, quanto cada planta rende e os '
                    'bônus do perk e da armadura de fazendeiro.'),
    'clima': ('Clima e temperatura', '7 Days to Die clima, tempestades e temperatura',
              'Clima de 7 Days to Die por bioma: chance de chuva, neblina e neve, temperaturas, tempestades e os '
              'efeitos de calor e frio.'),
    'veiculos': ('Veículos', '7 Days to Die veículos: velocidade e combustível',
                 'Todos os veículos de 7 Days to Die: velocidade, combustível, assentos, bagageiro, vida e encaixes '
                 'de mod.'),
    'tier-list': ('Tier List', '7 Days to Die tier list de armas e perks',
                  'Monte e publique sua tier list de 7 Days to Die: armas, armaduras, perks e mods de A a E, com '
                  'avaliações e comentários da comunidade.'),
    'comunidade': ('Comunidade', '7 Days to Die builds da comunidade',
                   'Builds, tier lists e servidores de 7 Days to Die publicados pelos jogadores, com estrelas e comentários.'),
    'servidores': ('Servidores', '7 Days to Die servidores ao vivo',
                   'Servidores de 7 Days to Die com status ao vivo pela Steam: jogadores online, região, PvE/PvP, '
                   'vanilla ou mods. Divulgue o seu.'),
    'apoie': ('Apoie', 'Apoie a Fantasfor Wiki de 7 Days to Die',
              'Apoie a 7 Days to Die Fantasfor Wiki e ajude a manter o site atualizado.'),
    'reportar': ('Reportar', 'Reportar erro ou sugestão (7 Days to Die)',
                 'Encontrou um erro ou tem uma sugestão para a wiki de 7 Days to Die? Envie por aqui.'),
}

# Card das redes sociais (og:* e twitter:*): em inglês, para o público internacional
OG_EN: dict[str, tuple[str, str]] = {
    'home': ('7 Days to Die Wiki — Interactive Map, Builds & Crafting',
             'Free 7 Days to Die wiki in English & Portuguese: Navezgane map with POI loot, build planner, '
             'weapon mods, perks, zombies and recipes — straight from game data.'),
    'mapa': ('7 Days to Die Interactive Map — Navezgane POIs & Loot',
             'Every town, POI and trader in Navezgane with zombie counts and loot. Search an item to see where to find it.'),
    'itens': ('7 Days to Die Items & Recipes — Crafting Database',
              'Every 7 Days to Die item and recipe: materials, workbench, crafting time and how to unlock it.'),
    'builder-maker': ('7 Days to Die Build Planner — Perks, Armor, Weapons, Mods',
                      'Plan and share your 7 Days to Die build with perks, armor, weapons, mods and food — total stats calculated.'),
    'bancada-armas': ('7 Days to Die Weapon Mod Builder',
                      'Build your weapon with mods and watch damage, fire rate and every stat change, following the game rules.'),
    'bancada': ('7 Days to Die Crafting Tree Calculator',
                'See the full crafting tree of any 7 Days to Die item down to raw materials.'),
    'armas': ('7 Days to Die Weapons — Damage & Stats',
              'Every 7 Days to Die weapon with damage, fire rate, magazine, range and durability by quality.'),
    'armaduras': ('7 Days to Die Armor Sets — Stats & Set Bonuses',
                  'All 7 Days to Die armor sets with pieces, resistances and set bonuses.'),
    'alimentos': ('7 Days to Die Food & Medicine — Buffs & Duration',
                  'Every 7 Days to Die food, drink and medicine with its buffs and duration.'),
    'cozinha': ('7 Days to Die Cooking Recipes — What Can I Make?',
                'Every 7 Days to Die food and drink recipe: ingredients, campfire, pot or grill, time, effects '
                'and what you can cook with what you have.'),
    'comerciantes': ('7 Days to Die Traders & Quests — Stock, Tiers, Rewards',
                     'Every 7 Days to Die trader: location, hours, what they sell and buy, stock reset; quest '
                     'types by tier, how to tier up and rewards.'),
    'zumbis': ('7 Days to Die Zombies — Health & Damage',
               'Every 7 Days to Die zombie with health, damage, speed, variants and drops.'),
    'animais': ('7 Days to Die Animals — Stats & Harvest',
                'Every 7 Days to Die animal: health, damage, behavior and harvest.'),
    'habilidades': ('7 Days to Die Perks — Every Skill & Level',
                    'Every 7 Days to Die perk by attribute, with each level effect and required level.'),
    'livros-revistas': ('7 Days to Die Books & Magazines — Bonuses & Unlocks',
                        'Every 7 Days to Die book collection with volume and completion bonuses, and what each '
                        'magazine unlocks and how many you need.'),
    'mods': ('7 Days to Die Mods — Effects & Compatible Weapons',
             'Every 7 Days to Die mod: effect by quality and which weapons, tools and armor it fits.'),
    'construcao': ('7 Days to Die Building Guide — Structural Integrity & Block HP',
                   'How structural integrity works in 7 Days to Die: HP, mass and max span of every block, upgrade '
                   'costs and horde base tips.'),
    'recursos': ('7 Days to Die Resources — Where to Find Every Ore',
                 'Where to find iron, lead, coal, nitrate, oil shale, clay, sand, stone and wood in 7 Days to Die: biome, '
                 'amount per block and forge.'),
    'sucatear': ('7 Days to Die Salvage Guide — What Every Object Drops',
                 'What cars, AC units, fridges, sinks and pipes drop in 7 Days to Die with each tool, and which POIs have them.'),
    'pois': ('7 Days to Die POI List — Tiers, Quests, Zombies & Loot',
             'Every 7 Days to Die POI: difficulty tier, size, quests, zombies and loot containers, with Navezgane biome and map.'),
    'comandos': ('7 Days to Die Console Commands — Admin & Cheats List',
                 'Every 7 Days to Die console command: dm, giveself, spawnentity, settime, teleport, kick, ban, sg and '
                 'more, with syntax, examples and permissions.'),
    'horda': ('7 Days to Die Blood Moon — Horde Size by Game Stage',
              'When the 7 Days to Die Blood Moon comes, how many zombies and which ones by game stage, special '
              'zombies and base tips.'),
    'eletricidade': ('7 Days to Die Electricity & Traps — Power, Generators, Damage',
                     'How power works in 7 Days to Die: generator, battery and solar banks, what each device uses, '
                     'sensors, relays and trap damage.'),
    'agricultura': ('7 Days to Die Farming — Growth Time & Harvest',
                    'How to farm in 7 Days to Die: farm plots, growth time, harvest per crop and perk and farmer armor bonuses.'),
    'clima': ('7 Days to Die Weather, Storms & Temperature by Biome',
              'Weather chances, temperatures and storms for every 7 Days to Die biome, plus hot and cold effects.'),
    'veiculos': ('7 Days to Die Vehicles — Speed, Fuel, Storage',
                 'Every 7 Days to Die vehicle: speed, fuel, seats, storage, health and mod slots.'),
    'tier-list': ('7 Days to Die Tier List Maker — Weapons, Armor, Perks, Mods',
                  'Rank 7 Days to Die weapons, armor sets, perks and mods from A to E, publish your list and rate others.'),
    'comunidade': ('7 Days to Die Community Builds & Tier Lists',
                   'Builds, tier lists and servers shared by 7 Days to Die players, with star ratings and comments.'),
    'servidores': ('7 Days to Die Server List — Live Status from Steam',
                   '7 Days to Die servers with live players from Steam, region, PvE/PvP, vanilla or modded. List yours.'),
    'apoie': ('Support the 7 Days to Die Fantasfor Wiki', 'Help keep the free 7 Days to Die Fantasfor Wiki updated.'),
    'reportar': ('Report a Bug or Suggest an Idea — 7 Days to Die Wiki',
                 'Found a mistake or have an idea for the 7 Days to Die wiki? Send it here.'),
}

PRIORITY = {'home': '1.0', 'mapa': '0.9', 'itens': '0.9', 'builder-maker': '0.9', 'bancada-armas': '0.8',
            'habilidades': '0.8', 'armas': '0.8', 'mods': '0.8', 'apoie': '0.3', 'reportar': '0.3'}


def page_url(page: str) -> str:
    return SITE_URL if page == 'home' else f'{SITE_URL}{page}.html'


def full_title(page: str) -> str:
    return PAGES[page][1] + TITLE_SUFFIX


def structured_data(page: str) -> dict:
    name, _title, desc = PAGES[page]
    url = page_url(page)
    webpage = {'@type': 'CollectionPage' if page == 'home' else 'WebPage', '@id': url + '#webpage', 'url': url,
               'name': full_title(page), 'description': desc, 'inLanguage': 'pt-BR', 'isPartOf': ROOT_SITE}
    if OG_IMAGE_FILE.exists():
        webpage['primaryImageOfPage'] = {'@type': 'ImageObject', 'url': OG_IMAGE}
    graph = [webpage]
    if page == 'home':
        graph.append({'@type': 'ItemList', '@id': url + '#sections', 'name': 'Seções da ' + SITE_NAME,
                      'itemListElement': [{'@type': 'SiteNavigationElement', 'position': i, 'name': PAGES[p][0],
                                           'description': PAGES[p][2], 'url': page_url(p)}
                                          for i, p in enumerate((p for p in PAGES if p != 'home'), start=1)]})
        webpage['mainEntity'] = {'@id': url + '#sections'}
    else:
        graph.append({'@type': 'BreadcrumbList', '@id': url + '#breadcrumb', 'itemListElement': [
            {'@type': 'ListItem', 'position': 1, 'name': SITE_NAME, 'item': SITE_URL},
            {'@type': 'ListItem', 'position': 2, 'name': name, 'item': url}]})
        webpage['breadcrumb'] = {'@id': url + '#breadcrumb'}
    return {'@context': 'https://schema.org', '@graph': graph}


def head_block(page: str) -> str:
    _name, _title, desc = PAGES[page]
    title = full_title(page)
    og_title, og_desc = OG_EN.get(page, (title, desc))
    url = page_url(page)
    e = lambda s: html.escape(s, quote=True)  # noqa: E731
    ld = json.dumps(structured_data(page), ensure_ascii=False).replace('</', '<\\/')
    lines = [
        f'<title>{e(title)}</title>',
        f'<meta name="description" content="{e(desc)}">',
        f'<link rel="canonical" href="{e(url)}">',
        '<meta name="robots" content="index,follow">',
    ]
    if GOOGLE_SITE_VERIFICATION:
        lines.append(f'<meta name="google-site-verification" content="{e(GOOGLE_SITE_VERIFICATION)}">')
    lines += [
        f'<meta property="og:site_name" content="{e(SITE_NAME)}">',
        f'<meta property="og:title" content="{e(og_title)}">',
        f'<meta property="og:description" content="{e(og_desc)}">',
        '<meta property="og:type" content="website">',
        f'<meta property="og:url" content="{e(url)}">',
        '<meta property="og:locale" content="pt_BR">',
        '<meta property="og:locale:alternate" content="en_US">',
        f'<meta name="twitter:card" content="{"summary_large_image" if OG_IMAGE_FILE.exists() else "summary"}">',
        f'<meta name="twitter:title" content="{e(og_title)}">',
        f'<meta name="twitter:description" content="{e(og_desc)}">',
    ]
    if OG_IMAGE_FILE.exists():
        lines += [
            f'<meta property="og:image" content="{e(OG_IMAGE)}">',
            '<meta property="og:image:type" content="image/jpeg">',
            f'<meta property="og:image:width" content="{OG_IMAGE_SIZE[0]}">',
            f'<meta property="og:image:height" content="{OG_IMAGE_SIZE[1]}">',
            f'<meta name="twitter:image" content="{e(OG_IMAGE)}">',
        ]
    lines.append(f'<script type="application/ld+json">{ld}</script>')
    return '\n'.join('  ' + ln for ln in lines)


def prerender_block(page: str) -> str:
    """Texto para os buscadores, já no HTML (invisível pelo CSS .seo-prerender; o main.js troca pela página)."""
    name, title, desc = PAGES[page]
    e = html.escape
    crumb = '' if page == 'home' else f'<p><a href="./">{e(SITE_NAME)}</a> › {e(name)}</p>'
    links = ''.join(f'<li><a href="{"./" if p == "home" else p + ".html"}">{e(PAGES[p][0])}</a></li>'
                    for p in PAGES if p != page)
    return (f'          <div class="view seo-prerender">{crumb}<h1>{e(title)}</h1>'
            f'<p>{e(desc)}</p><nav aria-label="{e(SITE_NAME)}"><ul>{links}</ul></nav></div>')


def lastmod(page: str) -> str:
    f = ROOT / ('assets/data/updates.json' if page == 'home' else f'pages/{page}.html')
    return _dt.date.fromtimestamp(f.stat().st_mtime).isoformat() if f.exists() else _dt.date.today().isoformat()


def replace_between(text: str, start: str, end: str, body: str) -> str:
    pat = re.compile(rf'(<!-- {start}[^>]*-->)(.*?)(\s*<!-- {end} -->)', re.S)
    if not pat.search(text):
        raise SystemExit(f'Marcador <!-- {start} --> não encontrado no index.html')
    return pat.sub(lambda m: f'{m.group(1)}\n{body}{m.group(3)}', text, count=1)


# endereços antigos de páginas que foram juntadas: arquivo pequeno que leva à página nova (já no filtro certo),
# com canonical apontando para ela e noindex (o Google passa a mostrar só a página nova)
REDIRECTS: dict[str, tuple[str, str]] = {
    'livros': ('livros-revistas', 'tipo=livros'),
    'revistas': ('livros-revistas', 'tipo=revistas'),
}


def redirect_html(old: str, new: str, query: str) -> str:
    url = page_url(new)
    target = f'./#{new}?{query}'
    return ('<!DOCTYPE html>\n<html lang="pt-BR">\n<head>\n<meta charset="utf-8">\n'
            f'<title>{html.escape(full_title(new))}</title>\n'
            f'<link rel="canonical" href="{html.escape(url)}">\n'
            '<meta name="robots" content="noindex, follow">\n'
            f'<meta http-equiv="refresh" content="0; url={html.escape(target)}">\n'
            f'<script>location.replace({json.dumps(target)});</script>\n'
            f'</head>\n<body><p><a href="{html.escape(target)}">{html.escape(PAGES[new][0])}</a></p></body>\n</html>\n')


def render(template: str, page: str) -> str:
    out = replace_between(template, 'SEO:START', 'SEO:END', head_block(page))
    return replace_between(out, 'PRERENDER:START', 'PRERENDER:END', prerender_block(page))


def main() -> None:
    index = ROOT / 'index.html'
    template = index.read_text(encoding='utf-8-sig')
    for p in PAGES:
        t, d = full_title(p), PAGES[p][2]
        if len(t) > MAX_TITLE or len(d) > MAX_DESC:
            print(f'Aviso: {p}: título {len(t)}/{MAX_TITLE}, descrição {len(d)}/{MAX_DESC}')
    if len({full_title(p) for p in PAGES}) != len(PAGES):
        raise SystemExit('Há títulos repetidos em PAGES')
    missing = [p for p in PAGES if not (ROOT / 'pages' / f'{p}.html').exists()]
    if missing:
        raise SystemExit(f'Páginas sem arquivo em pages/: {missing}')
    extra = sorted(p.stem for p in (ROOT / 'pages').glob('*.html') if p.stem not in PAGES)
    if extra:
        print('Aviso: páginas sem título/descrição em PAGES (não entram no Google):', extra)

    index.write_text(render(template, 'home'), encoding='utf-8', newline='\n')
    for page in PAGES:
        if page != 'home':
            (ROOT / f'{page}.html').write_text(render(template, page), encoding='utf-8', newline='\n')
    for old, (new, query) in REDIRECTS.items():
        (ROOT / f'{old}.html').write_text(redirect_html(old, new, query), encoding='utf-8', newline='\n')

    urls = '\n'.join(
        f'  <url><loc>{page_url(p)}</loc><lastmod>{lastmod(p)}</lastmod><priority>{PRIORITY.get(p, "0.6")}</priority></url>'
        for p in PAGES)
    # páginas de entrada de itens e zumbis (tools/build_item_pages.py)
    extra_pages = sorted(p for d in ('item', 'zumbi') for p in (ROOT / d).glob('*.html'))
    if extra_pages:
        urls += '\n' + '\n'.join(
            f'  <url><loc>{SITE_URL}{p.parent.name}/{p.name}</loc>'
            f'<lastmod>{_dt.date.fromtimestamp(p.stat().st_mtime).isoformat()}</lastmod><priority>0.5</priority></url>'
            for p in extra_pages)
    (ROOT / 'sitemap.xml').write_text(
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        f'{urls}\n</urlset>\n', encoding='utf-8', newline='\n')
    (ROOT / 'robots.txt').write_text(
        f'User-agent: *\nAllow: /\n\nSitemap: {SITE_URL}sitemap.xml\n', encoding='utf-8', newline='\n')
    print(f'OK: index.html + {len(PAGES) - 1} páginas, sitemap.xml e robots.txt gerados.')


if __name__ == '__main__':
    main()
