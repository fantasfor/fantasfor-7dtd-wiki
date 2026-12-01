// Armaduras: mesma organização da página Armaduras da Soulmask (lista de conjuntos à esquerda, detalhe à direita,
// abas no topo e comparação), com os dados do 7 Days: conjuntos (ArmorGroup), peças com atributos por qualidade,
// bônus do conjunto completo (buffs.xml: muda com a MENOR qualidade entre as 4 peças), mods que encaixam e onde conseguir.
// Dados: armor-sets.json, items.json, recipes.json, meta.json, benches.json (tools/build_data.py).
import { t, tCount, pick } from '../i18n.js';
import { loadData, loadIndex, esc, escLines, normalize, fmtNum, iconImg, openItemModal, qualityRange, recipeBlock, unlockLinks, ingredientChip, moreBlock } from '../data.js';
import { bindInfoTip, itemTip } from '../info-tip.js';

const SLOTS = ['Head', 'Chest', 'Hands', 'Feet'];
const WEIGHTS = ['light', 'medium', 'heavy'];
const STATS = ['PhysicalDamageResist', 'ElementalDamageResist', 'DegradationMax', 'ModSlots', 'CarryCapacity'];
const WEIGHT_KEY = 'armors_weight';
const Q_KEY = 'armors_q';

// efeito próprio da peça: a linha do meio da descrição do jogo ("Armadura leve\n<efeito>\n\nBônus de conjunto...")
function pieceEffect(it) {
  const first = (pick(it, 'desc') || '').split('\n\n')[0].split('\n');
  return first.length > 1 ? first.slice(1).join(' ') : first[0] || '';
}

// nome do efeito do bônus de conjunto (passive_effect do buffs.xml)
function fxLabel(f) {
  const tags = f.tags || [];
  if (f.s === 'BuffResistance') {
    const inf = tags.includes('buffInfectionCatch');
    const inj = tags.some((x) => x !== 'buffInfectionCatch');
    return t(inf && inj ? 'armors.fx.injuriesInfection' : inf ? 'armors.fx.infection' : 'armors.fx.injuries');
  }
  if (f.s === 'PhysicalDamageResist' && f.op === 'add') return t('armors.fx.armorRating');
  if (tags.length && t(`armors.fx.${f.s}`) !== `armors.fx.${f.s}`) return t(`armors.fx.${f.s}`);
  const k = `stat.${f.s}`;
  return t(k) !== k ? t(k) : f.s;
}

function fxValue(f) {
  const v = f.v[0];
  const pct = f.op === 'perc' || f.s === 'BuffResistance';
  const n = pct ? v * 100 : v;
  return `${n > 0 ? '+' : ''}${fmtNum(n, Math.abs(n) < 10 && n % 1 ? 1 : 0)}${pct ? '%' : ''}`;
}

const statAt = (arr, q, stat) => {
  const v = arr?.[Math.min(q, arr.length) - 1];
  if (v == null) return '';
  return `${fmtNum(v, 1)}${stat.endsWith('Resist') ? '%' : ''}`;
};

