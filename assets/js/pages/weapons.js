// Armas e ferramentas: dano, cadência, pente, alcance e durabilidade (qualidade 1 -> 6), por tipo.
import { t, tCount, pick } from '../i18n.js';
import { loadData, loadIndex, esc, normalize, L, iconImg, renderChunked, openItemModal, statRows, qualityRange, tierBadge, ingredientChip } from '../data.js';

export async function initWeaponsPage(root, params) {
  const search = root.querySelector('#db-search');
  const typeSel = root.querySelector('#db-filter');
  const count = root.querySelector('#db-count');
  const container = root.querySelector('#db-container');
  let weapons = [];
  let meta = {};
  let items = new Map();
  try {
    [weapons, meta, items] = await Promise.all([loadData('weapons'), loadData('meta'), loadIndex('items')]);
  } catch (e) {
    container.innerHTML = `<div class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</div>`;
    return;
  }
  const types = meta.weaponTypes || {};
  const order = Object.keys(types);
  order.forEach((k) => {
    if (weapons.some((w) => w.type === k)) typeSel.insertAdjacentHTML('beforeend', `<option value="${esc(k)}">${esc(L(types[k]))}</option>`);
  });
  if (params.get('q')) search.value = params.get('q');
  if (params.get('type')) typeSel.value = params.get('type');

  const it = (w) => items.get(w.id) || {};
  // dano principal: o da arma (corpo a corpo) ou o da primeira munição (armas de fogo)
  const mainDmg = (w) => (w.stats.EntityDamage || w.ammo?.[0]?.dmg || [0]);
  const perkName = (w) => {
    const u = meta.unlocks?.[w.perk];
    return u ? pick(u, 'name') : '';
  };

  function card(w) {
    const x = it(w);
    const dmg = mainDmg(w);
    const { EntityDamage, ...rest } = w.stats;
    return `
      <article class="item-card db-card weapon-card">
        <button type="button" class="item-card-header" data-item-id="${esc(w.id)}">
          ${iconImg(x, 'item-card-icon')}
          <div class="item-card-title-section">
            <h3 class="item-card-title">${tierBadge(x)}${esc(pick(x, 'name'))}</h3>
            <span class="item-card-category">${esc(L(types[w.type]))}${w.att && meta.attributes?.[w.att] ? ` · ${esc(L(meta.attributes[w.att]))}` : ''}</span>
          </div>
          ${dmg[0] ? `<span class="db-card-big" title="${esc(t('stat.EntityDamage'))}">${esc(qualityRange(dmg))}</span>` : ''}
        </button>
        <div class="item-card-body">
          <p class="q-note">${esc(t('common.q1q6'))}</p>
          ${statRows(rest)}
          ${w.ammo?.length ? `<div class="weapon-ammo">${w.ammo.map((a) => `<div class="weapon-ammo-row">${ingredientChip(items, a.id, 0)}<span class="stat-value">${esc(qualityRange(a.dmg))}</span></div>`).join('')}</div>` : ''}
          ${perkName(w) ? `<div class="item-card-meta"><span>${esc(t('weapons.perk'))} <a href="#habilidades?q=${encodeURIComponent(perkName(w))}"><strong>${esc(perkName(w))}</strong></a></span></div>` : ''}
        </div>
      </article>`;
  }

  function render() {
    const q = normalize(search.value);
    const typ = typeSel.value;
    const list = weapons.filter((w) => (!typ || w.type === typ)
      && (!q || normalize(`${it(w).name_pt} ${it(w).name_en}`).includes(q)))
      .sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type) || (it(a).tier ?? 9) - (it(b).tier ?? 9) || mainDmg(a)[0] - mainDmg(b)[0]);
    count.textContent = tCount('weapons.count', list.length);
    renderChunked(container, list, card, { empty: `<div class="items-no-results">${esc(t('weapons.none'))}</div>` });
  }
  search.addEventListener('input', render);
  typeSel.addEventListener('change', render);
  container.addEventListener('click', (e) => {
    const c = e.target.closest('[data-item-link], [data-item-id]');
    if (c) { e.preventDefault(); openItemModal(c.dataset.itemLink || c.dataset.itemId); }
  });
  render();
}
