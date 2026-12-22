// Página Horda: calculadora de loot stage (qualidade do que você acha nos baús) e da próxima Lua de Sangue.
// Números do jogo: biomes.xml (lootstage_modifier / lootstage_bonus), blocks.xml (bônus de cofres e baús
// reforçados), buffs.xml (conjunto Catador e Eye Candy) -> assets/data/mechanics.json (tools/build_mechanics.py);
// frequência e hora da Lua de Sangue -> assets/data/horde.json (tools/build_horde.py).
import { getLang } from '../i18n.js';
import { loadData, esc, fmtNum, moreBlock } from '../data.js';
import { helpTip } from '../help-tip.js';

const S = {
  pt: {
    title: 'Loot stage e próxima Lua de Sangue',
    help: 'Digite o dia em que você está, o seu nível e o bioma onde vai saquear. O loot stage decide a qualidade dos itens que aparecem nos baús: quanto maior, melhores as armas, ferramentas e peças. A conta usa os números dos arquivos do jogo e dá um valor aproximado.',
    day: 'Dia atual', level: 'Seu nível', biome: 'Bioma onde você vai saquear', freq: 'Lua de Sangue a cada (dias)',
    cont: 'Tipo de baú', contNormal: 'Baú comum', scav: 'Conjunto Catador completo', scavNone: 'Não uso', scavQ: 'Qualidade {q} (+{p}%)',
    kandy: 'Efeito de {name} ativo', loot: 'Loot stage aproximado', lootBase: 'sem bioma e sem bônus: {n}',
    next: 'Próxima Lua de Sangue', today: 'Hoje à noite, às {h}', inDays: 'Dia {d}: faltam {n} dias', inDay1: 'Dia {d}: é amanhã',
    after: 'Luas seguintes (dias)', noDays: 'O loot stage não depende dos dias vividos, só do nível, do bioma e dos bônus.',
    diff: 'A dificuldade do jogo (Catador a Insano) não aparece na conta do loot stage nos arquivos do jogo. O que ela muda é o dano dos combates.',
    range: 'Se a opção "Variação da Lua de Sangue" estiver ligada no seu mundo, o dia pode mudar um pouco. O jogo avisa no dia.',
    formula: 'Como a conta é feita', formulaTxt: 'loot stage = (nível × (1 + modificador do bioma + modificador do baú) + bônus do bioma + bônus do baú + bônus fixos) × (1 + bônus em %). O resultado é arredondado para baixo.',
    tbl: 'Bônus de cada bioma (arquivos do jogo)', thBiome: 'Bioma', thLm: 'Loot: multiplica o nível', thLb: 'Loot: soma', thGm: 'Gamestage: multiplica o nível', thGb: 'Gamestage: soma',
    plus: '+{n}%',
  },
  en: {
    title: 'Loot stage and next Blood Moon',
    help: 'Type the day you are on, your level and the biome where you will loot. Loot stage decides the quality of what shows up in containers: the higher it is, the better the weapons, tools and parts. The math uses the numbers from the game files and gives an approximate value.',
    day: 'Current day', level: 'Your level', biome: 'Biome you will loot in', freq: 'Blood Moon every (days)',
    cont: 'Container type', contNormal: 'Regular container', scav: 'Full Scavenger set', scavNone: 'Not wearing it', scavQ: 'Quality {q} (+{p}%)',
    kandy: '{name} effect active', loot: 'Approximate loot stage', lootBase: 'without biome or bonuses: {n}',
    next: 'Next Blood Moon', today: 'Tonight at {h}', inDays: 'Day {d}: {n} days to go', inDay1: 'Day {d}: tomorrow',
    after: 'Following moons (days)', noDays: 'Loot stage does not depend on days survived, only on level, biome and bonuses.',
    diff: 'Game difficulty (Scavenger to Insane) does not appear in the loot stage math in the game files. What it changes is combat damage.',
    range: 'If the "Blood Moon Range" option is on in your world, the day can move a little. The game warns you on the day.',
    formula: 'How the math works', formulaTxt: 'loot stage = (level × (1 + biome modifier + container modifier) + biome bonus + container bonus + flat bonuses) × (1 + % bonuses). The result is rounded down.',
    tbl: 'Bonus of each biome (game files)', thBiome: 'Biome', thLm: 'Loot: level multiplier', thLb: 'Loot: added', thGm: 'Gamestage: level multiplier', thGb: 'Gamestage: added',
    plus: '+{n}%',
  },
};
function T(key, vars) {
  let s = (S[getLang()] || S.pt)[key] ?? S.pt[key] ?? key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
  return s;
}
const STORE = '7dtd-loot-calc';

