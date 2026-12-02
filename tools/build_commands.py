"""Gera assets/data/commands.json (página Comandos) a partir da DLL do jogo.

Os comandos de console ficam em Assembly-CSharp.dll, em classes que herdam de ConsoleCmdAbstract. O .NET Framework do
Windows não consegue carregar essas classes (usam recursos novos do C#), então o leitor em tools/dll_commands/Program.cs
lê só os metadados e o IL de cada método (getCommands, getDescription, getHelp, DefaultPermissionLevel...) com
System.Reflection.Metadata do .NET 8. Ele é compilado aqui com o csc do Windows contra o runtime do .NET 8 e
executado com "dotnet" (só o runtime é necessário, não o SDK).

Textos em português, categorias e exemplos: tools/commands_text.py.

    python tools/build_commands.py
"""
from __future__ import annotations

import glob
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'tools'))
from commands_text import CATS, T  # noqa: E402

GAME = Path(r'C:\Program Files (x86)\Steam\steamapps\common\7 Days To Die')
DLL = GAME / '7DaysToDie_Data' / 'Managed' / 'Assembly-CSharp.dll'
CSC = Path(r'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe')
OUT = ROOT / 'assets' / 'data' / 'commands.json'


def read_dll() -> list[dict]:
    rts = sorted(glob.glob(r'C:\Program Files\dotnet\shared\Microsoft.NETCore.App\8.*'))
    if not rts:
        sys.exit('Precisa do runtime .NET 8 (Microsoft.NETCore.App 8.x).')
    rt = rts[-1]
    tmp = Path(tempfile.mkdtemp(prefix='cmdx'))
    refs = ['System.Private.CoreLib', 'System.Runtime', 'System.Reflection.Metadata', 'System.Collections',
            'System.Console', 'System.Collections.Immutable', 'System.Runtime.Extensions', 'System.IO']
    subprocess.run([str(CSC), '/nologo', '/nostdlib', '/noconfig', f'/out:{tmp / "cmdx.dll"}', '/target:exe',
                    *[f'/r:{rt}\\{r}.dll' for r in refs], str(ROOT / 'tools' / 'dll_commands' / 'Program.cs')], check=True)
    (tmp / 'cmdx.runtimeconfig.json').write_text(json.dumps({'runtimeOptions': {
        'tfm': 'net8.0', 'framework': {'name': 'Microsoft.NETCore.App', 'version': '8.0.0'}}}), encoding='ascii')
    subprocess.run(['dotnet', str(tmp / 'cmdx.dll'), str(DLL), str(tmp / 'raw.json')], check=True)
    return json.loads((tmp / 'raw.json').read_text(encoding='utf-8'))


def main() -> None:
    raw = read_dll()
    by = {x['type']: x for x in raw}

    def meth(x, name):
        while x:
            if name in x['methods']:
                return x['methods'][name]
            x = by.get(x['base'])
        return None

    def strs(ops):
        return [o[2:] for o in (ops or []) if o.startswith('S:')]

    def num(ops, default):
        vals = [int(o[2:]) for o in (ops or []) if o.startswith('I:')]
        return vals[-1] if vals else default

    out = []
    missing = []
    for x in raw:
        if x['abstract']:
            continue
        names = strs(meth(x, 'getCommands'))
        if not names:
            continue
        c = names[0]
        desc = ' '.join(strs(meth(x, 'getDescription'))).strip()
        help_ = ''.join(strs(meth(x, 'getHelp'))).strip()
        all_names = {n.lower() for n in names}
        syntax = []
        for line in help_.splitlines():
            s = re.sub(r'^\s*(\d+\.\s*)', '', line).strip()
            if s and s.split()[0].lower() in all_names and len(s) < 160:
                syntax.append(s)
        if desc.lower().startswith('usage:'):
            syntax.insert(0, re.sub(r'=\s*\]', ']', desc[6:].strip()))
        t = T.get(c)
        if not t:
            missing.append(c)
            t = ('debug', '', None, None)
        cat, pt, en, ex = t
        en = en or (desc[:1].upper() + desc[1:] if desc else '')
        out.append({
            'c': c,
            'alt': names[1:],
            'cat': cat,
            'pt': pt or en,
            'en': en,
            'syntax': syntax[:8],
            'help': help_ if help_ and help_ != desc else '',
            'perm': num(meth(x, 'get_DefaultPermissionLevel'), 0),
            'client': bool(num(meth(x, 'get_IsExecuteOnClient'), 0)),
            'ex': ex or '',
        })
    order = list(CATS)
    out.sort(key=lambda r: (order.index(r['cat']), r['c'].lower()))
    data = {
        'source': 'Assembly-CSharp.dll (ConsoleCmd*)',
        'cats': {k: {'pt': v[0], 'en': v[1]} for k, v in CATS.items()},
        'list': out,
    }
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(f'{len(out)} comandos -> {OUT.relative_to(ROOT)}')
    if missing:
        print('sem texto em commands_text.py:', ', '.join(missing))


if __name__ == '__main__':
    main()
