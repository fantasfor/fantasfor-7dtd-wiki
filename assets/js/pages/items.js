// Itens e Receitas: todos os itens, com a receita de cada um (materiais e estação) no próprio cartão.
// A página Mods (#mods) usa esta mesma lista, presa na categoria "mod".
import { t, tCount, pick, getLang } from '../i18n.js';
import { loadData, esc, normalize, fmtNum, fmtDuration, categoryLabel, iconImg, openItemModal, recipeBlock, tierBadge, ingredientChip } from '../data.js';
import { setupCompare } from '../compare.js';

// comparação de mods: atributos em que "menor é melhor" (dispersão, coice, desgaste, gasto de vigor, barulho, recarga do drone)
const MOD_LOW = /^(Spread|IncrementalSpread|Kick|DegradationPerUse|StaminaLoss|NoiseMultiplier|JunkDroneModCooldown)/;
// atributos sem nome no i18n.js
const MOD_LABELS = {
  SpreadMultiplierCrouching: { pt: 'Dispersão agachado', en: 'Spread when crouching' },
  SpreadMultiplierWalking: { pt: 'Dispersão andando', en: 'Spread when walking' },
};

export async function initItemsPage(root, params, { fixedCat = '' } = {}) {
  const search = root.querySelector('#items-search');
  const catSel = root.querySelector('#items-category-filter');
  const benchSel = root.querySelector('#items-bench-filter');
  const craftEl = root.querySelector('#items-craftable');
  const reqSel = root.querySelector('#items-req-filter');   // precisa de revista/livro/habilidade x sem requisito
  const count = root.querySelector('#items-count');
  const container = root.querySelector('#items-container');

  let items = [];
  let meta = {};
  let recipes = [];
  let benches = {};
  try {
    [items, meta, recipes, benches] = await Promise.all([loadData('items'), loadData('meta'), loadData('recipes'), loadData('benches')]);
  } catch (e) {
    container.innerHTML = `<div class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</div>`;
    return;
  }
  if (fixedCat) items = items.filter((i) => i.cat === fixedCat);
  const byId = new Map((await loadData('items')).map((i) => [i.id, i]));
  // o que cada item dá ao reciclar no inventário (tools/build_salvage.py)
  const scrap = await loadData('scrap').catch(() => ({}));
  const recipesOf = new Map();
  recipes.forEach((r) => { if (!recipesOf.has(r.item)) recipesOf.set(r.item, []); recipesOf.get(r.item).push(r); });

  if (catSel) {
    const cats = [...new Set(items.map((i) => i.cat))]
      .sort((a, b) => categoryLabel(meta, a).localeCompare(categoryLabel(meta, b)));
    cats.forEach((c) => catSel.insertAdjacentHTML('beforeend', `<option value="${esc(c)}">${esc(categoryLabel(meta, c))}</option>`));
  }
  const used = new Set(recipes.flatMap((r) => r.benches || []));
  Object.entries(benches).filter(([k]) => used.has(k))
    .sort((a, b) => pick(a[1], 'name').localeCompare(pick(b[1], 'name')))
    .forEach(([k, b]) => benchSel.insertAdjacentHTML('beforeend', `<option value="${esc(k)}">${esc(pick(b, 'name'))}</option>`));

  if (params.get('q')) search.value = params.get('q');
  if (catSel && params.get('cat')) catSel.value = params.get('cat');
  if (params.get('bench')) { benchSel.value = params.get('bench'); craftEl.checked = true; }
  if (params.get('craft') === '1') craftEl.checked = true;
  if (reqSel && ['need', 'none'].includes(params.get('req'))) reqSel.value = params.get('req');

  // texto de busca: nome, descrição e os materiais da receita (para achar "o que usa couro")
  const hay = new Map(items.map((it) => {
    const parts = [it.name_pt, it.name_en, it.desc_pt || '', it.desc_en || ''];
    (recipesOf.get(it.id) || []).forEach((r) => r.ing.forEach((g) => g.ids.forEach((id) => {
      const x = byId.get(id);
      if (x) parts.push(x.name_pt, x.name_en);
    })));
    return [it.id, normalize(parts.join(' '))];
  }));

  // Mods: modo comparar (efeitos de cada mod por qualidade, de assets/data/mods.json)
  let cmp = null;
  if (fixedCat === 'mod') {
    const modData = new Map((await loadData('mods').catch(() => [])).map((m) => [m.id, m]));
    const effs = (m) => (m?.eff || []).filter((e) => !e.need);
    const fmtEff = (op) => (v) => (op === 'perc' ? `${v > 0 ? '+' : ''}${fmtNum(v * 100, 0)}%` : `${op === 'set' ? '= ' : v > 0 ? '+' : ''}${fmtNum(v, 2)}`);
    cmp = setupCompare({
      root,
      container,
      quality: true,
      info: (id) => ({ name: pick(byId.get(id), 'name'), icon: byId.get(id)?.icon }),
      rows: (ids, q) => {
        const keys = [];
        ids.forEach((id) => effs(modData.get(id)).forEach((e) => { const k = `${e.s}|${e.op}`; if (!keys.includes(k)) keys.push(k); }));
        return keys.map((k) => {
          const [s, op] = k.split('|');
          const label = t(`stat.${s}`);
          return {
            label: label !== `stat.${s}` ? label : (MOD_LABELS[s]?.[getLang()] || MOD_LABELS[s]?.pt || s),
            vals: ids.map((id) => {
              const list = effs(modData.get(id)).filter((e) => e.s === s && e.op === op);
              return list.length ? list.reduce((a, e) => a + (e.v[q - 1] ?? e.v[e.v.length - 1]), 0) : null;
            }),
            dir: op === 'set' && s === 'BurstRoundCount' ? 0 : MOD_LOW.test(s) ? -1 : 1,
            fmt: fmtEff(op),
          };
        });
      },
    });
  }

  // rodapé do cartão: uma linha de dados (Tempo · Pilha · Valor), o que dá ao reciclar e o botão da bancada
  // (a bancada é a calculadora com a árvore de fabricação, os materiais brutos e o tempo)
  function foot(it, r, rs) {
    const stats = [
      r?.time ? [t('common.craftTime'), fmtDuration(r.time)] : null,
      it.stack ? [t('common.stack'), it.stack] : null,
      it.value ? [t('common.value'), fmtNum(it.value, 0)] : null,
    ].filter(Boolean);
    const sc = scrap[it.id];
    // reserva enquanto o navegador ainda guarda um i18n.js antigo, sem a chave nova
    const benchLabel = t('items.openBench') === 'items.openBench' ? (getLang() === 'en' ? 'Open in the workbench' : 'Abrir na bancada') : t('items.openBench');
    if (!stats.length && !sc && !rs.length) return '';
    return `
        <div class="item-card-foot">
          ${stats.length ? `<dl class="item-card-stats">${stats.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : ''}
          ${sc ? `<div class="item-card-scrap"><span class="item-card-scrap-label">${esc(t('scrap.short'))}</span>${ingredientChip(byId, sc[0], sc[1])}</div>` : ''}
          ${rs.length ? `<div class="item-card-actions"><a class="item-card-bench" href="#bancada?item=${encodeURIComponent(it.id)}" title="${esc(t('items.seeTree'))}">${esc(benchLabel)}</a></div>` : ''}
        </div>`;
  }

  function card(it) {
    const desc = pick(it, 'desc');
    const rs = recipesOf.get(it.id) || [];
    const r = benchSel.value ? rs.find((x) => (x.benches || []).includes(benchSel.value)) || rs[0] : rs[0];
    return `
      <article class="item-card${rs.length ? ' recipe-card' : ''}">
        <button type="button" class="item-card-header recipe-card-head" data-item-id="${esc(it.id)}">
          ${iconImg(it, 'item-card-icon')}
          <div class="item-card-title-section">
            <h3 class="item-card-title">${tierBadge(it)}${esc(pick(it, 'name'))}${r?.count > 1 ? ` ×${esc(r.count)}` : ''}</h3>
            <span class="item-card-category">${esc(categoryLabel(meta, it.cat))}</span>
          </div>
        </button>
        ${r ? recipeBlock(r, byId, benches) : `<div class="item-card-body">${desc ? `<p class="item-card-description">${esc(desc)}</p>` : ''}</div>`}
        ${it.compat?.length ? `<div class="mod-compat"><span class="creature-drops-title">${esc(t('items.installs'))} (${it.compat.length})</span>
          <div class="mod-compat-list">${it.compat.slice(0, 14).map((id) => `<a href="#" class="mod-compat-chip" data-item-link="${esc(id)}" title="${esc(pick(byId.get(id), 'name'))}">${iconImg(byId.get(id), 'ing-icon')}</a>`).join('')}${it.compat.length > 14 ? `<button type="button" class="mod-compat-more" data-item-id="${esc(it.id)}">+${it.compat.length - 14}</button>` : ''}</div></div>` : ''}
        ${foot(it, r, rs)}
        ${cmp ? cmp.button(it.id) : ''}
      </article>`;
  }

  // "Mostrar mais": carrega os itens em blocos, só quando a pessoa pede
  const PAGE = 48;
  let current = [];
  let shown = 0;
  const moreWrap = document.createElement('div');
  moreWrap.className = 'items-more';
  moreWrap.hidden = true;
  moreWrap.innerHTML = '<button type="button" class="map-btn items-more-btn"></button><small class="items-more-info"></small>';
  container.after(moreWrap);
  const moreBtn = moreWrap.querySelector('button');
  const moreInfo = moreWrap.querySelector('small');
  function showMore() {
    const slice = current.slice(shown, shown + PAGE);
    if (slice.length) container.insertAdjacentHTML('beforeend', slice.map(card).join(''));
    shown += slice.length;
    const left = current.length - shown;
    moreWrap.hidden = left <= 0;
    moreBtn.textContent = t('items.showMore', { n: Math.min(PAGE, left) });
    moreInfo.textContent = t('items.shownOf', { a: shown, b: current.length });
  }
  moreBtn.addEventListener('click', () => {
    const first = shown;
    showMore();
    container.children[first]?.querySelector('button, a')?.focus({ preventScroll: true });
  });

  function render() {
    const q = normalize(search.value);
    const cat = catSel ? catSel.value : '';
    const bench = benchSel.value;
    const req = reqSel ? reqSel.value : '';
    const onlyCraft = craftEl.checked || Boolean(bench) || Boolean(req);
    const list = items.filter((it) => {
      if (cat && it.cat !== cat) return false;
      const rs = recipesOf.get(it.id);
      if (onlyCraft && !rs) return false;
      if (bench && !rs.some((r) => (r.benches || []).includes(bench))) return false;
      // receita que precisa ser aprendida (revista, livro, esquema ou perk) = item com "unlockedBy"
      if (req && (req === 'need') !== Boolean(it.unlockedBy?.length)) return false;
      return !q || hay.get(it.id).includes(q);
    });
    count.textContent = tCount('items.count', list.length);
    current = list;
    shown = 0;
    container.innerHTML = list.length ? '' : `<div class="items-no-results">${esc(t('items.none'))}</div>`;
    moreWrap.hidden = true;
    showMore();
  }

  search.addEventListener('input', render);
  catSel?.addEventListener('change', render);
  benchSel.addEventListener('change', render);
  craftEl.addEventListener('change', render);
  reqSel?.addEventListener('change', render);
  container.addEventListener('click', (e) => {
    const c = e.target.closest('[data-item-link], [data-item-id]');
    if (c) {
      e.preventDefault();
      openItemModal(c.dataset.itemLink || c.dataset.itemId);
    }
  });
  render();
  if (params.get('item')) openItemModal(params.get('item'));
}