export async function initLootCalc(box, horde) {
  if (!box) return;
  let mech;
  try { mech = await loadData('mechanics'); } catch (e) { return; }
  const L = (o) => (o ? o[getLang()] || o.pt : '');
  const { biomes, lootstage } = mech;
  const freqDefault = horde?.defaults?.BloodMoonFrequency || 7;
  const dusk = `${String(horde?.time?.dusk ?? 22).padStart(2, '0')}:00`;
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(STORE) || '{}') || {}; } catch (e) { saved = {}; }
  const kandy = lootstage.eyeKandy || [];
  const kandyAdd = kandy.filter(([op]) => op === 'base_add').reduce((a, [, v]) => a + v, 0);
  const kandyPct = kandy.filter(([op]) => op === 'perc_add').reduce((a, [, v]) => a + v, 0);
  const cont = lootstage.containers || [];
  const contNames = cont.map((c) => L(c.name)).join(', ');
  const c0 = cont[0] || { mod: 0, bonus: 0 };
  const opt = (v, label, on) => `<option value="${esc(v)}"${on ? ' selected' : ''}>${esc(label)}</option>`;

  box.hidden = false;
  box.innerHTML = `
    <h2>${esc(T('title'))} ${helpTip(T('help'))}</h2>
    <div class="hd-form">
      <label><span>${esc(T('day'))}</span><input type="number" id="lc-day" min="1" max="9999" value="${esc(saved.day || 1)}" class="items-search-input" /></label>
      <label><span>${esc(T('level'))}</span><input type="number" id="lc-level" min="1" max="300" value="${esc(saved.level || 1)}" class="items-search-input" /></label>
      <label><span>${esc(T('biome'))}</span><select id="lc-biome" class="items-filter-select">${biomes.map((b) => opt(b.id, L(b.name), b.id === (saved.biome || 'pine_forest'))).join('')}</select></label>
      <label><span>${esc(T('freq'))}</span><input type="number" id="lc-freq" min="1" max="99" value="${esc(saved.freq || freqDefault)}" class="items-search-input" /></label>
      <label><span>${esc(T('cont'))}</span><select id="lc-cont" class="items-filter-select">${opt('0', T('contNormal'), !saved.cont)}${cont.length ? opt('1', contNames, saved.cont === '1') : ''}</select></label>
      <label><span>${esc(T('scav'))}</span><select id="lc-scav" class="items-filter-select">${opt('0', T('scavNone'), true)}${(lootstage.scavengerSet || []).map((p, i) => opt(String(i + 1), T('scavQ', { q: i + 1, p: fmtNum(p * 100, 0) }), String(saved.scav) === String(i + 1))).join('')}</select></label>
      <label class="lc-check"><input type="checkbox" id="lc-kandy"${saved.kandy ? ' checked' : ''} /><span>${esc(T('kandy', { name: L(lootstage.names?.eyeKandy) || 'Eye Candy' }))}</span></label>
    </div>
    <div id="lc-out"></div>
    <p class="hd-p">${esc(T('noDays'))}</p>
    <p class="hd-p">${esc(T('diff'))}</p>
    <details class="hd-formula-box"><summary>${esc(T('formula'))}</summary><p class="hd-p">${esc(T('formulaTxt'))}</p></details>
    <h3 class="hd-h3">${esc(T('tbl'))}</h3>
    ${moreBlock(`<div class="guide-table-wrap"><table class="guide-table hd-table">
      <thead><tr><th>${esc(T('thBiome'))}</th><th>${esc(T('thLm'))}</th><th>${esc(T('thLb'))}</th><th>${esc(T('thGm'))}</th><th>${esc(T('thGb'))}</th></tr></thead>
      <tbody>${biomes.map((b) => `<tr><td>${esc(L(b.name))}</td><td>×${esc(fmtNum(1 + b.lootMod, 1))}</td><td>+${esc(b.lootBonus)}</td><td>×${esc(fmtNum(1 + b.gsMod, 1))}</td><td>+${esc(b.gsBonus)}</td></tr>`).join('')}</tbody>
    </table></div>`)}`;

  const $ = (id) => box.querySelector(id);
  function calc() {
    const day = Math.max(1, Math.floor(Number($('#lc-day').value) || 1));
    const level = Math.max(1, Math.floor(Number($('#lc-level').value) || 1));
    const freq = Math.max(1, Math.floor(Number($('#lc-freq').value) || freqDefault));
    const b = biomes.find((x) => x.id === $('#lc-biome').value) || biomes[0];
    const useCont = $('#lc-cont').value === '1';
    const scav = Number($('#lc-scav').value) || 0;
    const kOn = $('#lc-kandy').checked;
    try { localStorage.setItem(STORE, JSON.stringify({ day, level, freq, biome: b.id, cont: $('#lc-cont').value, scav, kandy: kOn })); } catch (e) { /* ignora */ }

    const mod = b.lootMod + (useCont ? c0.mod : 0);
    const add = b.lootBonus + (useCont ? c0.bonus : 0) + (kOn ? kandyAdd : 0);
    const pct = (scav ? lootstage.scavengerSet[scav - 1] || 0 : 0) + (kOn ? kandyPct : 0);
    const ls = Math.floor((level * (1 + mod) + add) * (1 + pct));

    // Lua de Sangue: nos dias múltiplos da frequência (padrão do jogo, sem variação)
    const next = Math.ceil(day / freq) * freq;
    const left = next - day;
    const nextTxt = left === 0 ? T('today', { h: dusk }) : left === 1 ? T('inDay1', { d: next }) : T('inDays', { d: next, n: left });
    $('#lc-out').innerHTML = `
      <div class="hd-facts">
        <div class="hd-fact is-key"><strong>${esc(fmtNum(ls, 0))}</strong><span>${esc(T('loot'))} · ${esc(T('lootBase', { n: level }))}</span></div>
        <div class="hd-fact is-key"><strong>${esc(`${T('next')}: ${next}`)}</strong><span>${esc(nextTxt)}</span></div>
        <div class="hd-fact"><strong>${esc([1, 2, 3].map((i) => next + freq * i).join(', '))}</strong><span>${esc(T('after'))}</span></div>
      </div>
      <p class="q-note">${esc(T('range'))}</p>`;
  }
  box.addEventListener('input', calc);
  box.addEventListener('change', calc);
  calc();
}