export async function initArmorsPage(root, params) {
  const list = root.querySelector('#armaduras-list');
  const search = root.querySelector('#armaduras-search');
  const detail = root.querySelector('#armaduras-detail');
  const cmpPanel = root.querySelector('#armaduras-comparison');
  const cmpGrid = root.querySelector('#armaduras-comparison-grid');
  const cmpToggle = root.querySelector('#armaduras-compare-toggle');
  const cmpClear = root.querySelector('#armaduras-comparison-clear');
  const segButtons = [...root.querySelectorAll('[data-weight]')];

  let sets; let items; let recipes; let meta; let benches;
  try {
    [sets, items, recipes, meta, benches] = await Promise.all([
      loadData('armor-sets'), loadIndex('items'), loadData('recipes'), loadData('meta'), loadData('benches')
    ]);
  } catch (e) {
    list.innerHTML = `<div class="armaduras-error">${esc(t('common.errorLoading', { msg: e.message }))}</div>`;
    return;
  }
  const byId = new Map(sets.map((s) => [s.id, s]));
  const recipeOf = new Map();
  recipes.forEach((r) => { if (!recipeOf.has(r.item)) recipeOf.set(r.item, r); });
  // mods de armadura: para cada peça, quais encaixam (lista "compat" de cada mod)
  const modsOf = new Map();
  [...items.values()].filter((m) => m.kind === 'mod' && m.compat?.length).forEach((m) => m.compat.forEach((pid) => {
    if (!modsOf.has(pid)) modsOf.set(pid, []);
    modsOf.get(pid).push(m.id);
  }));
  const hay = new Map(sets.map((s) => [s.id, normalize(`${s.name_pt} ${s.name_en} ${s.pieces.map((p) => `${items.get(p.id)?.name_pt} ${items.get(p.id)?.name_en}`).join(' ')}`)]));

  let weight = 'all';
  let q = 6;
  try {
    const w = localStorage.getItem(WEIGHT_KEY);
    if (WEIGHTS.includes(w)) weight = w;
    const sq = Number(localStorage.getItem(Q_KEY));
    if (sq >= 1 && sq <= 6) q = sq;
  } catch (e) { /* ignora */ }
  let compare = false;
  let chosen = [];
  let cmpSlot = 'all';
  let current = null;

  const isFull = (s) => s.pieces.length >= 4;
  const visible = () => {
    const qn = normalize(search.value);
    return sets.filter((s) => (weight === 'all' || s.weight === weight) && (!qn || hay.get(s.id).includes(qn)));
  };

  // ---------------------------------------------------------------- lista (agrupada por peso)
  function itemHtml(s) {
    const isCur = !compare && current?.id === s.id;
    const isCmp = compare && chosen.some((c) => c.id === s.id);
    return `<li><button type="button" class="arm-item${isCur || isCmp ? ' is-selected' : ''}" data-set-id="${esc(s.id)}" aria-pressed="${isCur || isCmp}">
      <img src="${esc(s.icon || '')}" alt="" loading="lazy" width="44" height="44" />
      <span class="arm-item-name">${esc(pick(s, 'name'))}</span>
      ${isFull(s) ? '' : `<small class="arm-item-n">${esc(tCount('armors.pieces', s.pieces.length))}</small>`}
    </button></li>`;
  }
  const itemsList = (arr) => `<ul class="arm-group">${arr.map(itemHtml).join('')}</ul>`;

  function renderList() {
    const vis = visible();
    const groups = [
      ...WEIGHTS.map((w) => ({ label: t(`armors.w.${w}`), items: vis.filter((s) => s.weight === w && isFull(s)) })),
      { label: t('armors.groupOther'), items: vis.filter((s) => !isFull(s)), fold: true }
    ].filter((g) => g.items.length);
    if (!groups.length) { list.innerHTML = `<p class="arm-subtitle">${esc(t('armors.none'))}</p>`; return; }
    const open = (g) => !g.fold || search.value || g.items.some((s) => current?.id === s.id || chosen.includes(s));
    list.innerHTML = groups.map((g) => (g.fold
      ? `<details class="arm-fold" ${open(g) ? 'open' : ''}><summary class="arm-group-title">${esc(g.label)} <small>${g.items.length}</small></summary>${itemsList(g.items)}</details>`
      : `<h2 class="arm-group-title">${esc(g.label)} <small>${g.items.length}</small></h2>${itemsList(g.items)}`)).join('');
  }

  // ---------------------------------------------------------------- bônus do conjunto (por qualidade mínima)
  function bonusHtml(set, active = q) {
    const text = pick(set, 'bonus');
    const fx = set.fx || [];
    if (!fx.length) {
      return text ? `<div class="set-tier is-active"><strong class="set-tier-label">${esc(t('armors.fullSet'))}</strong><p class="set-tier-effect">${escLines(text)}</p></div>`
        : `<p class="arm-desc">${esc(t('armors.noSetBonus'))}</p>`;
    }
    const always = fx.filter((f) => f.q == null);
    return [1, 2, 3, 4, 5, 6].map((n) => {
      const lines = [...always, ...fx.filter((f) => f.q === n)];
      return `<div class="set-tier ${n === active ? 'is-active' : 'is-locked'}">
        <strong class="set-tier-label">${esc(t('armors.tierQ', { n }))}</strong>
        <ul class="stat-list">${lines.map((f) => `<li class="stat-line"><span class="stat-label">${esc(fxLabel(f))}</span><span class="stat-value">${esc(fxValue(f))}</span></li>`).join('')}</ul>
      </div>`;
    }).join('');
  }

  // ---------------------------------------------------------------- peças
  function statsAt(p, qq) {
    const used = STATS.filter((s) => p.stats[s]);
    return `<ul class="stat-list">${used.map((s) => `<li class="stat-line"><span class="stat-label">${esc(t(`stat.${s}`))}</span><span class="stat-value">${esc(statAt(p.stats[s], qq, s))}</span></li>`).join('')}</ul>`;
  }

  function qTable(p) {
    const used = STATS.filter((s) => p.stats[s]);
    return `<div class="guide-table-wrap"><table class="guide-table arm-q-table">
      <thead><tr><th title="${esc(t('armors.quality'))}">Q</th>${used.map((s) => `<th>${esc(t(`stat.${s}`))}</th>`).join('')}</tr></thead>
      <tbody>${[1, 2, 3, 4, 5, 6].map((n) => `<tr class="${n === q ? 'is-q' : ''}"><th scope="row"><span class="arm-q q${n}">${n}</span></th>${used.map((s) => `<td>${esc(statAt(p.stats[s], n, s))}</td>`).join('')}</tr>`).join('')}</tbody>
    </table></div>`;
  }

  function piecesHtml(set) {
    return `<ul class="arm-pieces">${SLOTS.map((slot) => set.pieces.find((p) => p.slot === slot)).filter(Boolean).map((p) => {
      const it = items.get(p.id) || { id: p.id };
      const r = recipeOf.get(p.id);
      const more = `<h4 class="arm-cat">${esc(t('armors.allQ'))}</h4>${qTable(p)}
        ${r ? `<h4 class="arm-cat">${esc(t('armors.craft'))}</h4>${recipeBlock(r, items, benches)}` : ''}
        <p><a class="item-modal-link" href="#mapa?loot=${encodeURIComponent(p.id)}">${esc(t('items.findOnMap'))}</a></p>`;
      return `<li class="arm-piece">
        <button type="button" class="arm-piece-btn" data-item-id="${esc(p.id)}" data-tip="item:${esc(p.id)}">
          ${iconImg(it, 'arm-piece-icon')}
          <span class="arm-piece-text">
            <span class="arm-piece-slot">${esc(t(`armors.slot.${p.slot}`))}</span>
            <span class="arm-piece-name">${esc(pick(it, 'name'))}</span>
          </span>
        </button>
        ${pieceEffect(it) ? `<p class="arm-piece-fx">${esc(pieceEffect(it))}</p>` : ''}
        ${statsAt(p, q)}
        ${moreBlock(more)}
      </li>`;
    }).join('')}</ul>`;
  }

  // mods que encaixam: os que servem em todas as peças primeiro, depois os de cada parte
  function modsHtml(set) {
    const per = new Map(set.pieces.map((p) => [p.id, new Set(modsOf.get(p.id) || [])]));
    const all = [...new Set([].concat(...[...per.values()].map((x) => [...x])))];
    if (!all.length) return `<p class="arm-desc">${esc(t('armors.modsNone'))}</p>`;
    const inAll = all.filter((m) => [...per.values()].every((x) => x.has(m)));
    const chip = (id) => ingredientChip(items, id, 0).replace('class="ing-chip"', `class="ing-chip" data-tip="item:${esc(id)}"`);
    const rows = set.pieces.length > 1 ? SLOTS.map((slot) => {
      const p = set.pieces.find((x) => x.slot === slot);
      const only = p ? [...per.get(p.id)].filter((m) => !inAll.includes(m)) : [];
      return only.length ? `<h4 class="arm-cat">${esc(t(`armors.slot.${slot}`))}</h4><div class="used-in">${only.map(chip).join('')}</div>` : '';
    }).join('') : '';
    return `${inAll.length ? `<h4 class="arm-cat">${esc(t(set.pieces.length > 1 ? 'armors.modsAll' : 'armors.modsPiece'))}</h4><div class="used-in">${inAll.map(chip).join('')}</div>` : ''}
      ${rows ? moreBlock(rows) : ''}`;
  }

  function whereHtml(set) {
    const unl = [...new Set(set.pieces.flatMap((p) => items.get(p.id)?.unlockedBy || []))];
    const links = unlockLinks(meta, items, unl);
    const bench = [...new Set(set.pieces.flatMap((p) => recipeOf.get(p.id)?.benches || []))].map((b) => benches[b]).filter(Boolean);
    const val = items.get(set.pieces[0].id)?.value;
    return `<ul class="arm-where">
      ${bench.length ? `<li><strong>${esc(t('armors.craft'))}:</strong> ${bench.map((b) => `<span class="bench-chip">${b.icon ? `<img src="${esc(b.icon)}" alt="" loading="lazy" />` : ''}${esc(pick(b, 'name'))}</span>`).join('')}</li>` : ''}
      ${links ? `<li><strong>${esc(t('items.unlockedBy'))}:</strong> <span class="used-in">${links}</span></li>` : ''}
      <li>${esc(t('armors.whereLoot'))} <a class="item-modal-link" href="#mapa?loot=${encodeURIComponent(set.pieces[0].id)}">${esc(t('items.findOnMap'))}</a></li>
      ${val ? `<li>${esc(t('common.value'))}: <strong>${esc(fmtNum(val, 0))}</strong> ${esc(t('armors.perPiece'))}</li>` : ''}
    </ul>`;
  }

  const qButtons = (attr) => [1, 2, 3, 4, 5, 6].map((n) => `<button type="button" class="gs-qbtn q${n}" ${attr}="${n}" aria-pressed="${n === q}">${n}</button>`).join('');

  function renderDetail() {
    const set = current;
    if (!set) { detail.innerHTML = ''; return; }
    detail.innerHTML = `
      <header class="arm-detail-head">
        <img class="arm-detail-icon" src="${esc(set.icon || '')}" alt="" />
        <div>
          <span class="arm-kind arm-kind-${esc(set.weight)}">${esc(t(`armors.w.${set.weight}`))} · ${esc(tCount('armors.pieces', set.pieces.length))}</span>
          <h2>${esc(pick(set, 'name'))}</h2>
          <p class="arm-desc">${escLines((pick(set, 'bonus') || '').split('\n\n')[0] || pieceEffect(items.get(set.pieces[0].id) || {}))}</p>
        </div>
      </header>
      <div class="arm-qbar"><span>${esc(t('armors.quality'))}</span><div class="arm-qbtns">${qButtons('data-q')}</div></div>
      ${isFull(set) ? `<h3 class="arm-section-title">${esc(t('armors.setBonus'))}</h3>
      <div class="arm-bonuses">${bonusHtml(set)}</div>
      ${set.fx?.length ? `<p class="arm-random-note">${esc(t('armors.tierNote'))}</p>` : ''}` : ''}
      <h3 class="arm-section-title">${esc(t('armors.setPieces'))}</h3>
      ${piecesHtml(set)}
      <h3 class="arm-section-title">${esc(t('armors.mods'))}</h3>
      ${modsHtml(set)}
      <h3 class="arm-section-title">${esc(t('armors.where'))}</h3>
      ${whereHtml(set)}`;
  }

  // ---------------------------------------------------------------- comparação (soma das peças na qualidade escolhida)
  function totals(set, slot) {
    const m = new Map();
    set.pieces.filter((p) => slot === 'all' || p.slot === slot).forEach((p) => STATS.forEach((s) => {
      const v = p.stats[s]?.[q - 1];
      if (v != null) m.set(s, (m.get(s) || 0) + v);
    }));
    return m;
  }

  function compareTable(a, b, slot) {
    const ma = totals(a, slot);
    const mb = totals(b, slot);
    const keys = STATS.filter((s) => ma.has(s) || mb.has(s));
    if (!keys.length) return `<p class="arm-subtitle">${esc(t('armors.cmpEmpty'))}</p>`;
    let winsA = 0; let winsB = 0;
    const fmtV = (v, s) => (v == null ? '—' : `${fmtNum(v, 1)}${s.endsWith('Resist') ? '%' : ''}`);
    const rows = keys.map((s) => {
      const va = ma.get(s); const vb = mb.get(s);
      const d = (vb || 0) - (va || 0);
      const better = Math.abs(d) < 1e-9 ? 0 : d > 0 ? 1 : -1;
      if (better > 0) winsB += 1; else if (better < 0) winsA += 1;
      const dTxt = better === 0 ? '=' : `${d > 0 ? '+' : ''}${fmtNum(d, 1)}${s.endsWith('Resist') ? '%' : ''}`;
      return `<tr><th scope="row">${esc(t(`stat.${s}`))}</th>
        <td class="${better < 0 ? 'arm-win' : ''}">${esc(fmtV(va, s))}</td>
        <td class="${better > 0 ? 'arm-win' : ''}">${esc(fmtV(vb, s))}</td>
        <td class="arm-diff ${better > 0 ? 'is-up' : better < 0 ? 'is-down' : ''}">${esc(dTxt)}</td></tr>`;
    }).join('');
    return `<p class="arm-cmp-score"><span><strong>A</strong> ${esc(t('armors.cmpScoreOne', { name: pick(a, 'name'), n: winsA }))}</span><span><strong>B</strong> ${esc(t('armors.cmpScoreOne', { name: pick(b, 'name'), n: winsB }))}</span></p>
      <div class="guide-table-wrap"><table class="guide-table arm-cmp-table">
        <thead><tr><th>${esc(t('armors.cmpStat'))}</th><th title="${esc(pick(a, 'name'))}">A</th><th title="${esc(pick(b, 'name'))}">B</th><th>${esc(t('armors.cmpDiff'))}</th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>
      <p class="arm-random-note">${esc(t('armors.cmpNote', { q }))}</p>`;
  }

  function renderCompare() {
    cmpPanel.hidden = !compare;
    detail.hidden = compare;
    cmpToggle.setAttribute('aria-pressed', String(compare));
    cmpToggle.classList.toggle('is-active', compare);
    if (!compare) return;
    const cards = chosen.map((set, i) => `
      <article class="arm-cmp-card">
        <header class="arm-detail-head">
          <img class="arm-detail-icon" src="${esc(set.icon || '')}" alt="" />
          <div>
            <span class="arm-kind arm-kind-${esc(set.weight)}">${i ? 'B' : 'A'} · ${esc(t(`armors.w.${set.weight}`))}</span>
            <h3>${esc(pick(set, 'name'))}</h3>
          </div>
        </header>
        <div class="arm-bonuses">${isFull(set) ? bonusHtml(set).replace(/<div class="set-tier is-locked">[\s\S]*?<\/div>/g, '') : `<p class="arm-desc">${esc(t('armors.noSetBonus'))}</p>`}</div>
      </article>`).join('');
    let table = '';
    if (chosen.length === 2) {
      const slots = ['all', ...SLOTS.filter((s) => chosen.some((c) => c.pieces.some((p) => p.slot === s)))];
      if (!slots.includes(cmpSlot)) cmpSlot = 'all';
      table = `<section class="arm-cmp-stats">
        <h3 class="arm-section-title">${esc(t('armors.cmpTitle'))}</h3>
        <div class="arm-qbar"><span>${esc(t('armors.quality'))}</span><div class="arm-qbtns">${qButtons('data-cq')}</div></div>
        <div class="guide-chips arm-cmp-slots">${slots.map((s) => `<button type="button" class="guide-chip${s === cmpSlot ? ' is-active' : ''}" data-cmp-slot="${s}" aria-pressed="${s === cmpSlot}">${esc(s === 'all' ? t('armors.cmpAll') : t(`armors.slot.${s}`))}</button>`).join('')}</div>
        ${compareTable(chosen[0], chosen[1], cmpSlot)}
      </section>`;
    }
    cmpGrid.innerHTML = chosen.length
      ? `${table}${cards}${chosen.length < 2 ? `<p class="arm-subtitle">${esc(t('armors.cmpPickOne'))}</p>` : ''}`
      : `<p class="arm-subtitle">${esc(t('armors.hint'))}</p>`;
  }

  function render() {
    segButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.weight === weight)));
    renderList();
    renderDetail();
    renderCompare();
  }

  function setQ(n) {
    q = n;
    try { localStorage.setItem(Q_KEY, String(q)); } catch (e) { /* ignora */ }
    renderDetail();
    renderCompare();
  }

  bindInfoTip(root, itemTip(items, (it) => {
    const p = sets.flatMap((s) => s.pieces).find((x) => x.id === it.id);
    if (!p) return {};
    return {
      sub: `${t(`armors.slot.${p.slot}`)} · ${t('armors.quality')} ${q}`,
      desc: [pieceEffect(it), ...STATS.filter((s) => p.stats[s]).map((s) => `${t(`stat.${s}`)}: ${statAt(p.stats[s], q, s)}`)].filter(Boolean).join('\n')
    };
  }));

  list.addEventListener('click', (e) => {
    const c = e.target.closest('[data-set-id]');
    const set = c && byId.get(c.dataset.setId);
    if (!set) return;
    if (compare) {
      const i = chosen.indexOf(set);
      if (i >= 0) chosen.splice(i, 1); else { if (chosen.length >= 2) chosen.shift(); chosen.push(set); }
    } else {
      current = set;
    }
    render();
    if (window.innerWidth < 900) (compare ? cmpPanel : detail).scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  search.addEventListener('input', renderList);
  segButtons.forEach((b) => b.addEventListener('click', () => {
    weight = b.dataset.weight;
    try { localStorage.setItem(WEIGHT_KEY, weight); } catch (e) { /* ignora */ }
    const vis = visible();
    if (current && !vis.includes(current) && vis.length) current = vis[0];
    render();
  }));
  root.addEventListener('click', (e) => {
    const qb = e.target.closest('[data-q], [data-cq]');
    if (qb && root.contains(qb)) { setQ(Number(qb.dataset.q || qb.dataset.cq)); return; }
    const link = e.target.closest('[data-item-link]');
    if (link && root.contains(link)) { e.preventDefault(); openItemModal(link.dataset.itemLink); return; }
    const p = e.target.closest('[data-item-id]');
    if (p && root.contains(p)) openItemModal(p.dataset.itemId);
  });
  cmpGrid.addEventListener('click', (e) => {
    const s = e.target.closest('[data-cmp-slot]');
    if (s) { cmpSlot = s.dataset.cmpSlot; renderCompare(); }
  });
  cmpToggle.addEventListener('click', () => {
    compare = !compare;
    // ao abrir a comparação, já começa com o conjunto que estava aberto
    if (compare && !chosen.length && current) chosen = [current];
    render();
  });
  cmpClear.addEventListener('click', () => { chosen = []; render(); });

  // #armaduras?set=groupX ou ?q=nome (link da janela do item)
  const qp = normalize(params.get('q') || '');
  const wanted = byId.get(params.get('set') || '') || (qp && sets.find((s) => normalize(pick(s, 'name')) === qp || normalize(s.name_pt) === qp || normalize(s.name_en) === qp));
  if (qp && !wanted) search.value = params.get('q');
  if (wanted && weight !== 'all' && wanted.weight !== weight) weight = 'all';
  current = wanted || visible().find(isFull) || visible()[0] || sets[0];
  render();
}
