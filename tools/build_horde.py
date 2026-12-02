"""Gera assets/data/horde.json (página Horda / Lua de Sangue).

Fontes do jogo:
- Data/Config/gamestages.xml: spawner "BloodMoonHorde" (ondas por estágio de jogo) e <config> (fórmula do gamestage);
- Data/Config/entitygroups.xml: grupos feralHordeStageGS* (quais zumbis vêm em cada estágio);
- Data/Config/Localization.csv: nomes e descrições oficiais (PT/EN) das opções de Lua de Sangue;
- Assembly-CSharp.dll (lido com tools/dll_commands): valores padrão das opções (SandboxOptionManager.SetupOptions),
  fórmula do gamestage (texto do comando "gamestage") e anoitecer/amanhecer (GameUtils.CalcDuskDawnHours).
Nomes e ícones dos zumbis: assets/data/creatures.json (tools/build_data.py).

    python tools/build_horde.py
"""
from __future__ import annotations

import csv
import json
import re
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONFIG = Path(r'C:\Program Files (x86)\Steam\steamapps\common\7 Days To Die\Data\Config')
OUT = ROOT / 'assets' / 'data' / 'horde.json'

# padrões das opções de Lua de Sangue (SandboxOptionManager.SetupOptions na DLL)
DEFAULTS = {'BloodMoonFrequency': 7, 'BloodMoonRange': 0, 'BloodMoonEnemyCount': 8, 'BloodMoonWarning': 'goMorning'}
# GameUtils.CalcDuskDawnHours: com a luz do dia padrão (18 h) anoitece às 22:00 e amanhece às 04:00
DUSK, DAWN, DAYLIGHT = 22, 4, 18
# fórmula mostrada pelo próprio comando "gamestage" (ConsoleCmdGameStage)
GS_FORMULA = ('(((Player Level * (1 + Biome Modifier + Quest Modifier) + Days Alive) + Biome Bonus + Quest Bonus)'
              ' * Difficulty Bonus) * Global Game Stage Modifier')
LOC_KEYS = ['goBloodMoonFrequency', 'goBloodMoonRange', 'goBloodMoonWarning', 'goBloodMoonEnemyCount',
            'goZombieBMMove', 'goBlockDamageAIBM', 'goGlobalGSModifier', 'goBiomeGSModifier', 'goMorning', 'goEvening']
VARIANTS = ('Feral', 'Radiated', 'Charged', 'Infernal')


def loc() -> dict:
    out = {}
    want = set(LOC_KEYS) | {k + 'Desc' for k in LOC_KEYS}
    with open(CONFIG / 'Localization.csv', encoding='utf-8') as f:
        r = csv.reader(f)
        head = next(r)
        ie, ip = head.index('english'), head.index('brazilian')
        for row in r:
            if row and row[0] in want:
                out[row[0]] = {'en': row[ie].replace('\\n', '\n'), 'pt': (row[ip] if ip < len(row) else '').replace('\\n', '\n') or row[ie]}
    return out


def num(v, default=1) -> int:
    return int(str(v).replace(',', '')) if v not in (None, '') else default


def main() -> None:
    gs_root = ET.parse(CONFIG / 'gamestages.xml').getroot()
    cfg = gs_root.find('config').attrib
    spawner = [s for s in gs_root.iter('spawner') if s.get('name') == 'BloodMoonHorde'][-1]
    eg_root = ET.parse(CONFIG / 'entitygroups.xml').getroot()
    groups_xml = {g.get('name'): g for g in eg_root.iter('entitygroup')}
    creatures = {c['id']: c for c in json.loads((ROOT / 'assets' / 'data' / 'creatures.json').read_text(encoding='utf-8'))}

    used_groups = {}
    stages = []
    for st in spawner.findall('gamestage'):
        waves = []
        total = 0
        max_alive = 0
        for sp in st.findall('spawn'):
            n, ma = num(sp.get('num')), num(sp.get('maxAlive'))
            g = sp.get('group')
            used_groups[g] = True
            waves.append([g, n, ma])
            if n < 999:          # 999 / 65535 = "continua mandando até o amanhecer"
                total += n
            max_alive = max(max_alive, ma)
        stages.append({'gs': int(st.get('stage')), 'total': total, 'maxAlive': max_alive,
                       'endless': any(w[1] >= 999 for w in waves), 'waves': waves})

    groups = {}
    for g in used_groups:
        el = groups_xml.get(g)
        if el is None:
            continue
        ents = []
        for e in el.findall('e'):
            p = float(e.get('p') or e.get('prob') or 1)
            ents.append([e.get('n'), p])
        groups[g] = ents

    # zumbi -> primeiro estágio em que aparece na horda
    first = {}
    for st in stages:
        for g, *_ in st['waves']:
            for eid, _ in groups.get(g, []):
                first.setdefault(eid, st['gs'])

    def info(eid):
        c = creatures.get(eid)
        base = re.sub('(' + '|'.join(VARIANTS) + ')$', '', eid)
        variant = eid[len(base):] or 'normal'
        cb = c or creatures.get(base) or {}
        return {'id': eid, 'base': base, 'variant': variant.lower(),
                'name_pt': cb.get('name_pt', eid), 'name_en': cb.get('name_en', eid),
                'icon': (c or {}).get('photo') or cb.get('photo') or cb.get('icon') or '',
                'kind': cb.get('kind', 'zombie'), 'special': 'special' in (cb.get('flags') or []),
                'hp': (c or {}).get('hp') or cb.get('hp'), 'first': first[eid]}

    ents = sorted((info(e) for e in first), key=lambda x: (x['first'], x['name_en']))
    idx = {e['id']: i for i, e in enumerate(ents)}
    data = {
        'source': 'gamestages.xml (BloodMoonHorde), entitygroups.xml, Localization.csv, Assembly-CSharp.dll',
        'defaults': DEFAULTS,
        'time': {'dusk': DUSK, 'dawn': DAWN, 'daylight': DAYLIGHT},
        'gsFormula': GS_FORMULA,
        'config': {k: float(v) for k, v in cfg.items() if re.match(r'^[\d.]+$', v.strip())},
        'loc': loc(),
        'stages': stages,
        'entities': ents,
        # grupo -> [índice em entities, peso] (peso 1 omitido)
        'groups': {g: [[idx[e], p] if p != 1 else idx[e] for e, p in lst] for g, lst in groups.items()},
    }
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(f"{len(stages)} estágios, {len(groups)} grupos, {len(first)} criaturas -> {OUT.relative_to(ROOT)}")
    print('sem dados em creatures.json:', [e for e in first if e not in creatures][:30])


if __name__ == '__main__':
    main()
