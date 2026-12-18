// Planejador de base contra horda (aba do Guia de construção). Junta a horda da Lua de Sangue (assets/data/horde.json,
// a mesma da página Horda) com o HP, a sustentação e o custo dos blocos (assets/data/building.json).
// Números do jogo: tamanho da horda, HP dos zumbis, HP/custo dos blocos, dano/energia das armadilhas.
// O que é escolha (material sugerido, pilares, armadilhas por fase) aparece com o selo "Dica".
import { getLang, pick } from '../i18n.js';
import { loadData, esc, fmtNum } from '../data.js';
import { helpTip } from '../help-tip.js';

const S = {
  pt: {
    intro: 'Informe o gamestage (ou seu nível e o dia) e o tamanho da base. O planejador mostra a horda desse estágio e sugere o material, os pilares, a quantidade de blocos, o custo e as armadilhas.',
    gs: 'Gamestage', orLevel: 'ou calcule: nível', day: 'dia', gsCalc: '= gamestage {n}', base: 'Base (em blocos)',
    w: 'Largura', l: 'Comprimento', h: 'Altura da parede', layers: 'Camadas da parede', roof: 'Com teto',
    horde: 'Horda no gamestage {n}', total: 'Zumbis na horda', alive: 'Ao mesmo tempo', hpTotal: 'HP somado (estimativa)',
    hpNote: 'HP médio dos zumbis dos grupos desse estágio × total da horda.', specials: 'Especiais nesta horda',
    walls: 'Paredes e pilares', thMat: 'Material', thBlocks: 'Blocos', thWallHp: 'HP da parede', thVsHorde: 'Parede ÷ horda', thCost: 'Custo (fazer direto)',
    pick: 'Sugestão: {m}', pickWhy: 'o material mais barato cuja parede soma pelo menos 3 vezes o HP da horda ({w} contra {h}); a margem é porque os zumbis batem quase sempre no mesmo trecho.',
    pickNone: 'nenhum material chega a 3 vezes o HP somado da horda com esse tamanho: use aço e mais uma camada de parede.',
    explosive: 'Esta horda tem {z}: use aço na face de fora (resistência a explosões {s} contra {c} do concreto).',
    pillars: 'Pilares: {n} de {m}, um a cada {s} blocos (o vão máximo do material).', noPillars: 'Sem pilares internos: nenhum ponto do teto fica a mais de {s} blocos de uma parede.',
    pillarNote: 'Aproximação: conta a distância em passos retos até a parede ou o pilar mais perto.',
    count: '{w} de parede + {r} de teto + {p} de pilares = {t} blocos', raw: 'Matéria-prima', rawNote: 'para fazer {n} × {m}',
    traps: 'Armadilhas', thTrap: 'Armadilha', thDmg: 'Dano', thPower: 'Energia', thHp: 'HP', thAmmo: 'Munição',
    trapEarly: 'Até ~gamestage 60: espinhos de madeira ou ferro e arame farpado no caminho, sem gastar energia.',
    trapMid: 'De ~60 a ~200: cerca elétrica (atordoa) na frente de armadilhas de lâmina.',
    trapLate: 'Acima de ~200: torretas automáticas e armadilhas de dardos cobrindo a entrada, com lâminas no corredor.',
    tip: 'Dica', fact: 'Dado do jogo', seeHorde: 'Ver a horda completa', blocksN: '{n} blocos', perBlock: 'por bloco',
  },
  en: {
    intro: 'Enter the gamestage (or your level and the day) and the base size. The planner shows the horde for that stage and suggests the material, pillars, block count, cost and traps.',
    gs: 'Gamestage', orLevel: 'or calculate: level', day: 'day', gsCalc: '= gamestage {n}', base: 'Base (in blocks)',
    w: 'Width', l: 'Length', h: 'Wall height', layers: 'Wall layers', roof: 'With roof',
    horde: 'Horde at gamestage {n}', total: 'Zombies in the horde', alive: 'At the same time', hpTotal: 'Total HP (estimate)',
    hpNote: 'Average HP of the zombies in this stage\'s groups × horde size.', specials: 'Specials in this horde',
    walls: 'Walls and pillars', thMat: 'Material', thBlocks: 'Blocks', thWallHp: 'Wall HP', thVsHorde: 'Wall ÷ horde', thCost: 'Cost (craft directly)',
    pick: 'Suggestion: {m}', pickWhy: 'the cheapest material whose wall adds up to at least 3 times the horde HP ({w} against {h}); the margin is because zombies mostly hit the same stretch.',
    pickNone: 'no material reaches 3 times the horde HP at this size: use steel and one more wall layer.',
    explosive: 'This horde has {z}: use steel on the outer face (explosion resistance {s} against concrete\'s {c}).',
    pillars: 'Pillars: {n} of {m}, one every {s} blocks (the material\'s max span).', noPillars: 'No inner pillars: no roof cell is more than {s} blocks from a wall.',
    pillarNote: 'Approximation: counts straight steps to the nearest wall or pillar.',
    count: '{w} wall + {r} roof + {p} pillar = {t} blocks', raw: 'Raw materials', rawNote: 'to make {n} × {m}',
    traps: 'Traps', thTrap: 'Trap', thDmg: 'Damage', thPower: 'Power', thHp: 'HP', thAmmo: 'Ammo',
    trapEarly: 'Up to ~gamestage 60: wood or iron spikes and barbed wire on the path, no power needed.',
    trapMid: 'From ~60 to ~200: electric fence (stuns) in front of blade traps.',
    trapLate: 'Above ~200: auto turrets and dart traps covering the entrance, with blades in the corridor.',
    tip: 'Tip', fact: 'Game data', seeHorde: 'See the full horde', blocksN: '{n} blocks', perBlock: 'per block',
  },
};
function T(key, vars) {
  let s = (S[getLang()] || S.pt)[key] ?? S.pt[key] ?? key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
  return s;
}
const EXPLOSIVE = ['zombieDemolition', 'zombieFatCop'];   // zumbis que explodem (para a dica do aço)
const MARGIN = 3;   // dica: parede com 3× o HP somado da horda, porque os zumbis batem quase sempre no mesmo trecho

