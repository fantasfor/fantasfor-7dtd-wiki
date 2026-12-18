// Cozinha: todas as comidas e bebidas que se preparam no jogo (assets/data/cooking.json, de tools/build_cooking.py),
// com ingredientes, estação/ferramenta, tempo, efeitos (foods.json) e o que desbloqueia a receita.
// O jogador marca equipamentos, ingredientes e receitas aprendidas (salvo no navegador) e filtra
// "O que posso fazer agora".
import { t, tCount, pick, getLang } from '../i18n.js';
import { loadData, esc, escLines, normalize, fmtNum, openItemModal, buffBlock, moreBlock, categoryLabel } from '../data.js';

// ------------------------------------------------------------------ textos da página (PT / EN)
const TX = {
  pt: {
    title: 'Cozinha',
    subtitle: 'Todas as comidas e bebidas que você prepara no jogo: ingredientes, onde cozinhar, tempo, efeitos e como liberar a receita. Marque o que você tem e veja o que dá para fazer agora.',
    toolsTitle: 'Meus equipamentos',
    toolsHint: 'Fogueira, panela, grelha e estação que você já tem.',
    haveTitle: 'Ingredientes que tenho',
    haveHint: 'Toque para marcar. Também dá para marcar direto nos ingredientes de cada receita.',
    haveSearch: 'Filtrar ingredientes...',
    learnTitle: 'Receitas que aprendi',
    learnHint: 'Diga quantas revistas Comida Caseira Semanal você leu (o jogo mostra em Habilidades > Comida) e marque as receitas aprendidas por livro ou esquema.',
    magLabel: 'Revistas Comida Caseira Semanal lidas',
    markAll: 'Marcar todos',
    clear: 'Limpar',
    search: 'Buscar comida ou bebida...',
    allStations: 'Todas as estações',
    allEffects: 'Todos os efeitos',
    nowBtn: 'O que posso fazer agora',
    interBtn: 'Contar o que posso cozinhar antes',
    interTip: 'Ex.: se você tem água suja, panela e fogueira, a água fervida conta como ingrediente que você tem.',
    count: '{n} receitas',
    count1: '1 receita',
    countNow: '{n} de {total} receitas',
    none: 'Nenhuma receita encontrada.',
    noneNow: 'Nada para fazer com o que está marcado. Marque seus equipamentos, ingredientes e receitas acima.',
    ready: 'Pode fazer',
    missing: 'Falta: {list}',
    locked: 'Receita não aprendida',
    noStation: 'Falta: {list}',
    ingredients: 'Ingredientes',
    effects: 'Ao consumir',
    unlock: 'Como liberar',
    always: 'Sempre disponível (não precisa aprender)',
    magN: 'Comida Caseira Semanal: {n} revistas',
    learned: 'Já aprendi',
    notLearned: 'Marcar como aprendida',
    byMag: 'Liberada pelas revistas que você leu',
    time: 'Tempo',
    timeTip: 'Tempo base do jogo, sem bônus de perks ou livros.',
    timeAuto: 'Tempo base: a receita não traz tempo próprio; o jogo soma o tempo de cada ingrediente.',
    yields: 'Rende',
    station: 'Onde fazer',
    backpack: 'Mochila (sem estação)',
    campfireOnly: 'Fogueira (sem ferramenta)',
    plus: '{a} + {b}',
    have: 'Você tem',
    canCook: 'Você pode cozinhar isto antes',
    lack: 'Você não tem',
    clickHave: 'Clique para marcar ou desmarcar que você tem.',
    clickTool: 'Clique para marcar ou desmarcar que você tem este equipamento.',
    clickLearn: 'Clique para marcar ou desmarcar que você aprendeu.',
    details: 'Ver detalhes',
    buff: 'Dá efeito (buff)',
    cure: 'Cura algo',
    descMore: 'Descrição dos efeitos',
    haveCount: '{a} de {b}',
    magReq: 'Precisa de {n} revistas',
    onHave: 'Marcado: você tem',
    offHave: 'Não marcado',
    onTool: 'Marcado: você tem este equipamento',
    onLearn: 'Marcada: receita aprendida',
    offLearn: 'Não aprendida',
    qty: 'Quantidade: {n}'
  },
  en: {
    title: 'Kitchen',
    subtitle: 'Every food and drink you can make in the game: ingredients, where to cook it, time, effects and how to unlock the recipe. Mark what you have and see what you can make right now.',
    toolsTitle: 'My equipment',
    toolsHint: 'Campfire, cooking pot, grill and station you already have.',
    haveTitle: 'Ingredients I have',
    haveHint: 'Tap to mark. You can also mark them right on each recipe\'s ingredients.',
    haveSearch: 'Filter ingredients...',
    learnTitle: 'Recipes I learned',
    learnHint: 'Enter how many Home Cooking Weekly magazines you read (the game shows it in Skills > Food) and mark the recipes learned from books or schematics.',
    magLabel: 'Home Cooking Weekly magazines read',
    markAll: 'Mark all',
    clear: 'Clear',
    search: 'Search food or drink...',
    allStations: 'All stations',
    allEffects: 'All effects',
    nowBtn: 'What can I make now',
    interBtn: 'Count what I can cook first',
    interTip: 'E.g.: with murky water, a cooking pot and a campfire, boiled water counts as an ingredient you have.',
    count: '{n} recipes',
    count1: '1 recipe',
    countNow: '{n} of {total} recipes',
    none: 'No recipe found.',
    noneNow: 'Nothing to make with what is marked. Mark your equipment, ingredients and recipes above.',
    ready: 'Can make',
    missing: 'Missing: {list}',
    locked: 'Recipe not learned',
    noStation: 'Missing: {list}',
    ingredients: 'Ingredients',
    effects: 'When consumed',
    unlock: 'How to unlock',
    always: 'Always available (no need to learn)',
    magN: 'Home Cooking Weekly: {n} magazines',
    learned: 'Learned',
    notLearned: 'Mark as learned',
    byMag: 'Unlocked by the magazines you read',
    time: 'Time',
    timeTip: 'Base game time, without perk or book bonuses.',
    timeAuto: 'Base time: the recipe has no time of its own; the game adds up the time of each ingredient.',
    yields: 'Makes',
    station: 'Where to make',
    backpack: 'Backpack (no station)',
    campfireOnly: 'Campfire (no tool)',
    plus: '{a} + {b}',
    have: 'You have it',
    canCook: 'You can cook this first',
    lack: 'You don\'t have it',
    clickHave: 'Click to mark or unmark that you have it.',
    clickTool: 'Click to mark or unmark that you have this equipment.',
    clickLearn: 'Click to mark or unmark that you learned it.',
    details: 'See details',
    buff: 'Gives a buff',
    cure: 'Cures something',
    descMore: 'Effect descriptions',
    haveCount: '{a} of {b}',
    magReq: 'Needs {n} magazines',
    onHave: 'Marked: you have it',
    offHave: 'Not marked',
    onTool: 'Marked: you have this equipment',
    onLearn: 'Marked: recipe learned',
    offLearn: 'Not learned',
    qty: 'Amount: {n}'
  }
};
const ck = (key, vars) => {
  let s = (TX[getLang()] || TX.pt)[key] ?? TX.pt[key] ?? key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
  return s;
};
const ckCount = (key, n) => (n === 1 ? ck(`${key}1`) : ck(key, { n }));

