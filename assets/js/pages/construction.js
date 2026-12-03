// Guia de construção: calculadora de vão no centro (os cartões de material são os seletores), faixa de dicas
// e, em "Mostrar mais", ferramentas, custos, dicas e as tabelas completas.
// Dados: assets/data/building.json (tools/build_building.py, lido de blocks.xml, materials.xml, recipes.xml e items.xml).
// Os textos desta página ficam aqui (PT/EN) para não crescer o i18n.js; o que é opinião aparece marcado como "Dica".
import { t, getLang, pick } from '../i18n.js';
import { loadData, loadIndex, esc, escLines, fmtNum, moreBlock, openItemModal } from '../data.js';

const S = {
  pt: {
    subtitle: 'Escolha um material para ver quanto ele aguenta no ar, o HP e o próximo upgrade. Números dos arquivos do jogo.',
    tabSpan: 'Calculadora de vão', tabHorde: 'Planejador contra horda',
    strip1: 'Pilar até o chão a cada {a}–{b} blocos no ar', strip2: 'Suba de nível no lugar, sem quebrar', strip3: '{tool}: 1 golpe por nível',
    strip4: 'Horda: concreto ou aço onde os zumbis batem',
    pathLabel: 'Caminho de upgrade', otherLabel: 'Outros materiais', lvShort: 'Nv {n}', variant: 'variante',
    span: 'Vão máximo', spanV: '{n} blocos', spanD: 'no ar, a partir do pilar',
    weight: 'Peso que aguenta', weightD: 'cada bloco pesa {m}',
    hpD: 'resist. a explosões {e}', next: 'Próximo upgrade', maxLevel: 'Nível máximo', makeDirect: 'Fazer direto:',
    test: 'Testar vão', holds: 'Aguenta', falls: 'Cai',
    calcOk: '{n} × {m} = {w} de {g}', calcBad: '{n} × {m} = {w}, passa de {g}',
    ground: 'chão', pillar: 'pilar', fallsLabel: 'cai', maxShort: 'máx. {n}', overShort: '{n} blocos (máx. {s}): cai',
    shapeL: 'Formato', sh_line: 'Linha', sh_ring: 'Anel', sh_cross: 'Cruz', sh_slab: 'Laje', sh_corner: 'L',
    shapeOk: '{t} blocos, todos a até {s} passos', shapeBad: '{b} de {t} blocos a mais de {s} passos',
    partFalls: 'Pontas caem',
    approxShort: 'Aproximação: distância em passos retos pelos lados, sem diagonal (detalhes em "Mostrar mais").',
    approx: 'Aproximação: a sustentação passa de bloco em bloco pelos 4 lados, sem diagonal, então a distância conta em passos retos (lado + frente). A conta do peso é a do jogo na linha reta; nas outras formas o peso se divide em vários caminhos e o resultado no jogo pode variar.',
    noRecipe: 'sem receita', notInMenu: 'fora do menu de construção', pickup: 'pode ser recolhida',
    moreTitle: 'Ferramentas, custos, dicas e tabelas completas',
    howH: 'Como o jogo faz a conta', howT: 'Cada bloco tem um peso (massa) e uma força para segurar peso por cada um dos 4 lados (sustentação). Blocos no ar = sustentação ÷ massa, para uma fileira reta do mesmo material presa só por um lado. Um bloco apoiado em outros até o chão fica firme.',
    upHow: 'Para subir de nível: tenha o material no inventário, segure uma ferramenta de construção e use o botão direito no bloco.',
    tTools: 'Ferramentas de construção', upHits: 'Golpes por nível', upRepair: 'Reparo por golpe', hits: '{n} golpes', hit1: '1 golpe',
    tCost: 'Custo de cada nível', tTotal: 'Total desde a estrutura', tTips: 'Dicas de base',
    tip: 'Dica', fact: 'Dado do jogo',
    tSI: 'Sustentação e distância', tHP: 'HP, explosões e reparo', tUp: 'Golpes e tempo de cada upgrade', tRecipes: 'Receitas dos materiais de upgrade',
    thMat: 'Material', thMass: 'Massa', thGlue: 'Sustentação', thSpan: 'Blocos no ar', thHP: 'HP', thExpl: 'Resist. a explosões',
    thRepair: 'Reparo', thFrom: 'De', thTo: 'Para', thCost: 'Custo', thGain: 'HP a mais',
    thTool: 'Ferramenta', thRepAmt: 'Reparo por golpe', thHitOff: 'Golpes a menos', thDelay: 'Intervalo', thUpHits: 'Golpes por upgrade',
    upTimeNote: 'Golpes por upgrade = {h} menos o desconto da ferramenta (mínimo 1). Tempo aproximado = golpes × intervalo; não conta stamina nem perks.',
    explNote: 'Resistência a explosões reduz o dano de explosões no bloco (0 = nenhuma). Só concreto, aço e tecido têm esse valor.',
    shapesNote: 'A maioria das formas (cubo, rampa, placa, escada...) tem o HP cheio do material. Das {t} formas do jogo, {r} têm o HP multiplicado por um valor menor ({m}): pilares bem finos, outdoors, vidros quebrados e decoração.',
    bench: 'Bancada', tool: 'Ferramenta', inv: 'no inventário', sec: 's', hp: 'HP',
  },
  en: {
    subtitle: 'Pick a material to see how far it holds in the air, its HP and the next upgrade. Numbers from the game files.',
    tabSpan: 'Span calculator', tabHorde: 'Horde base planner',
    strip1: 'Pillar down to the ground every {a}–{b} blocks in the air', strip2: 'Upgrade in place, no need to break', strip3: '{tool}: 1 hit per level',
    strip4: 'Horde: concrete or steel where zombies hit',
    pathLabel: 'Upgrade path', otherLabel: 'Other materials', lvShort: 'Lv {n}', variant: 'variant',
    span: 'Max span', spanV: '{n} blocks', spanD: 'in the air, from the pillar',
    weight: 'Weight it holds', weightD: 'each block weighs {m}',
    hpD: 'explosion resist. {e}', next: 'Next upgrade', maxLevel: 'Max level', makeDirect: 'Craft directly:',
    test: 'Test span', holds: 'Holds', falls: 'Falls',
    calcOk: '{n} × {m} = {w} of {g}', calcBad: '{n} × {m} = {w}, over {g}',
    ground: 'ground', pillar: 'pillar', fallsLabel: 'falls', maxShort: 'max {n}', overShort: '{n} blocks (max {s}): falls',
    shapeL: 'Shape', sh_line: 'Line', sh_ring: 'Ring', sh_cross: 'Cross', sh_slab: 'Slab', sh_corner: 'L',
    shapeOk: '{t} blocks, all within {s} steps', shapeBad: '{b} of {t} blocks over {s} steps',
    partFalls: 'Tips fall',
    approxShort: 'Approximation: distance in straight steps through the sides, no diagonal (details under "Show more").',
    approx: 'Approximation: support passes from block to block through the 4 sides, not diagonally, so distance counts in straight steps (side + forward). The weight math is the game\'s for the straight line; in other shapes the weight splits over several paths and the in-game result may vary.',
    noRecipe: 'no recipe', notInMenu: 'not in the build menu', pickup: 'can be picked up',
    moreTitle: 'Tools, costs, tips and full tables',
    howH: 'How the game does the math', howT: 'Every block has a weight (mass) and a strength to hold weight on each of its 4 sides (stability glue). Blocks in the air = glue ÷ mass, for a straight row of the same material held on one side only. A block resting on others down to the ground stays put.',
    upHow: 'To upgrade: carry the material, hold a construction tool and right click the block.',
    tTools: 'Construction tools', upHits: 'Hits per level', upRepair: 'Repair per hit', hits: '{n} hits', hit1: '1 hit',
    tCost: 'Cost of each level', tTotal: 'Total from the frame', tTips: 'Base tips',
    tip: 'Tip', fact: 'Game data',
    tSI: 'Support and distance', tHP: 'HP, explosions and repair', tUp: 'Hits and time of each upgrade', tRecipes: 'Recipes of the upgrade materials',
    thMat: 'Material', thMass: 'Mass', thGlue: 'Glue', thSpan: 'Blocks in the air', thHP: 'HP', thExpl: 'Explosion resist.',
    thRepair: 'Repair', thFrom: 'From', thTo: 'To', thCost: 'Cost', thGain: 'Extra HP',
    thTool: 'Tool', thRepAmt: 'Repair per hit', thHitOff: 'Fewer hits', thDelay: 'Interval', thUpHits: 'Hits per upgrade',
    upTimeNote: 'Hits per upgrade = {h} minus the tool discount (minimum 1). Approx. time = hits × interval; stamina and perks not counted.',
    explNote: 'Explosion resistance lowers explosion damage on the block (0 = none). Only concrete, steel and cloth have this value.',
    shapesNote: 'Most shapes (cube, ramp, plate, stairs...) have the full material HP. Of the game\'s {t} shapes, {r} have HP multiplied by a smaller value ({m}): very thin pillars, billboards, broken glass and decoration.',
    bench: 'Station', tool: 'Tool', inv: 'in inventory', sec: 's', hp: 'HP',
  },
};
function T(key, vars) {
  let s = (S[getLang()] || S.pt)[key] ?? S.pt[key] ?? key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
  return s;
}