export async function initPlanner(el, { data, items, chip, chips, matIcon, params }) {
  const horde = await loadData('horde');
  const n = (v, d = 0) => fmtNum(v, d);
  const byId = new Map(data.materials.map((m) => [m.id, m]));
  const wallMats = data.path.map((id) => byId.get(id)).filter((m) => m && m.id !== 'frameShapes');
  const res = new Map((data.resources || []).map((r) => [r.id, r]));
  const badge = (tip) => `<span class="bg-badge${tip ? ' is-tip' : ''}">${esc(T(tip ? 'tip' : 'fact'))}</span>`;
  const num = (id, label, v, min, max, help = '') => `<label class="bp-field"><span>${esc(label)}${help}</span><input type="number" id="${id}" value="${v}" min="${min}" max="${max}" inputmode="numeric" class="items-search-input" /></label>`;

  el.innerHTML = `<div class="bp-grid">
      <form class="bp-form">
        ${num('bp-gs', T('gs'), Number(params.get('gs')) || 60, 1, 5000, helpTip(T('intro')))}
        <div class="bp-row">${num('bp-lv', T('orLevel'), '', 1, 300)}${num('bp-day', T('day'), '', 1, 9999)}</div>
        <p class="bg-small" id="bp-gs-calc"></p>
        <h3>${esc(T('base'))}</h3>
        <div class="bp-row">${num('bp-w', T('w'), 11, 3, 101)}${num('bp-l', T('l'), 11, 3, 101)}</div>
        <div class="bp-row">${num('bp-h', T('h'), 4, 1, 30)}${num('bp-layers', T('layers'), 1, 1, 3)}</div>
        <label class="bp-check"><input type="checkbox" id="bp-roof" checked /> <span>${esc(T('roof'))}</span></label>
      </form>
      <div class="bp-out" id="bp-out" aria-live="polite"></div>
    </div>`;
  const $ = (s) => el.querySelector(s);
  // Enter num campo não recarrega a página (antes era onsubmit no HTML, que a CSP bloqueia)
  $('.bp-form').addEventListener('submit', (e) => e.preventDefault());

  const stageFor = (gs) => horde.stages.reduce((best, s) => (s.gs <= gs ? s : best), horde.stages[0]);
  const ent = (i) => horde.entities[Array.isArray(i) ? i[0] : i];
  const avgHp = (g) => { const l = (horde.groups[g] || []).map(ent).filter(Boolean); return l.length ? l.reduce((s, e) => s + (e.hp || 0), 0) / l.length : 0; };

  function hordeInfo(gs) {
    const st = stageFor(gs);
    const waves = st.waves.filter((w) => w[1] < 999);
    const wsum = waves.reduce((s, w) => s + w[1], 0);
    const hpEach = wsum ? waves.reduce((s, w) => s + w[1] * avgHp(w[0]), 0) / wsum : avgHp(st.waves[0]?.[0]);
    const specials = new Map();
    st.waves.forEach((w) => (horde.groups[w[0]] || []).map(ent).filter((e) => e?.special).forEach((e) => specials.set(e.base, e)));
    return { st, hp: Math.round(st.total * hpEach), specials: [...specials.values()] };
  }

  function wallBlocks(W, L, H, layers) {
    let per = 0;
    for (let k = 0; k < layers; k += 1) { const w = W - 2 * k; const l = L - 2 * k; if (w >= 1 && l >= 1) per += w > 1 && l > 1 ? 2 * (w + l) - 4 : w * l; }
    return per * H;
  }
  function pillarsFor(W, L, s, roof) {
    if (!roof) return 0;
    if (Math.floor((Math.min(W, L) - 1) / 2) <= s) return 0;
    return Math.max(0, Math.ceil(W / s) - 1) * Math.max(0, Math.ceil(L / s) - 1);
  }
  const costOf = (m, count) => (m.recipe?.ing || []).map((x) => ({ id: x.id, n: x.n * count }));

  function render() {
    let gs = Math.max(1, Number($('#bp-gs').value) || 1);
    const lv = Number($('#bp-lv').value); const day = Number($('#bp-day').value);
    if (lv > 0 && day > 0) {   // mesma conta da página Horda (sem mortes): (nível + dias vivos, no máximo o nível) × bônus
      gs = Math.floor((lv + Math.min(lv, day)) * horde.config.difficultyBonus);
      $('#bp-gs').value = gs;
      $('#bp-gs-calc').textContent = T('gsCalc', { n: gs });
    } else $('#bp-gs-calc').textContent = '';
    const W = Math.max(3, Number($('#bp-w').value) || 3); const L = Math.max(3, Number($('#bp-l').value) || 3);
    const H = Math.max(1, Number($('#bp-h').value) || 1); const layers = Math.max(1, Math.min(3, Number($('#bp-layers').value) || 1));
    const roof = $('#bp-roof').checked;
    const h = hordeInfo(gs);
    const wb = wallBlocks(W, L, H, layers);
    const rows = wallMats.map((m) => ({ m, wallHp: wb * m.hp }));
    const pickRow = rows.find((r) => r.wallHp >= MARGIN * h.hp);
    const m = pickRow ? pickRow.m : wallMats[wallMats.length - 1];
    const pil = pillarsFor(W, L, m.span, roof);
    const roofB = roof ? W * L : 0;
    const total = wb + roofB + pil * H;
    const cost = costOf(m, total);
    const raw = new Map();
    cost.forEach((c) => { const r = res.get(c.id); if (!r) return; r.ing.forEach((x) => raw.set(x.id, (raw.get(x.id) || 0) + Math.ceil((x.n * c.n) / (r.count || 1)))); });
    const expl = h.specials.filter((e) => EXPLOSIVE.includes(e.base));
    const steel = byId.get('steelShapes'); const conc = byId.get('concreteShapes');
    const band = gs < 60 ? 'trapEarly' : gs < 200 ? 'trapMid' : 'trapLate';

    $('#bp-out').innerHTML = `
      <h3>${esc(T('horde', { n: gs }))} ${badge(false)}</h3>
      <div class="bg-stats bp-stats">
        <div class="bg-stat"><small>${esc(T('total'))}</small><strong>${n(h.st.total)}</strong><span>${esc(`GS ${h.st.gs}`)}</span></div>
        <div class="bg-stat"><small>${esc(T('alive'))}</small><strong>${n(h.st.maxAlive)}</strong></div>
        <div class="bg-stat"><small>${esc(T('hpTotal'))}</small><strong>${n(h.hp)}</strong><span>${esc(T('hpNote'))}</span></div>
      </div>
      ${h.specials.length ? `<div class="bp-specials"><small>${esc(T('specials'))}:</small>${h.specials.map((e) => `<a class="bp-z" href="#zumbis?q=${encodeURIComponent(pick(e, 'name'))}">${e.icon ? `<img src="${esc(e.icon)}" alt="" loading="lazy" width="28" height="28" />` : ''}<span>${esc(pick(e, 'name'))}</span></a>`).join('')}</div>` : ''}
      <a class="poi-link" href="#horda">${esc(T('seeHorde'))} ›</a>

      <h3>${esc(T('walls'))}</h3>
      <div class="guide-table-wrap"><table class="guide-table bg-table">
        <thead><tr><th>${esc(T('thMat'))}</th><th>${esc(T('thWallHp'))}</th><th>${esc(T('thVsHorde'))}</th><th>${esc(T('thCost'))}</th></tr></thead>
        <tbody>${rows.map((r) => `<tr class="${r.m === m ? 'bp-pick' : ''}"><th scope="row"><span class="bg-mat">${matIcon(r.m)}<span>${esc(pick(r.m, 'name'))}</span></span></th>
          <td>${n(r.wallHp)}</td><td class="${r.wallHp >= MARGIN * h.hp ? 'bp-ok' : 'bp-bad'}">${n(r.wallHp / Math.max(1, h.hp), 1)}×</td><td>${chips(costOf(r.m, wb))}</td></tr>`).join('')}</tbody>
      </table></div>
      <p class="bp-line">${badge(true)} <strong>${esc(T('pick', { m: pick(m, 'name') }))}</strong> — ${esc(pickRow ? T('pickWhy', { w: n(pickRow.wallHp), h: n(h.hp) }) : T('pickNone'))}</p>
      ${expl.length ? `<p class="bp-line">${badge(true)} ${esc(T('explosive', { z: expl.map((e) => pick(e, 'name')).join(', '), s: n(steel?.explosion || 0, 2), c: n(conc?.explosion || 0, 2) }))}</p>` : ''}
      <p class="bp-line">${badge(true)} ${esc(pil ? T('pillars', { n: pil, m: pick(m, 'name').toLowerCase(), s: m.span }) : T('noPillars', { s: m.span }))} <small class="bg-note">${esc(T('pillarNote'))}</small></p>
      <p class="bp-total"><strong>${esc(T('count', { w: n(wb), r: n(roofB), p: n(pil * H), t: n(total) }))}</strong></p>
      ${chips(cost)}
      ${raw.size ? `<p class="bg-small">${esc(T('raw'))} (${esc(T('rawNote', { n: n(total), m: pick(m, 'name').toLowerCase() }))}):</p>${chips([...raw].map(([id, c]) => ({ id, n: c })))}` : ''}

      <h3>${esc(T('traps'))}</h3>
      <p class="bp-line">${badge(true)} ${esc(T(band))}</p>
      <div class="guide-table-wrap"><table class="guide-table bg-table">
        <thead><tr><th>${esc(T('thTrap'))}</th><th>${esc(T('thDmg'))}</th><th>${esc(T('thPower'))}</th><th>${esc(T('thHp'))}</th><th>${esc(T('thAmmo'))}</th></tr></thead>
        <tbody>${(data.traps || []).map((tr) => `<tr><th scope="row">${chip(tr.id)}</th>
          <td>${tr.edmg ? `${n(tr.edmg)} × ${n(tr.burst || 1)}` : tr.dmg ? n(tr.dmg) : tr.buff ? '—' : ''}</td>
          <td>${tr.power ? `${n(tr.power)} W` : '0'}</td><td>${n(tr.hp)}</td><td>${tr.ammo && items.has(tr.ammo) ? chip(tr.ammo) : ''}</td></tr>`).join('')}</tbody>
      </table></div>`;
  }
  el.addEventListener('input', (e) => {
    if (e.target.id === 'bp-gs') { $('#bp-lv').value = ''; $('#bp-day').value = ''; }   // digitou o gamestage: vale ele
    render();
  });
  el.addEventListener('change', render);
  render();
}
