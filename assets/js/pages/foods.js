// Comidas, bebidas e remédios: quanto recupera de fome, sede, vida e vigor, e os efeitos que dá ou cura.
import { t, tCount, pick } from '../i18n.js';
import { loadData, loadIndex, esc, normalize, iconImg, renderChunked, openItemModal, categoryLabel, buffBlock } from '../data.js';
import { setupCompare } from '../compare.js';

const VALUES = ['food', 'water', 'health', 'stamina'];

export async function initFoodsPage(root, params) {
  const search = root.querySelector('#db-search');
  const catSel = root.querySelector('#db-filter');
  const sortSel = root.querySelector('#db-sort');
  const count = root.querySelector('#db-count');
  const container = root.querySelector('#db-container');
  let foods = [];
  let items = new Map();
  let meta = {};
  try {
    [foods, items, meta] = await Promise.all([loadData('foods'), loadIndex('items'), loadData('meta')]);
  } catch (e) {
    container.innerHTML = `<div class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</div>`;
    return;
  }
  ['food', 'drink', 'medical'].forEach((c) => catSel.insertAdjacentHTML('beforeend', `<option value="${c}">${esc(categoryLabel(meta, c))}</option>`));
  VALUES.forEach((v) => sortSel.insertAdjacentHTML('beforeend', `<option value="${v}">${esc(t(`foods.${v}`))}</option>`));
  if (params.get('q')) search.value = params.get('q');
  const it = (f) => items.get(f.id) || {};

  const chips = (title, list, cls) => (list?.length ? `<div class="food-buffs ${cls}"><span class="creature-drops-title">${esc(title)}</span>
    <div class="food-buff-list">${list.map((b) => `<span class="bench-chip">${esc(pick(b, 'name'))}</span>`).join('')}</div></div>` : '');

  const byId = new Map(foods.map((f) => [f.id, f]));
  const cmp = setupCompare({
    root,
    container,
    info: (id) => ({ name: pick(it(byId.get(id)), 'name'), icon: it(byId.get(id)).icon }),
    rows: (ids) => VALUES.map((v) => ({ label: t(`foods.${v}`), vals: ids.map((id) => byId.get(id)[v] ?? null), dir: 1, fmt: (n) => `${n > 0 ? '+' : ''}${n}` })),
  });

  function card(f) {
    const x = it(f);
    return `
      <article class="item-card db-card food-card">
        <button type="button" class="item-card-header" data-item-id="${esc(f.id)}">
          ${iconImg(x, 'item-card-icon')}
          <div class="item-card-title-section">
            <h3 class="item-card-title">${esc(pick(x, 'name'))}</h3>
            <span class="item-card-category">${esc(categoryLabel(meta, f.cat))}</span>
          </div>
        </button>
        <div class="item-card-body">
          <div class="food-values">${VALUES.filter((v) => f[v]).map((v) => `<span class="food-val food-${v}"><small>${esc(t(`foods.${v}`))}</small><strong>${f[v] > 0 ? '+' : ''}${esc(f[v])}</strong></span>`).join('')}</div>
          ${buffBlock(f.buffs, { compact: true })}
          ${chips(t('foods.cures'), f.cures, 'food-cures')}
        </div>
        ${cmp.button(f.id)}
      </article>`;
  }

  function render() {
    const q = normalize(search.value);
    const c = catSel.value;
    const s = sortSel.value;
    const list = foods.filter((f) => (!c || f.cat === c) && (!q || normalize(`${it(f).name_pt} ${it(f).name_en} ${(f.buffs || []).concat(f.cures || []).map((b) => `${b.name_pt} ${b.name_en}`).join(' ')}`).includes(q)))
      .sort((a, b) => (s ? (b[s] || 0) - (a[s] || 0) : 0) || pick(it(a), 'name').localeCompare(pick(it(b), 'name')));
    count.textContent = tCount('foods.count', list.length);
    renderChunked(container, list, card, { empty: `<div class="items-no-results">${esc(t('foods.none'))}</div>` });
  }
  search.addEventListener('input', render);
  catSel.addEventListener('change', render);
  sortSel.addEventListener('change', render);
  container.addEventListener('click', (e) => {
    const c = e.target.closest('[data-item-id]');
    if (c) openItemModal(c.dataset.itemId);
  });
  render();
}
