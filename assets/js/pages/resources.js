// Recursos: minérios e materiais básicos (ferro, chumbo, carvão, nitrato, xisto, pedra, argila, areia, madeira...).
// Para cada um: onde nasce (bloco, bioma e quantidade por bloco), objetos do mapa que dão, forja e receitas.
// Dados: assets/data/resources.json (tools/build_salvage.py) + items.json/recipes.json.
import { t, tCount, pick, getLang } from '../i18n.js';
import { loadData, loadIndex, esc, escLines, normalize, fmtNum, ingredientChip, recipeBlock, moreBlock, openItemModal } from '../data.js';
import { bindInfoTip, itemTip } from '../info-tip.js';
import { howLabel, amount } from '../salvage-shared.js';

const SHOW_SRC = 4;
const SHOW_USED = 10;

export async function initResourcesPage(root, params) {
  const search = root.querySelector('#res-search');
  const filter = root.querySelector('#res-filter');
  const count = root.querySelector('#res-count');
  const container = root.querySelector('#res-container');
  let data; let items; let recipes; let benches;
  try {
    [data, items, recipes, benches] = await Promise.all([loadData('resources'), loadIndex('items'), loadData('recipes'), loadData('benches')]);
  } catch (e) {
    container.innerHTML = `<div class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</div>`;
    return;
  }
  const { meta } = data;
  const list = data.list.filter((r) => items.has(r.id))
    .sort((a, b) => pick(items.get(a.id), 'name').localeCompare(pick(items.get(b.id), 'name')));
  const bName = (b) => { const x = meta.biomes[b]; return x ? x[getLang()] || x.pt : b; };
  const usedIn = (id) => [...new Set(recipes.filter((r) => r.ing.some((g) => g.ids.includes(id))).map((r) => r.item))];
  const madeBy = (id) => recipes.filter((r) => r.item === id);
  const srcIndex = [];   // fontes (blocos) para a dica decorada

  function srcLine(r, s) {
    srcIndex.push({ s, r });
    const i = srcIndex.length - 1;
    return `<li class="res-src">
      <span class="res-src-ico" data-tip="src:${i}">${s.icon ? `<img src="${esc(s.icon)}" alt="" loading="lazy" />` : ''}</span>
      <span class="res-src-body"><strong>${esc(pick(s, 'name'))}</strong>
        <small>${esc(howLabel(s.how, meta))}</small>
        <span class="res-biomes">${s.biomes.map((b) => `<span class="res-biome res-biome-${esc(b)}">${esc(bName(b))}</span>`).join('')}</span></span>
      <span class="res-src-n">×${esc(amount(s.n))}${s.p ? `<small>${esc(fmtNum(s.p * 100, s.p < 0.01 ? 1 : 0))}%</small>` : ''}</span></li>`;
  }

  function forgeBlock(r) {
    if (!r.forge) return '';
    const f = meta.forge[r.forge];
    const unit = t(`res.forge.${r.forge}`);
    const empty = f?.empty && items.get(f.empty[0]);
    return `<h4 class="res-h">${esc(t('res.forgeTitle'))}</h4>
      <p class="res-p">${esc(t('res.smelt', { n: r.w, unit }))}${empty ? ` ${esc(t('res.empty', { n: f.empty[1], unit, item: pick(empty, 'name') }))}` : ''}</p>`;
  }

  function card(r) {
    const it = items.get(r.id);
    const srcs = r.src;
    const used = usedIn(r.id);
    const made = madeBy(r.id);
    const desc = pick(it, 'desc');
    return `
      <article class="item-card res-card" id="res-${esc(r.id)}">
        <button type="button" class="item-card-header recipe-card-head" data-item-id="${esc(r.id)}" data-tip="item:${esc(r.id)}">
          ${it.icon ? `<img class="item-card-icon" src="${esc(it.icon)}" alt="" loading="lazy" />` : ''}
          <div class="item-card-title-section">
            <h3 class="item-card-title">${esc(pick(it, 'name'))}</h3>
            <span class="item-card-category">${esc(r.forge ? t('res.forgeCat', { unit: t(`res.forge.${r.forge}`) }) : t('res.notSmeltable'))}</span>
          </div>
        </button>
        ${desc ? `<p class="item-card-description res-desc">${escLines(desc.split('\n')[0])}</p>` : ''}
        ${srcs.length ? `<h4 class="res-h">${esc(t('res.where'))}</h4>
          <ul class="res-src-list">${srcs.slice(0, SHOW_SRC).map((s) => srcLine(r, s)).join('')}</ul>
          ${srcs.length > SHOW_SRC ? moreBlock(`<ul class="res-src-list">${srcs.slice(SHOW_SRC).map((s) => srcLine(r, s)).join('')}</ul>`) : ''}` : ''}
        ${r.salvage ? `<p class="res-p"><a class="item-modal-link" href="#sucatear?r=${encodeURIComponent(r.id)}">${esc(tCount('res.fromObjects', r.salvage))}</a></p>` : ''}
        ${forgeBlock(r)}
        ${made.length ? `<h4 class="res-h">${esc(t('items.howToCraft'))}</h4>${made.slice(0, 1).map((x) => recipeBlock(x, items, benches)).join('')}
          ${made.length > 1 ? moreBlock(made.slice(1).map((x) => recipeBlock(x, items, benches)).join('')) : ''}` : ''}
        ${used.length ? `<h4 class="res-h">${esc(t('items.usedIn'))} (${used.length})</h4>
          <div class="used-in">${used.slice(0, SHOW_USED).map((id) => ingredientChip(items, id, 0)).join('')}</div>
          ${used.length > SHOW_USED ? moreBlock(`<div class="used-in">${used.slice(SHOW_USED).map((id) => ingredientChip(items, id, 0)).join('')}</div>`) : ''}` : ''}
      </article>`;
  }

  const hay = new Map(list.map((r) => {
    const it = items.get(r.id);
    return [r.id, normalize(`${it.name_pt} ${it.name_en} ${r.src.map((s) => `${s.name_pt} ${s.name_en}`).join(' ')}`)];
  }));

  function render() {
    const q = normalize(search.value);
    const f = filter.value;
    const shown = list.filter((r) => (!q || hay.get(r.id).includes(q))
      && (!f || (f === 'nature' && r.src.length) || (f === 'objects' && r.salvage) || (f === 'forge' && r.forge)));
    srcIndex.length = 0;
    count.textContent = tCount('res.count', shown.length);
    container.innerHTML = shown.length ? shown.map(card).join('') : `<div class="items-no-results">${esc(t('items.none'))}</div>`;
  }

  bindInfoTip(container, (kind, id, el) => {
    if (kind === 'src') {
      const x = srcIndex[Number(id)];
      if (!x) return null;
      const it = items.get(x.r.id);
      return { icon: x.s.icon, name: pick(x.s, 'name'), sub: x.s.biomes.map(bName).join(' · '),
        desc: `${howLabel(x.s.how, meta)}: ${pick(it, 'name')} ×${amount(x.s.n)}${x.s.p ? ` (${fmtNum(x.s.p * 100, 1)}%)` : ''}` };
    }
    return itemTip(items)(kind, id, el);
  });
  search.addEventListener('input', render);
  filter.addEventListener('change', render);
  container.addEventListener('click', (e) => {
    const c = e.target.closest('[data-item-link], [data-item-id]');
    if (c) { e.preventDefault(); openItemModal(c.dataset.itemLink || c.dataset.itemId); }
  });
  if (params.get('q')) search.value = params.get('q');
  render();
  // #recursos?r=resourceScrapIron: vai direto ao cartão
  const target = params.get('r') && root.querySelector(`#res-${CSS.escape(params.get('r'))}`);
  if (target) { target.classList.add('is-target'); setTimeout(() => target.scrollIntoView({ behavior: 'smooth', block: 'start' }), 350); }
}