// ------------------------------------------------------------------ marcações salvas no navegador
const STORE = 'cook_state_v1';
function readState() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE) || '{}');
    return {
      have: new Set(Array.isArray(s.have) ? s.have : []),
      tools: new Set(Array.isArray(s.tools) ? s.tools : []),
      learned: new Set(Array.isArray(s.learned) ? s.learned : []),
      mag: Math.max(0, Math.min(100, Number(s.mag) || 0)),
      now: !!s.now,
      inter: !!s.inter
    };
  } catch (e) {
    return { have: new Set(), tools: new Set(), learned: new Set(), mag: 0, now: false, inter: false };
  }
}
function saveState(s) {
  try {
    localStorage.setItem(STORE, JSON.stringify({ have: [...s.have], tools: [...s.tools], learned: [...s.learned], mag: s.mag, now: s.now, inter: s.inter }));
  } catch (e) { /* navegador sem armazenamento: as marcações valem só nesta visita */ }
}

const EFFECTS = ['food', 'water', 'health', 'stamina', 'buff', 'cure'];
const HAVE_FOLD = 30;   // ingredientes à vista antes do "Mostrar mais"
const LEARN_FOLD = 20;

export async function initCookingPage(root, params) {
  const $ = (s) => root.querySelector(s);
  const grid = $('#ckGrid');
  let data; let itemList; let foodList; let benches; let meta;
  try {
    [data, itemList, foodList, benches, meta] = await Promise.all([
      loadData('cooking'), loadData('items'), loadData('foods'), loadData('benches'), loadData('meta')
    ]);
  } catch (e) {
    grid.innerHTML = `<div class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</div>`;
    $('#ckCount').textContent = '';
    return;
  }
  const items = new Map(itemList.map((x) => [x.id, x]));
  (data.extraItems || []).forEach((x) => { if (!items.has(x.id)) items.set(x.id, x); });
  const foods = new Map(foodList.map((x) => [x.id, x]));
  const recipes = data.recipes || [];
  const name = (id) => pick(items.get(id), 'name') || id;
  const icon = (id) => items.get(id)?.icon || '';
  // ícone do quadradinho (sem nome; o nome aparece na dica)
  const tileImg = (src, label) => (src ? `<img src="${esc(src)}" alt="" loading="lazy" width="40" height="40" />` : `<span class="cook-tile-txt">${esc(String(label).slice(0, 3))}</span>`);
  const state = readState();

  // textos fixos da página
  root.querySelectorAll('[data-ck]').forEach((el) => { el.textContent = ck(el.dataset.ck); });
  // "?" de ajuda ao lado de cada painel (help-tip.js)
  root.querySelectorAll('[data-ck-help]').forEach((el) => { el.dataset.help = ck(el.dataset.ckHelp); el.setAttribute('aria-label', t('site.help')); });
  $('#ckSearch').placeholder = ck('search');
  $('#ckSearch').setAttribute('aria-label', ck('search'));
  $('#ckHaveSearch').placeholder = ck('haveSearch');
  $('#ckHaveSearch').setAttribute('aria-label', ck('haveSearch'));
  $('#ckInter').title = ck('interTip');
  if (params.get('q')) $('#ckSearch').value = params.get('q');

  // ------------------------------------------------------------ estações e ferramentas
  const stationKey = (r) => (r.tool ? `${r.area}|${r.tool}` : r.area);
  const benchName = (k) => pick(benches[k], 'name') || name(k.replace(/^tool:/, ''));
  function stationLabel(key) {
    const [area, tool] = key.split('|');
    if (area === 'backpack') return ck('backpack');
    if (!tool) return area === 'campfire' ? ck('campfireOnly') : benchName(area);
    return ck('plus', { a: benchName(area), b: benchName(`tool:${tool}`) });
  }
  const equipIds = [...new Set(recipes.flatMap((r) => [r.area !== 'backpack' ? r.area : null, r.tool ? `tool:${r.tool}` : null]).filter(Boolean))];
  const equipIcon = (k) => benches[k]?.icon || icon(k.replace(/^tool:/, ''));
  const stationOk = (r) => (r.area === 'backpack' || state.tools.has(r.area)) && (!r.tool || state.tools.has(`tool:${r.tool}`));
  const missingEquip = (r) => [r.area !== 'backpack' && !state.tools.has(r.area) ? r.area : null, r.tool && !state.tools.has(`tool:${r.tool}`) ? `tool:${r.tool}` : null].filter(Boolean);

  const stations = [...new Set(recipes.map(stationKey))].sort((a, b) => stationLabel(a).localeCompare(stationLabel(b)));
  $('#ckStation').innerHTML = `<option value="">${esc(ck('allStations'))}</option>${stations.map((s) => `<option value="${esc(s)}">${esc(stationLabel(s))}</option>`).join('')}`;
  $('#ckStation').setAttribute('aria-label', ck('station'));
  const effectLabel = (k) => (k === 'buff' ? ck('buff') : k === 'cure' ? ck('cure') : t(`foods.${k}`));
  $('#ckEffect').innerHTML = `<option value="">${esc(ck('allEffects'))}</option>${EFFECTS.map((k) => `<option value="${k}">${esc(effectLabel(k))}</option>`).join('')}`;
  $('#ckEffect').setAttribute('aria-label', ck('effects'));

  // ------------------------------------------------------------ receitas aprendidas
  const isUnlocked = (r) => !r.learnable || state.learned.has(r.item) || (r.mag != null && state.mag >= r.mag);
  const learnable = recipes.filter((r) => r.learnable).sort((a, b) => (a.mag ?? 999) - (b.mag ?? 999) || name(a.item).localeCompare(name(b.item)));

  // ------------------------------------------------------------ o que dá para fazer
  function available() {
    const avail = new Set(state.have);
    if (!state.inter) return avail;
    let grew = true;
    while (grew) {   // cozinha em cadeia: o que sai de uma receita possível vira ingrediente
      grew = false;
      for (const r of recipes) {
        if (!avail.has(r.item) && isUnlocked(r) && stationOk(r) && r.ing.every((i) => avail.has(i.id))) {
          avail.add(r.item);
          grew = true;
        }
      }
    }
    return avail;
  }
  let avail = available();
  const canMake = (r) => isUnlocked(r) && stationOk(r) && r.ing.every((i) => avail.has(i.id));

  // ------------------------------------------------------------ painel: equipamentos
  function renderTools() {
    $('#ckTools').innerHTML = equipIds.map((k) => `<button type="button" class="cook-tile" data-tool="${esc(k)}" aria-pressed="${state.tools.has(k)}" data-tip="equip:${esc(k)}" aria-label="${esc(benchName(k))}">
      ${tileImg(equipIcon(k), benchName(k))}</button>`).join('');
  }

  // ------------------------------------------------------------ painel: ingredientes
  const useCount = new Map();
  recipes.forEach((r) => r.ing.forEach((i) => useCount.set(i.id, (useCount.get(i.id) || 0) + 1)));
  const ingIds = [...useCount.keys()].sort((a, b) => useCount.get(b) - useCount.get(a) || name(a).localeCompare(name(b)));
  const ingToggle = (id) => `<button type="button" class="cook-tile" data-have="${esc(id)}" aria-pressed="${state.have.has(id)}" data-tip="item:${esc(id)}" aria-label="${esc(name(id))}">
    ${tileImg(icon(id), name(id))}</button>`;
  function renderHave() {
    const q = normalize($('#ckHaveSearch').value.trim());
    const list = q ? ingIds.filter((id) => normalize(`${items.get(id)?.name_pt || ''} ${items.get(id)?.name_en || ''}`).includes(q)) : ingIds;
    const wasOpen = !!root.querySelector('#ckHave details[open]');
    const shown = q || list.length <= HAVE_FOLD + 4 ? list : list.slice(0, HAVE_FOLD);
    const rest = list.slice(shown.length);
    $('#ckHave').innerHTML = `<div class="cook-toggle-list">${shown.map(ingToggle).join('')}</div>
      ${rest.length ? moreBlock(`<div class="cook-toggle-list">${rest.map(ingToggle).join('')}</div>`, { open: wasOpen }) : ''}`;
    $('#ckHaveCount').textContent = ck('haveCount', { a: ingIds.filter((id) => state.have.has(id)).length, b: ingIds.length });
  }

  // ------------------------------------------------------------ painel: receitas aprendidas
  const learnToggle = (r) => {
    const byMag = r.mag != null && state.mag >= r.mag;
    const on = byMag || state.learned.has(r.item);
    return `<button type="button" class="cook-tile${byMag ? ' is-by-mag' : ''}" data-learn="${esc(r.item)}" aria-pressed="${on}" data-tip="learn:${esc(r.item)}" aria-label="${esc(name(r.item))}">
      ${tileImg(icon(r.item), name(r.item))}${r.mag != null ? `<small class="cook-tile-badge">${esc(r.mag)}</small>` : ''}</button>`;
  };
  function renderLearn() {
    const wasOpen = !!root.querySelector('#ckLearn details[open]');
    const shown = learnable.slice(0, LEARN_FOLD);
    const rest = learnable.slice(LEARN_FOLD);
    $('#ckLearn').innerHTML = `<div class="cook-toggle-list">${shown.map(learnToggle).join('')}</div>
      ${rest.length ? moreBlock(`<div class="cook-toggle-list">${rest.map(learnToggle).join('')}</div>`, { open: wasOpen }) : ''}`;
    $('#ckLearnCount').textContent = ck('haveCount', { a: learnable.filter(isUnlocked).length, b: learnable.length });
  }

  // ------------------------------------------------------------ cards das receitas
  const sign = (v) => (v > 0 ? `+${fmtNum(v, 1)}` : fmtNum(v, 1));
  function ingChip(i) {
    const st = state.have.has(i.id) ? 'have' : avail.has(i.id) ? 'cook' : 'lack';
    return `<button type="button" class="cook-tile cook-ing is-${st}" data-have="${esc(i.id)}" aria-pressed="${state.have.has(i.id)}" data-tip="item:${esc(i.id)}" data-tip-state="${st}" data-tip-n="${esc(i.n)}" aria-label="${esc(`${name(i.id)} ×${i.n}`)}">
      ${tileImg(icon(i.id), name(i.id))}<small class="cook-tile-n">×${esc(i.n)}</small></button>`;
  }
  function stationChips(r) {
    const chip = (k) => `<span class="bench-chip${state.tools.has(k) ? ' is-have' : ''}" data-tip="equip:${esc(k)}">${equipIcon(k) ? `<img src="${esc(equipIcon(k))}" alt="" loading="lazy" />` : ''}${esc(benchName(k))}</span>`;
    if (r.area === 'backpack') return `<span class="bench-chip is-have">${benches.backpack?.icon ? `<img src="${esc(benches.backpack.icon)}" alt="" loading="lazy" />` : ''}${esc(ck('backpack'))}</span>`;
    return chip(r.area) + (r.tool ? `<span class="recipe-tool">+</span>${chip(`tool:${r.tool}`)}` : '');
  }
  function unlockHtml(r) {
    if (!r.learnable) return `<p class="cook-unlock-line">${esc(ck('always'))}</p>`;
    const byMag = r.mag != null && state.mag >= r.mag;
    const parts = [];
    if (r.mag != null) {
      const mg = meta?.unlocks?.craftingFood;
      parts.push(`<a class="bench-chip unlock-chip" href="#revistas?q=${encodeURIComponent(pick(mg, 'name') || '')}"><img src="assets/img/ui/fork.webp" alt="" loading="lazy" />${esc(ck('magN', { n: r.mag }))}</a>`);
    }
    (r.unlockedBy || []).forEach((u) => {
      parts.push(`<button type="button" class="bench-chip unlock-chip" data-item-id="${esc(u)}" data-tip="item:${esc(u)}">${icon(u) ? `<img src="${esc(icon(u))}" alt="" loading="lazy" />` : ''}${esc(name(u))}</button>`);
    });
    return `<div class="used-in cook-unlock-row">${parts.join('')}</div>
      <button type="button" class="guide-chip cook-learn-btn" data-learn="${esc(r.item)}" aria-pressed="${byMag || state.learned.has(r.item)}"${byMag ? ` disabled title="${esc(ck('byMag'))}"` : ''}>${esc(byMag || state.learned.has(r.item) ? ck('learned') : ck('notLearned'))}</button>`;
  }
  function statusHtml(r) {
    if (canMake(r)) return `<span class="cook-status is-ready">${esc(ck('ready'))}</span>`;
    if (!isUnlocked(r)) return `<span class="cook-status is-locked">${esc(ck('locked'))}</span>`;
    const miss = [...missingEquip(r).map(benchName), ...r.ing.filter((i) => !avail.has(i.id)).map((i) => name(i.id))];
    return `<span class="cook-status is-missing">${esc(ck('missing', { list: miss.join(', ') }))}</span>`;
  }
  function card(r) {
    const it = items.get(r.item) || {};
    const f = foods.get(r.item) || {};
    const vals = ['food', 'water', 'health', 'stamina'].filter((k) => f[k]);
    const descs = (f.buffs || []).filter((b) => pick(b, 'desc'));
    const ready = canMake(r);
    return `
      <article class="item-card db-card cook-card${ready ? ' is-ready' : ''}">
        <button type="button" class="item-card-header" data-item-id="${esc(r.item)}" title="${esc(ck('details'))}">
          ${it.icon ? `<img class="item-card-icon" src="${esc(it.icon)}" alt="" loading="lazy" width="64" height="64" data-tip="item:${esc(r.item)}" />` : '<span class="item-card-icon game-icon-empty" aria-hidden="true"></span>'}
          <div class="item-card-title-section">
            <h3 class="item-card-title">${esc(name(r.item))}</h3>
            <span class="item-card-category">${esc(categoryLabel(meta, it.cat))}</span>
          </div>
        </button>
        <div class="item-card-body">
          ${statusHtml(r)}
          <div class="cook-row">
            <div class="recipe-benches">${stationChips(r)}</div>
            <div class="recipe-meta">
              <span title="${esc(r.timeAuto ? ck('timeAuto') : ck('timeTip'))}">${esc(ck('time'))}: ${esc(fmtTime(r.time))}</span>
              ${r.count > 1 ? `<span>${esc(ck('yields'))} ×${esc(r.count)}</span>` : ''}
            </div>
          </div>
          <h4 class="cook-sub">${esc(ck('ingredients'))}</h4>
          <div class="cook-ings">${r.ing.map(ingChip).join('')}</div>
          ${vals.length || f.buffs?.length || f.cures?.length ? `<h4 class="cook-sub">${esc(ck('effects'))}</h4>` : ''}
          ${vals.length ? `<div class="food-values">${vals.map((k) => `<span class="food-val food-${k}"><small>${esc(t(`foods.${k}`))}</small><strong>${esc(sign(f[k]))}</strong></span>`).join('')}</div>` : ''}
          ${buffBlock(f.buffs, { compact: true })}
          ${f.cures?.length ? `<p class="buff-cures"><strong>${esc(t('foods.cures'))}:</strong> ${f.cures.map((c) => esc(pick(c, 'name'))).join(', ')}</p>` : ''}
          ${descs.length ? moreBlock(descs.map((b) => `<p class="buff-desc"><strong>${esc(pick(b, 'name'))}:</strong> ${escLines(pick(b, 'desc'))}</p>`).join('')) : ''}
          <h4 class="cook-sub">${esc(ck('unlock'))}</h4>
          ${unlockHtml(r)}
        </div>
      </article>`;
  }
  function fmtTime(s) {
    if (s >= 60) {
      const m = Math.floor(s / 60);
      const r = Math.round(s - m * 60);
      return r ? `${m} min ${r} s` : `${m} min`;
    }
    return `${fmtNum(s, 1)} s`;
  }

  function matches(r) {
    const q = normalize($('#ckSearch').value.trim());
    const st = $('#ckStation').value;
    const ef = $('#ckEffect').value;
    const f = foods.get(r.item) || {};
    if (st && stationKey(r) !== st) return false;
    if (ef === 'buff' && !f.buffs?.length) return false;
    if (ef === 'cure' && !f.cures?.length) return false;
    if (ef && !['buff', 'cure'].includes(ef) && !(f[ef] > 0)) return false;
    if (q) {
      const it = items.get(r.item) || {};
      const hay = normalize(`${it.name_pt || ''} ${it.name_en || ''} ${r.ing.map((i) => `${items.get(i.id)?.name_pt || ''} ${items.get(i.id)?.name_en || ''}`).join(' ')} ${(f.buffs || []).map((b) => `${b.name_pt} ${b.name_en}`).join(' ')}`);
      if (!hay.includes(q)) return false;
    }
    return true;
  }
  function renderGrid() {
    avail = available();
    $('#ckNow').setAttribute('aria-pressed', String(state.now));
    $('#ckInter').setAttribute('aria-pressed', String(state.inter));
    const base = recipes.filter(matches);
    const list = (state.now ? base.filter(canMake) : base)
      .sort((a, b) => Number(canMake(b)) - Number(canMake(a)) || name(a.item).localeCompare(name(b.item)));
    $('#ckCount').textContent = state.now ? ck('countNow', { n: list.length, total: recipes.length }) : ckCount('count', list.length);
    grid.innerHTML = list.length ? list.map(card).join('') : `<div class="items-no-results">${esc(state.now ? ck('noneNow') : ck('none'))}</div>`;
  }
  function renderAll() {
    renderTools();
    renderHave();
    renderLearn();
    renderGrid();
  }

  // ------------------------------------------------------------ interações
  $('#ckMag').value = state.mag || '';
  $('#ckMag').setAttribute('aria-label', ck('magLabel'));
  $('#ckMag').addEventListener('input', () => {
    const v = Math.round(Number($('#ckMag').value));
    state.mag = Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : 0;
    saveState(state);
    renderLearn();
    renderGrid();
  });
  $('#ckMag').addEventListener('change', () => { $('#ckMag').value = state.mag || ''; });
  $('#ckSearch').addEventListener('input', renderGrid);
  $('#ckStation').addEventListener('change', renderGrid);
  $('#ckEffect').addEventListener('change', renderGrid);
  $('#ckHaveSearch').addEventListener('input', renderHave);
  $('#ckNow').addEventListener('click', () => { state.now = !state.now; saveState(state); renderGrid(); });
  $('#ckInter').addEventListener('click', () => { state.inter = !state.inter; saveState(state); renderGrid(); });
  $('#ckHaveAll').addEventListener('click', () => { ingIds.forEach((id) => state.have.add(id)); saveState(state); renderHave(); renderGrid(); });
  $('#ckHaveNone').addEventListener('click', () => { state.have.clear(); saveState(state); renderHave(); renderGrid(); });
  $('#ckLearnNone').addEventListener('click', () => { state.learned.clear(); state.mag = 0; $('#ckMag').value = ''; saveState(state); renderLearn(); renderGrid(); });

  const toggle = (set, id) => { if (set.has(id)) set.delete(id); else set.add(id); saveState(state); };
  let lastPointer = 'mouse';
  // depois de marcar, a lista é redesenhada: a dica volta no mesmo quadradinho (mesma lista, mesma posição)
  function afterToggle(el, attr, redraw) {
    const box = el.closest('#ckTools, #ckHave, #ckLearn, .cook-card');
    const sel = `[${attr}="${CSS.escape(el.getAttribute(attr))}"]`;
    const card = box?.classList.contains('cook-card') ? [...grid.children].indexOf(box) : -1;
    const idx = box ? [...box.querySelectorAll(sel)].indexOf(el) : 0;
    redraw();
    const nbox = card >= 0 ? grid.children[card] : box?.id ? root.querySelector(`#${box.id}`) : null;
    const next = nbox?.querySelectorAll(sel)[Math.max(0, idx)];
    if (next && next.matches(sel)) showTip(next); else hideTip();
  }
  root.addEventListener('click', (e) => {
    const tool = e.target.closest('[data-tool]');
    const have = e.target.closest('[data-have]');
    const learn = e.target.closest('[data-learn]');
    const open = e.target.closest('[data-item-id]');
    if (tool) { toggle(state.tools, tool.dataset.tool); afterToggle(tool, 'data-tool', () => { renderTools(); renderGrid(); }); return; }
    if (have) { toggle(state.have, have.dataset.have); afterToggle(have, 'data-have', () => { renderHave(); renderGrid(); }); return; }
    if (learn) {
      const r = recipes.find((x) => x.item === learn.dataset.learn);
      if (r && r.mag != null && state.mag >= r.mag) { showTip(learn); return; }   // já liberada pelas revistas
      toggle(state.learned, learn.dataset.learn);
      afterToggle(learn, 'data-learn', () => { renderLearn(); renderGrid(); });
      return;
    }
    if (open) { hideTip(); openItemModal(open.dataset.itemId); return; }
    const tipEl = e.target.closest('[data-tip]');
    if (tipEl && lastPointer === 'touch') showTip(tipEl);   // no celular, tocar num ícone mostra a dica
  });

  // ------------------------------------------------------------ dica decorada (a mesma caixa do Builder Maker, .talent-tip)
  const short = (s, n = 320) => (s.length > n ? `${s.slice(0, n).replace(/\s+\S*$/, '')}…` : s);
  function tipHtml(target) {
    const [kind, id] = (target.dataset.tip || '').split(/:(.*)/s);
    let head = null; let sub = ''; let desc = ''; let extra = '';
    if (kind === 'item' || kind === 'learn') {
      const it = items.get(id);
      if (!it) return '';
      head = it;
      sub = it.cat ? categoryLabel(meta, it.cat) : '';
      desc = pick(it, 'desc') || '';
      const st = target.dataset.tipState;
      if (target.dataset.tipN) sub = ck('qty', { n: target.dataset.tipN });
      if (st) extra += `<p class="talent-tip-excl">${esc(st === 'have' ? ck('have') : st === 'cook' ? ck('canCook') : ck('lack'))}</p>`;
      else if (target.dataset.have) extra += `<p class="talent-tip-excl">${esc(state.have.has(id) ? ck('onHave') : ck('offHave'))}</p>`;
      if (target.dataset.have) extra += `<p class="talent-tip-excl">${esc(ck('clickHave'))}</p>`;
      if (kind === 'learn') {
        const r = recipes.find((x) => x.item === id);
        if (r?.mag != null) extra += `<p class="talent-tip-excl">${esc(ck('magReq', { n: r.mag }))}</p>`;
        if (r?.unlockedBy?.length) extra += `<p class="talent-tip-excl">${esc(r.unlockedBy.map(name).join(', '))}</p>`;
        extra += `<p class="talent-tip-excl">${esc(r && isUnlocked(r) ? ck('onLearn') : ck('offLearn'))}</p>`;
        extra += `<p class="talent-tip-excl">${esc(r && r.mag != null && state.mag >= r.mag ? ck('byMag') : ck('clickLearn'))}</p>`;
      }
    } else if (kind === 'equip') {
      head = { icon: equipIcon(id), name_pt: benchName(id), name_en: benchName(id) };
      const it = items.get(id.replace(/^tool:/, ''));
      desc = pick(it, 'desc') || '';
      if (target.dataset.tool) extra += `<p class="talent-tip-excl">${esc(state.tools.has(id) ? ck('onTool') : ck('offHave'))}</p><p class="talent-tip-excl">${esc(ck('clickTool'))}</p>`;
    }
    if (!head) return '';
    return `<div class="talent-tip-head">${head.icon ? `<img src="${esc(head.icon)}" alt="" />` : ''}<div><strong>${esc(pick(head, 'name'))}</strong>${sub ? `<span>${esc(sub)}</span>` : ''}</div></div>
      ${desc ? `<p>${escLines(short(desc))}</p>` : ''}${extra}`;
  }
  document.querySelectorAll('.talent-tip').forEach((n) => n.remove());   // de uma visita anterior
  const tip = document.createElement('div');
  tip.className = 'talent-tip';
  tip.setAttribute('role', 'tooltip');
  tip.hidden = true;
  document.body.appendChild(tip);
  let tipTimer = null;
  let tipFor = null;
  function hideTip() {
    clearTimeout(tipTimer);
    tipFor = null;
    tip.hidden = true;
  }
  function placeTip(target) {
    const r = target.getBoundingClientRect();
    const pad = 8;
    tip.style.left = '0px';
    tip.style.top = '0px';
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    let top = r.bottom + pad;
    if (top + h > window.innerHeight - pad) top = r.top - h - pad;
    top = Math.max(pad, Math.min(top, window.innerHeight - h - pad));
    let left = r.left + r.width / 2 - w / 2;
    left = Math.max(pad, Math.min(left, window.innerWidth - w - pad));
    tip.style.left = `${Math.round(left)}px`;
    tip.style.top = `${Math.round(top)}px`;
  }
  function showTip(target) {
    if (!target.isConnected || !root.isConnected) return;
    const html = tipHtml(target);
    if (!html) { hideTip(); return; }
    tip.innerHTML = html;
    tip.hidden = false;
    tipFor = target;
    placeTip(target);
  }
  root.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'touch') return;
    const target = e.target.closest('[data-tip]');
    if (!target || target === tipFor) return;
    clearTimeout(tipTimer);
    tipTimer = setTimeout(() => showTip(target), 60);
  });
  root.addEventListener('pointerout', (e) => {
    const target = e.target.closest('[data-tip]');
    if (target && !target.contains(e.relatedTarget)) hideTip();
  });
  // toque: o toque marca/desmarca e mostra a dica (com o nome e se está marcado); tocar fora fecha
  root.addEventListener('pointerdown', (e) => {
    lastPointer = e.pointerType;
    if (e.pointerType === 'touch' && !e.target.closest('[data-tip]')) hideTip();
  });
  window.addEventListener('scroll', () => { if (!tip.hidden) hideTip(); }, { capture: true, passive: true });
  window.addEventListener('hashchange', hideTip);

  renderAll();
}