// cor de cada material (borda dos seletores e diagrama; só enfeite, os números vêm do JSON)
const COLOR = {
  frameShapes: '#a08463', woodShapes: '#b07a45', cobblestoneShapes: '#9a968e', concreteShapes: '#c2beb4',
  steelShapes: '#7f9bb3', brickShapes: '#b5604a', corrugatedMetalShapes: '#8b9aa3', bulletproofShapes: '#8fc7d9',
  awningShapes: '#c9b48a',
};
const MAX_LEN = 20;
// formatos do desenho: células (x, y) em volta do pilar (0, 0), para um tamanho L
const SHAPES = ['line', 'ring', 'cross', 'slab', 'corner'];
const SHAPE_ICON = {   // ícones pequenos dos botões (SVG inline, sem emoji)
  line: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="1" y="6" width="4" height="4"/><rect x="6" y="6" width="9" height="4" opacity=".6"/></svg>',
  ring: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.5" opacity=".6"/><rect x="6" y="6" width="4" height="4"/></svg>',
  cross: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 1h4v14H6zM1 6h14v4H1z" opacity=".6"/><rect x="6" y="6" width="4" height="4"/></svg>',
  slab: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="1" y="1" width="14" height="14" opacity=".6"/><rect x="6" y="6" width="4" height="4"/></svg>',
  corner: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M1 1h4v14H1zM5 11h10v4H5z" opacity=".6"/><rect x="1" y="11" width="4" height="4"/></svg>',
};
function shapeCells(shape, L) {
  const c = [];
  if (shape === 'line') for (let i = 1; i <= L; i += 1) c.push([i, 0]);
  else if (shape === 'cross') for (let i = 1; i <= L; i += 1) c.push([i, 0], [-i, 0], [0, i], [0, -i]);
  else if (shape === 'corner') for (let i = 1; i <= L; i += 1) c.push([i, 0], [0, i]);
  else {
    for (let x = -L; x <= L; x += 1) {
      for (let y = -L; y <= L; y += 1) {
        if ((x || y) && (shape === 'slab' || x * x + y * y <= L * L + L)) c.push([x, y]);
      }
    }
  }
  return c;
}

