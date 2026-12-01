// Revistas (crafting_skills): cada série e o que libera com quantas revistas lidas.
import { t, tCount, pick } from '../i18n.js';
import { loadData, loadIndex, esc, escLines, normalize, ingredientChip, openItemModal } from '../data.js';

export async function initMagazinesPage(root, params) {
  const search = root.querySelector('#db-search');
  const count = root.querySelector('#db-count');
  const container = root.querySelector('#db-container');
  let mags = [];
  let items = new Map();
  try {
    [mags, items] = await Promise.all([loadData('magazines'), loadIndex('items')]);
  } catch (e) {
    container.innerHTML = `<div class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</div>`;
    return;
  }
  if (params.get('q')) search.value = params.get('q');
  const itemName = (id) => { const x = items.get(id); return x ? `${x.name_pt} ${x.name_en}` : ''; };

  function card(m) {
    const rows = m.unlocks.filter((u) => u.items.some((id) => items.has(id)));
    return `
      <article class="item-card magazine-card">
        <h3 class="item-card-title">${esc(pick(m, 'name'))}</h3>
        ${pick(m, 'desc') ? `<p class="item-card-description">${escLines(pick(m, 'desc'))}</p>` : ''}
        ${rows.length ? `<ul class="mag-unlocks">${rows.map((u) => `<li>
          <div class="mag-items">${u.items.filter((id) => items.has(id)).map((id) => ingredientChip(items, id, 0)).join('')}</div>
          ${u.levels.length ? `<small>${esc(t('mags.at', { n: u.levels[0] }))}${u.levels.length > 1 ? ` · ${esc(t('mags.tiers', { list: u.levels.slice(1).join(', ') }))}` : ''}</small>` : ''}
        </li>`).join('')}</ul>` : ''}
      </article>`;
  }

  function render() {
    const q = normalize(search.value);
    const list = mags.filter((m) => m.unlocks.length && (!q || normalize(`${m.name_pt} ${m.name_en} ${m.unlocks.flatMap((u) => u.items).map(itemName).join(' ')}`).includes(q)))
      .sort((a, b) => pick(a, 'name').localeCompare(pick(b, 'name')));
    count.textContent = tCount('mags.count', list.length);
    container.innerHTML = list.length ? list.map(card).join('') : `<div class="items-no-results">${esc(t('mags.none'))}</div>`;
  }
  search.addEventListener('input', render);
  container.addEventListener('click', (e) => {
    const link = e.target.closest('[data-item-link]');
    if (!link) return;
    e.preventDefault();
    openItemModal(link.dataset.itemLink);
  });
  render();
}