export async function initConstructionPage(root, params = new URLSearchParams()) {
  const box = root.querySelector('#bg-root');
  root.querySelector('#bg-subtitle').textContent = T('subtitle');
  let data;
  let items;
  try {
    [data, items] = await Promise.all([loadData('building'), loadIndex('items')]);
  } catch (e) {
    box.innerHTML = `<div class="items-error">${esc(e.message)}</div>`;
    return;
  }
  const mats = data.materials;
  const byId = new Map(mats.map((m) => [m.id, m]));
  const path = data.path.map((id) => byId.get(id)).filter(Boolean);
  const others = mats.filter((m) => !m.main);
  const tools = data.tools;
  const n = (v, d = 2) => fmtNum(v, d);
  const name = (id) => (byId.has(id) ? pick(byId.get(id), 'name') : pick(items.get(id), 'name') || id);
  const baseHits = path.find((m) => m.upgrade)?.upgrade.hits || 4;
  const hitsWith = (hits, tl) => Math.max(1, hits + (tl.offset || 0));
  const hitsTxt = (h) => (h === 1 ? T('hit1') : T('hits', { n: h }));
  const g = (id) => byId.get(id) || {};
  const [fr, wd, cb, cc, st] = ['frameShapes', 'woodShapes', 'cobblestoneShapes', 'concreteShapes', 'steelShapes'].map(g);
  const tAxe = tools[0] || {};
  const tNail = tools[tools.length - 1] || tAxe;

  const matIcon = (m, cls = 'bg-ico') => (m.icon ? `<img class="${cls}" src="${esc(m.icon)}" alt="" loading="lazy" width="40" height="40" data-tip="mat:${esc(m.id)}" />` : '');
  const matCell = (m) => `<span class="bg-mat">${matIcon(m)}<span>${esc(pick(m, 'name'))}</span></span>`;
  const chip = (id, cnt) => {
    const it = items.get(id) || byId.get(id);
    return `<a href="#" class="ing-chip" data-item-link="${esc(id)}" data-tip="item:${esc(id)}">${it?.icon ? `<img class="ing-icon" src="${esc(it.icon)}" alt="" loading="lazy" width="64" height="64" />` : ''}<span class="ing-name">${esc(name(id))}</span>${cnt ? `<span class="ing-n">×${esc(cnt)}</span>` : ''}</a>`;
  };
  const chips = (list) => `<div class="ing-group">${(list || []).map((x) => chip(x.id, x.n)).join('')}</div>`;
  const tipBadge = (isTip) => `<span class="bg-badge${isTip ? ' is-tip' : ''}">${esc(isTip ? T('tip') : T('fact'))}</span>`;
  const spans = path.map((m) => m.span);

  // ------------------------------------------------------------ faixa de dicas
  const strip = `<ul class="bg-strip">
    <li>${esc(T('strip1', { a: Math.min(...spans), b: Math.max(...spans) }))}</li>
    <li>${esc(T('strip2'))}</li>
    <li>${esc(T('strip3', { tool: pick(tNail, 'name') }))}</li>
    <li>${esc(T('strip4'))} ${tipBadge(true)}</li>
  </ul>`;

  // ------------------------------------------------------------ calculadora: seletores (cartões) + painel
  const tile = (m, lv) => `<button type="button" class="bg-tile" data-mat="${esc(m.id)}" aria-pressed="false" style="--c:${COLOR[m.id] || '#e5484d'}" data-tip="mat:${esc(m.id)}">
      ${m.icon ? `<img src="${esc(m.icon)}" alt="" width="34" height="34" />` : ''}
      <span class="bg-tile-txt"><small>${esc(lv ? T('lvShort', { n: lv }) : T('variant'))}</small><strong>${esc(pick(m, 'name'))}</strong><span>${n(m.hp)} ${esc(T('hp'))}</span></span>
    </button>`;
  const calc = `<section class="bg-calc" id="bg-calc">
    <div class="bg-tiles" role="group" aria-label="${esc(T('pathLabel'))}">${path.map((m, i) => tile(m, i + 1)).join('')}${others.map((m) => tile(m, 0)).join('')}</div>
    <div class="bg-panel" id="bg-panel">
      <div class="bg-left">
        <div class="bg-stats" id="bg-stats"></div>
        <div class="bg-shapes" role="group" aria-label="${esc(T('shapeL'))}">${SHAPES.map((k) => `<button type="button" class="guide-chip bg-shape" data-shape="${k}" aria-pressed="false">${SHAPE_ICON[k]}<span>${esc(T(`sh_${k}`))}</span></button>`).join('')}</div>
        <div class="bg-test">
          <span class="bg-test-l">${esc(T('test'))}</span>
          <button type="button" class="guide-chip bg-step-btn" data-step="-1" aria-label="-1">−</button>
          <input type="number" id="bg-len-n" min="1" max="${MAX_LEN}" inputmode="numeric" aria-label="${esc(T('test'))}" />
          <button type="button" class="guide-chip bg-step-btn" data-step="1" aria-label="+1">+</button>
        </div>
        <div class="bg-result" id="bg-result" aria-live="polite"></div>
      </div>
      <div class="bg-viz"><div class="bg-svg" id="bg-svg"></div><p class="bg-svg-note" id="bg-svg-note"></p></div>
    </div>
  </section>`;

  // ------------------------------------------------------------ "Mostrar mais": ferramentas, custos, dicas, tabelas
  const toolIcon = (id) => (items.get(id)?.icon ? `<img src="${esc(items.get(id).icon)}" alt="" width="30" height="30" data-tip="item:${esc(id)}" />` : '');
  const maxHits = Math.max(...tools.map((tl) => hitsWith(baseHits, tl)));
  const maxRep = Math.max(...tools.map((tl) => tl.repair || 0));
  const toolBars = `<div class="bg-toolbars">${tools.map((tl) => {
    const h = hitsWith(baseHits, tl);
    return `<div class="bg-toolbar">
      <div class="bg-toolbar-name">${toolIcon(tl.id)}<strong>${esc(pick(tl, 'name'))}</strong></div>
      <div class="bg-toolbar-row"><small>${esc(T('upHits'))}</small><span class="bg-hbar"><span style="width:${((h / maxHits) * 100).toFixed(0)}%"></span></span><b>${esc(hitsTxt(h))}</b></div>
      <div class="bg-toolbar-row"><small>${esc(T('upRepair'))}</small><span class="bg-hbar is-good"><span style="width:${((tl.repair / maxRep) * 100).toFixed(0)}%"></span></span><b>${n(tl.repair)} ${esc(T('hp'))}</b></div>
    </div>`;
  }).join('')}</div>`;
  const total = new Map();
  {
    let acc = {};
    path.forEach((m, i) => {
      if (i === 0) (m.recipe?.ing || []).forEach((x) => { acc[x.id] = (acc[x.id] || 0) + x.n; });
      else { const u = path[i - 1].upgrade; acc = { ...acc, [u.id]: (acc[u.id] || 0) + u.n }; }
      total.set(m.id, Object.entries(acc).map(([id, c]) => ({ id, n: c })));
    });
  }
  const costFlow = `<ol class="bg-flow">${path.map((m, i) => `<li class="bg-flow-item" style="--c:${COLOR[m.id]}">
      ${i ? `<div class="bg-flow-cost">${chip(path[i - 1].upgrade.id, path[i - 1].upgrade.n)}<span>+${n(m.hp - path[i - 1].hp)} ${esc(T('hp'))}</span></div>` : ''}
      <div class="bg-flow-mat">${matIcon(m, 'bg-flow-ico')}<strong>${esc(pick(m, 'name'))}</strong><small>${n(m.hp)} ${esc(T('hp'))}</small></div>
    </li>`).join('')}</ol>`;
  const perUnit = (a, b) => (a.upgrade && b.hp ? (b.hp - a.hp) / a.upgrade.n : 0);
  const pt = getLang() === 'pt';
  const tips = [
    { tip: true,
      pt: `Para a noite de horda, troque pedra portuguesa por concreto onde os zumbis batem: ${n(cc.hp)} de HP, ${n(cc.hp / cb.hp, 1)} vezes os ${n(cb.hp)} da pedra portuguesa; cada cimento do upgrade dá +${n(perUnit(cb, cc))} de HP.`,
      en: `For horde night, swap cobblestone for concrete where zombies hit: ${n(cc.hp)} HP, ${n(cc.hp / cb.hp, 1)} times cobblestone's ${n(cb.hp)}; each concrete mix in the upgrade adds +${n(perUnit(cb, cc))} HP.` },
    { tip: true,
      pt: `Use aço nas paredes que levam explosão: resistência a explosões ${n(st.explosion)} contra ${n(cc.explosion)} do concreto, e ${n(st.hp)} de HP.`,
      en: `Use steel on walls that take explosions: ${n(st.explosion)} explosion resistance against concrete's ${n(cc.explosion)}, and ${n(st.hp)} HP.` },
    { tip: true,
      pt: `Pegue a ${pick(tNail, 'name')} antes de subir a base inteira: ${hitsWith(baseHits, tNail)} golpe por nível e ${n(tNail.repair)} de reparo por golpe, contra ${hitsWith(baseHits, tAxe)} golpes e ${n(tAxe.repair)} do ${pick(tAxe, 'name')}.`,
      en: `Get the ${pick(tNail, 'name')} before upgrading the whole base: ${hitsWith(baseHits, tNail)} hit per level and ${n(tNail.repair)} repair per hit, against ${hitsWith(baseHits, tAxe)} hits and ${n(tAxe.repair)} with the ${pick(tAxe, 'name')}.` },
    { tip: false,
      pt: `Subir a estrutura para madeira custa ${fr.upgrade?.n} de madeira; com os ${fr.recipe?.ing?.[0]?.n} da estrutura dá ${wd.recipe?.ing?.[0]?.n}, o mesmo que fazer o bloco de madeira direto.`,
      en: `Upgrading the frame to wood costs ${fr.upgrade?.n} wood; with the frame's ${fr.recipe?.ing?.[0]?.n} that is ${wd.recipe?.ing?.[0]?.n}, the same as crafting the wood block directly.` },
    { tip: true,
      pt: `Deixe a ${pick(fr, 'name').toLowerCase()} (${n(fr.hp)} HP) só como andaime: ela pode ser recolhida. Guarde material de reparo: concreto usa ${cc.repair?.[0]?.n} de cimento e aço ${st.repair?.[0]?.n} de aço fundido.`,
      en: `Keep the ${pick(fr, 'name').toLowerCase()} (${n(fr.hp)} HP) as scaffolding only: it can be picked up. Keep repair material: concrete uses ${cc.repair?.[0]?.n} concrete mix and steel ${st.repair?.[0]?.n} forged steel.` },
  ];
  const tipCard = (x) => `<article class="guide-card bg-tip">${tipBadge(x.tip)}<p>${esc(pt ? x.pt : x.en)}</p></article>`;
  const tbl = (head, rows) => `<div class="guide-table-wrap"><table class="guide-table bg-table"><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`;
  const tSI = tbl([T('thMat'), T('thMass'), T('thGlue'), T('thSpan')].map(esc),
    mats.map((m) => `<tr><th scope="row">${matCell(m)}</th><td>${n(m.mass)}</td><td>${n(m.glue)}</td><td><strong>${esc(T('spanV', { n: m.span }))}</strong></td></tr>`).join(''));
  const tHP = tbl([T('thMat'), T('thHP'), T('thExpl'), T('thRepair'), T('makeDirect').replace(':', '')].map(esc),
    mats.map((m) => `<tr><th scope="row">${matCell(m)}</th><td><strong>${n(m.hp)}</strong></td><td>${m.explosion ? n(m.explosion) : '0'}</td><td>${chips(m.repair)}</td><td>${m.recipe ? chips(m.recipe.ing) : `<span class="bg-note">${esc(T('noRecipe'))}</span>`}</td></tr>`).join(''));
  const toolHead = tools.map((tl) => `<span class="bg-th-tool">${items.get(tl.id)?.icon ? `<img src="${esc(items.get(tl.id).icon)}" alt="" width="26" height="26" data-tip="item:${esc(tl.id)}" />` : ''}${esc(pick(tl, 'name'))}</span>`);
  const tUp = tbl([T('thFrom'), T('thTo'), T('thCost'), T('thGain')].map(esc).concat(toolHead),
    mats.filter((m) => m.upgrade).map((m) => {
      const to = byId.get(m.upgrade.to);
      return `<tr><th scope="row">${matCell(m)}</th><td>${to ? matCell(to) : esc(m.upgrade.to)}</td><td>${chip(m.upgrade.id, m.upgrade.n)}</td><td>${to ? `+${n(to.hp - m.hp)}` : ''}</td>
        ${tools.map((tl) => { const h = hitsWith(m.upgrade.hits, tl); return `<td>${h} <small class="bg-note">≈ ${n(h * tl.delay, 1)} ${esc(T('sec'))}</small></td>`; }).join('')}</tr>`;
    }).join(''));
  const tTools = tbl([T('thTool'), T('thRepAmt'), T('thHitOff'), T('thDelay'), T('thUpHits')].map(esc),
    tools.map((tl) => `<tr><th scope="row">${chip(tl.id)}</th><td>${n(tl.repair)} ${esc(T('hp'))}</td><td>${n(-tl.offset)}</td><td>${n(tl.delay)} ${esc(T('sec'))}</td><td><strong>${hitsWith(baseHits, tl)}</strong></td></tr>`).join(''));
  const totals = tbl([T('thMat'), T('tTotal')].map(esc), path.slice(1).map((m) => `<tr><th scope="row">${matCell(m)}</th><td>${chips(total.get(m.id))}</td></tr>`).join(''));
  const recipes = data.resources.map((r) => `<div class="bg-recipe">
      ${chip(r.id, r.count > 1 ? r.count : 0)}<span class="bg-eq">=</span>${chips(r.ing)}
      <small class="bg-note">${r.bench ? `${esc(T('bench'))}: ${esc(name(r.bench))}` : esc(T('inv'))}${r.tool ? ` · ${esc(T('tool'))}: ${esc(name(r.tool))}` : ''}</small>
    </div>`).join('');
  const more = `<section class="bg-more"><h2 class="bg-more-h">${esc(T('moreTitle'))}</h2>${moreBlock(`
    <h3>${esc(T('howH'))}</h3><p>${esc(T('howT'))}</p><p>${esc(T('approx'))}</p>
    <h3>${esc(T('tTools'))}</h3><p>${esc(T('upHow'))}</p>${toolBars}
    <h3>${esc(T('tCost'))}</h3>${costFlow}
    <h3>${esc(T('tTips'))}</h3><div class="guide-cards bg-tips">${tips.map(tipCard).join('')}</div>
    <h3>${esc(T('tSI'))}</h3>${tSI}
    <h3>${esc(T('tHP'))}</h3>${tHP}
    <p class="bg-small">${esc(T('explNote'))} ${esc(T('shapesNote', { t: n(data.shapes.total), r: n(data.shapes.reduced), m: data.shapes.multipliers.map((x) => `×${n(x, 3)}`).join(', ') }))}</p>
    <h3>${esc(T('tUp'))}</h3>${tUp}
    <p class="bg-small">${esc(T('upTimeNote', { h: baseHits }))}</p>
    <h3>${esc(T('thTool'))}</h3>${tTools}
    <h3>${esc(T('tTotal'))}</h3>${totals}
    <h3>${esc(T('tRecipes'))}</h3><div class="bg-recipes">${recipes}</div>`)}</section>`;

  // abas: calculadora de vão | planejador de base contra horda (construction-planner.js, baixado só ao abrir a aba)
  const tabs = `<div class="bg-tabs" role="tablist">
    <button type="button" class="guide-chip bg-tab" role="tab" data-tab="span" aria-selected="true">${esc(T('tabSpan'))}</button>
    <button type="button" class="guide-chip bg-tab" role="tab" data-tab="horde" aria-selected="false">${esc(T('tabHorde'))}</button>
  </div>`;
  box.innerHTML = tabs + `<div data-panel="span">${strip}${calc}</div><section class="bg-plan" data-panel="horde" hidden></section>` + more;
  let planner = null;
  function showTab(tab) {
    box.querySelectorAll('.bg-tab').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
    box.querySelectorAll('[data-panel]').forEach((p) => { p.hidden = p.dataset.panel !== tab; });
    if (tab === 'horde' && !planner) {
      const el = box.querySelector('[data-panel="horde"]');
      el.innerHTML = `<p class="bg-small">${esc(t('site.loading'))}</p>`;
      planner = import('./construction-planner.js').then((m) => m.initPlanner(el, { data, items, chip, chips, matIcon, params }))
        .catch((e) => { el.innerHTML = `<div class="items-error">${esc(e.message)}</div>`; });
    }
    if (tab === 'span' && svgBox.clientWidth) draw();
  }
  box.querySelector('.bg-tabs').addEventListener('click', (e) => { const b = e.target.closest('.bg-tab'); if (b) showTab(b.dataset.tab); });

  // ------------------------------------------------------------ painel da calculadora
  const svgBox = box.querySelector('#bg-svg');
  const numIn = box.querySelector('#bg-len-n');
  const result = box.querySelector('#bg-result');
  let cur = cb.id ? cb : mats[0];
  let len = cur.span;
  function panel() {
    const m = cur;
    const lv = path.indexOf(m);
    const nt = [!m.recipe && T('noRecipe'), m.hidden && T('notInMenu'), m.pickup && T('pickup')].filter(Boolean);
    const up = m.upgrade;
    box.querySelector('#bg-stats').innerHTML = `
      <div class="bg-stat is-main" style="--c:${COLOR[m.id]}"><small>${esc(lv >= 0 ? T('lvShort', { n: lv + 1 }) : T('variant'))} · ${esc(pick(m, 'name'))}</small><strong>${esc(T('spanV', { n: m.span }))}</strong><span>${esc(T('spanD'))}${nt.length ? ` · ${esc(nt.join(' · '))}` : ''}</span></div>
      <div class="bg-stat"><small>${esc(T('weight'))}</small><strong>${n(m.glue)}</strong><span>${esc(T('weightD', { m: n(m.mass) }))}</span></div>
      <div class="bg-stat"><small>${esc(T('hp'))}</small><strong>${n(m.hp)}</strong><span>${esc(T('hpD', { e: n(m.explosion || 0) }))}</span></div>
      <div class="bg-stat is-next"><small>${esc(T('next'))}</small>${up ? `<div class="bg-stat-up">${chip(up.id, up.n)}<span>→ ${esc(name(up.to))}</span></div>` : `<strong class="bg-stat-max">${esc(T('maxLevel'))}</strong>`}</div>`;
    box.querySelectorAll('.bg-tile').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mat === m.id)));
    draw();
  }
  // desenho do vão em isométrico (meio 3D): cubos com topo claro e laterais sombreadas, chão em grade,
  // pilar de 3 blocos até a laje. Formatos: linha, anel, cruz, laje e L. A distância de cada bloco ao pilar
  // conta em passos pelos 4 lados (|x| + |y|): a sustentação do jogo passa de bloco em bloco pelos lados.
  // Blocos a mais de "span" passos ficam em vermelho, um pouco mais baixos e tremendo; os do limite têm borda amarela.
  const shade = (hex, f) => {
    const v = parseInt(hex.slice(1), 16);
    const c = (k) => Math.max(0, Math.min(255, Math.round(((v >> k) & 255) * f)));
    return `rgb(${c(16)},${c(8)},${c(0)})`;
  };
  let shape = 'line';
  function draw() {
    const m = cur;
    const PH = 3;                                            // altura do pilar, em blocos
    const cells = shapeCells(shape, len).map(([x, y]) => ({ x, y, d: Math.abs(x) + Math.abs(y) }));
    const bad = cells.filter((c) => c.d > m.span).length;
    const ok = bad === 0;
    const W = Math.max(260, Math.round(svgBox.clientWidth || 520));
    const HMAX = Math.max(190, Math.min(300, Math.round(W * 0.62)));
    // limites do desenho (unidades de "a" = meia largura do topo de um cubo)
    const ext = Math.max(1, ...cells.map((c) => Math.max(Math.abs(c.x), Math.abs(c.y))));
    const minC = { x: Math.min(0, ...cells.map((c) => c.x)) - 1, y: Math.min(0, ...cells.map((c) => c.y)) - 1 };
    const maxC = { x: Math.max(0, ...cells.map((c) => c.x)) + 1, y: Math.max(0, ...cells.map((c) => c.y)) + 1 };
    const rulerY = maxC.y + 0.9;                              // régua no chão, à frente do formato
    const HH = 1.15;                                         // altura de um cubo, em "a"
    const proj = (x, y, z) => [(x - y), (x + y) / 2 - z * HH];
    const pts = [];
    [[minC.x - 0.5, minC.y - 0.5], [maxC.x + 0.5, minC.y - 0.5], [maxC.x + 0.5, rulerY + 0.8], [minC.x - 0.5, rulerY + 0.8]]
      .forEach(([x, y]) => { pts.push(proj(x, y, 0)); pts.push(proj(x, y, PH + 1)); });
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const LBL = 22;                                          // espaço do rótulo "máx." em cima
    const a = Math.max(3, Math.min(26, (W - 16) / (Math.max(...xs) - Math.min(...xs)), (HMAX - LBL - 10) / (Math.max(...ys) - Math.min(...ys))));
    const ox = (W - (Math.max(...xs) - Math.min(...xs)) * a) / 2 - Math.min(...xs) * a;
    const oy = LBL - Math.min(...ys) * a;
    const H = Math.round((Math.max(...ys) - Math.min(...ys)) * a + LBL + 10);
    const P = (x, y, z) => { const [px, py] = proj(x, y, z); return `${(ox + px * a).toFixed(1)},${(oy + py * a).toFixed(1)}`; };
    const base = COLOR[m.id] || '#888888';
    const cube = (x, y, z, kind) => {
      const col = kind === 'bad' ? '#d9474c' : base;
      const top = [P(x - 0.5, y - 0.5, z + 1), P(x + 0.5, y - 0.5, z + 1), P(x + 0.5, y + 0.5, z + 1), P(x - 0.5, y + 0.5, z + 1)].join(' ');
      const right = [P(x + 0.5, y - 0.5, z + 1), P(x + 0.5, y + 0.5, z + 1), P(x + 0.5, y + 0.5, z), P(x + 0.5, y - 0.5, z)].join(' ');
      const left = [P(x - 0.5, y + 0.5, z + 1), P(x + 0.5, y + 0.5, z + 1), P(x + 0.5, y + 0.5, z), P(x - 0.5, y + 0.5, z)].join(' ');
      const edge = kind === 'bad' ? '#ff8a8d' : 'rgba(0,0,0,0.45)';
      return `<polygon points="${right}" fill="${shade(col, 0.62)}" stroke="${edge}" stroke-width="0.6"/>`
        + `<polygon points="${left}" fill="${shade(col, 0.8)}" stroke="${edge}" stroke-width="0.6"/>`
        + `<polygon points="${top}" fill="${shade(col, kind === 'top' ? 1.35 : 1.08)}" stroke="${kind === 'max' ? '#ecd760' : kind === 'top' ? '#ffffff' : edge}" stroke-width="${kind === 'max' || kind === 'top' ? 2 : 0.6}"/>`;
    };
    let s = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(T(`sh_${shape}`))}: ${len}" xmlns="http://www.w3.org/2000/svg">`;
    // chão: losango de terra com grade isométrica
    const g0 = { x1: minC.x - 0.5, y1: minC.y - 0.5, x2: maxC.x + 0.5, y2: rulerY + 0.8 };
    s += `<polygon points="${[P(g0.x1, g0.y1, 0), P(g0.x2, g0.y1, 0), P(g0.x2, g0.y2, 0), P(g0.x1, g0.y2, 0)].join(' ')}" fill="#33291f" stroke="#5f7a3a" stroke-width="2"/>`;
    let grid = '';
    for (let x = Math.ceil(g0.x1); x <= g0.x2; x += 1) grid += `M${P(x - 0.5, g0.y1, 0)}L${P(x - 0.5, g0.y2, 0)}`;
    for (let y = Math.ceil(g0.y1); y <= g0.y2; y += 1) grid += `M${P(g0.x1, y - 0.5, 0)}L${P(g0.x2, y - 0.5, 0)}`;
    s += `<path d="${grid}" stroke="rgba(255,255,255,0.07)" stroke-width="1" fill="none"/>`;
    const gl = proj(g0.x1, g0.y2, 0);                        // canto esquerdo do chão, longe da régua
    s += `<text x="${(ox + gl[0] * a + 4).toFixed(1)}" y="${(oy + gl[1] * a + 14).toFixed(1)}" class="bg-svg-t">${esc(T('ground'))}</text>`;
    // régua (cota) no chão, paralela ao braço +x, do pilar até o fim do braço
    const armX = Math.max(0, ...cells.filter((c) => c.y === 0 && c.x > 0).map((c) => c.x));
    if (armX) {
      const lim = Math.min(armX, m.span);
      s += `<path d="M${P(0.5, rulerY, 0)}L${P(lim + 0.5, rulerY, 0)}" stroke="#39d98a" stroke-width="2"/>`;
      if (armX > m.span) s += `<path d="M${P(lim + 0.5, rulerY, 0)}L${P(armX + 0.5, rulerY, 0)}" stroke="#ff6b6e" stroke-width="2"/>`;
      let ticks = '';
      for (let i = 0; i <= armX; i += 1) ticks += `<path d="M${P(i + 0.5, rulerY - 0.18, 0)}L${P(i + 0.5, rulerY + 0.18, 0)}" stroke="${i > m.span ? '#ff6b6e' : '#39d98a'}" stroke-width="${i === 0 || i === armX ? 2 : 1}"/>`;
      s += ticks;
      const [tx, ty] = proj(armX / 2 + 0.5, rulerY + 0.55, 0);
      s += `<text x="${(ox + tx * a).toFixed(1)}" y="${(oy + ty * a + 10).toFixed(1)}" text-anchor="middle" class="bg-svg-t bg-svg-ruler ${armX > m.span ? 'bg-svg-bad' : 'bg-svg-ok'}">${esc(armX > m.span ? T('overShort', { n: armX, s: m.span }) : T('spanV', { n: armX }))}</text>`;
    }
    // cubos em ordem de profundidade (de trás para a frente): pilar + formato
    const list = [];
    for (let z = 0; z < PH; z += 1) list.push({ x: 0, y: 0, z, kind: 'pillar' });
    list.push({ x: 0, y: 0, z: PH, kind: 'top' });       // topo do pilar destacado (centro do anel e da laje)
    cells.forEach((c) => {
      const k = c.d - m.span;
      list.push({ x: c.x, y: c.y, z: k > 0 ? PH - Math.min(0.7, 0.12 + k * 0.08) : PH, kind: k > 0 ? 'bad' : k === 0 ? 'max' : 'ok', k });
    });
    list.sort((p, q) => (p.x + p.y) - (q.x + q.y) || p.z - q.z || p.x - q.x);
    s += list.map((c) => (c.kind === 'bad'
      ? `<g class="bg-fall" style="animation-delay:${((c.k || 0) % 4) * 0.08}s">${cube(c.x, c.y, c.z, 'bad')}</g>`
      : cube(c.x, c.y, c.z, c.kind))).join('');
    // rótulo do limite em cima do bloco "máx." do braço +x (ou do mais à frente)
    const mx = cells.find((c) => c.y === 0 && c.x === m.span) || cells.find((c) => c.d === m.span);
    if (mx) {
      const [lx, ly] = proj(mx.x, mx.y, PH + 1);
      const X = ox + lx * a;
      const Y = oy + ly * a - a * 0.5;
      s += `<path d="M${(X - 5).toFixed(1)} ${(Y - 9).toFixed(1)}h10l-5 6z" fill="#ecd760"/>`;
      s += `<text x="${Math.min(W - 30, Math.max(30, X)).toFixed(1)}" y="${(Y - 12).toFixed(1)}" text-anchor="middle" class="bg-svg-t bg-svg-max">${esc(T('maxShort', { n: m.span }))}</text>`;
    }
    const [plx, ply] = proj(-0.5, 0.5, PH / 2);
    s += `<text x="${(ox + plx * a - 6).toFixed(1)}" y="${(oy + ply * a).toFixed(1)}" text-anchor="end" class="bg-svg-t">${esc(T('pillar'))}</text>`;
    s += '</svg>';
    svgBox.innerHTML = s;
    if (document.activeElement !== numIn) numIn.value = String(len);
    box.querySelectorAll('.bg-shape').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.shape === shape)));
    box.querySelector('#bg-svg-note').textContent = shape === 'line' ? '' : T('approxShort');
    result.className = `bg-result ${ok ? 'is-ok' : 'is-bad'}`;
    if (shape === 'line') {
      const vars = { n: len, m: n(m.mass), w: n(len * m.mass), g: n(m.glue) };
      result.innerHTML = `<strong>${esc(T(ok ? 'holds' : 'falls'))}</strong> <span>${esc(T(ok ? 'calcOk' : 'calcBad', vars))}</span>`;
    } else {
      result.innerHTML = `<strong>${esc(T(ok ? 'holds' : 'partFalls'))}</strong> <span>${esc(T(ok ? 'shapeOk' : 'shapeBad', { t: cells.length, b: bad, s: m.span }))}</span>`;
    }
  }
  // redesenha quando a largura muda (janela, celular girado), para os blocos ocuparem o espaço
  let lastW = 0;
  if (window.ResizeObserver) {
    new ResizeObserver(() => {
      const w = Math.round(svgBox.clientWidth);
      if (w && Math.abs(w - lastW) > 4 && svgBox.isConnected) { lastW = w; draw(); }
    }).observe(svgBox);
  }
  const setLen = (v) => { len = Math.max(1, Math.min(MAX_LEN, Math.round(Number(v) || 1))); draw(); };
  numIn.addEventListener('input', () => { if (numIn.value !== '') setLen(numIn.value); });
  numIn.addEventListener('change', () => { numIn.value = String(len); });
  box.addEventListener('click', (e) => {
    const c = e.target.closest('.bg-tile');
    if (c) { cur = byId.get(c.dataset.mat) || cur; len = cur.span; panel(); return; }
    const shp = e.target.closest('.bg-shape');
    if (shp) { shape = shp.dataset.shape; draw(); return; }
    const sp = e.target.closest('[data-step]');
    if (sp) { setLen(len + Number(sp.dataset.step)); return; }
    const a = e.target.closest('[data-item-link]');
    if (a) { e.preventDefault(); if (items.has(a.dataset.itemLink)) openItemModal(a.dataset.itemLink); }
  });
  panel();
  if (params.get('tab') === 'horda') showTab('horde');   // link da página Horda: #construcao?tab=horda&gs=N

  // ------------------------------------------------------------ dica decorada (a mesma caixa do Builder Maker)
  const short = (s, max = 300) => (s.length > max ? `${s.slice(0, max).replace(/\s+\S*$/, '')}…` : s);
  function tipHtml(el) {
    const [kind, id] = (el.dataset.tip || '').split(/:(.*)/s);
    let head; let sub = ''; let desc = '';
    if (kind === 'mat') {
      const m = byId.get(id);
      if (!m) return '';
      head = m;
      sub = `${n(m.hp)} ${T('hp')} · ${T('span')}: ${T('spanV', { n: m.span })}`;
      desc = pick(m, 'desc');
    } else {
      head = items.get(id) || byId.get(id);
      if (!head) return '';
      desc = pick(head, 'desc');
    }
    return `<div class="talent-tip-head">${head.icon ? `<img src="${esc(head.icon)}" alt="" />` : ''}<div><strong>${esc(pick(head, 'name'))}</strong>${sub ? `<span>${esc(sub)}</span>` : ''}</div></div>
      ${desc ? `<p>${escLines(short(desc))}</p>` : ''}`;
  }
  document.querySelectorAll('.talent-tip.bg-tipbox').forEach((x) => x.remove());
  const tip = document.createElement('div');
  tip.className = 'talent-tip bg-tipbox';
  tip.setAttribute('role', 'tooltip');
  tip.hidden = true;
  document.body.appendChild(tip);
  let tipFor = null;
  let timer = null;
  const hide = () => { clearTimeout(timer); tipFor = null; tip.hidden = true; };
  function show(el) {
    if (!el.isConnected) return;
    const html = tipHtml(el);
    if (!html) { hide(); return; }
    tip.innerHTML = html;
    tip.hidden = false;
    tipFor = el;
    const r = el.getBoundingClientRect();
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    let top = r.bottom + 8;
    if (top + h > window.innerHeight - 8) top = r.top - h - 8;
    top = Math.max(8, Math.min(top, window.innerHeight - h - 8));
    const left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, window.innerWidth - w - 8));
    tip.style.left = `${Math.round(left)}px`;
    tip.style.top = `${Math.round(top)}px`;
  }
  box.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'touch') return;
    const el = e.target.closest('[data-tip]');
    if (!el || el === tipFor) return;
    clearTimeout(timer);
    timer = setTimeout(() => show(el), 60);
  });
  box.addEventListener('pointerout', (e) => {
    const el = e.target.closest('[data-tip]');
    if (el && !el.contains(e.relatedTarget)) hide();
  });
  box.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return;
    const el = e.target.closest('[data-tip]');
    if (el && !el.closest('.bg-tile')) show(el); else hide();
  });
  window.addEventListener('scroll', () => { if (!tip.hidden) hide(); }, { capture: true, passive: true });
  window.addEventListener('hashchange', hide);
}
