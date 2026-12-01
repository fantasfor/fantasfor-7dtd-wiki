// Livros: cada série (book_group), o efeito de cada volume e o bônus por ler a coleção completa.
import { t, tCount, pick } from '../i18n.js';
import { loadData, loadIndex, esc, escLines, normalize, iconImg, openItemModal } from '../data.js';

export async function initBooksPage(root, params) {
  const search = root.querySelector('#db-search');
  const count = root.querySelector('#db-count');
  const container = root.querySelector('#db-container');
  let series = [];
  let items = new Map();
  try {
    [series, items] = await Promise.all([loadData('books'), loadIndex('items')]);
  } catch (e) {
    container.innerHTML = `<div class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</div>`;
    return;
  }
  if (params.get('q')) search.value = params.get('q');

  function card(s) {
    return `
      <article class="item-card book-card">
        <h3 class="item-card-title">${esc(pick(s, 'name'))}</h3>
        <span class="item-card-category">${esc(t('books.volumes', { n: s.books.length }))}</span>
        ${pick(s, 'desc') ? `<p class="item-card-description">${escLines(pick(s, 'desc'))}</p>` : ''}
        <ol class="perk-levels book-list">${s.books.map((b) => `<li>
          <button type="button" class="book-vol"${b.item ? ` data-item-id="${esc(b.item)}"` : ''}>${iconImg(items.get(b.item), 'ing-icon')}<strong>${esc(pick(b, 'name'))}</strong></button>
          ${pick(b, 'desc') ? `<p>${escLines(pick(b, 'desc'))}</p>` : ''}
        </li>`).join('')}</ol>
        ${pick(s, 'complete') ? `<div class="armor-bonus"><strong>${esc(t('books.complete'))}</strong><p>${escLines(pick(s, 'complete'))}</p></div>` : ''}
      </article>`;
  }

  function render() {
    const q = normalize(search.value);
    const list = series.filter((s) => !q || normalize(`${s.name_pt} ${s.name_en} ${s.books.map((b) => `${b.name_pt} ${b.name_en} ${b.desc_pt || ''} ${b.desc_en || ''}`).join(' ')}`).includes(q))
      .sort((a, b) => pick(a, 'name').localeCompare(pick(b, 'name')));
    count.textContent = tCount('books.count', list.length);
    container.innerHTML = list.length ? list.map(card).join('') : `<div class="items-no-results">${esc(t('books.none'))}</div>`;
  }
  search.addEventListener('input', render);
  container.addEventListener('click', (e) => {
    const c = e.target.closest('[data-item-id]');
    if (c) openItemModal(c.dataset.itemId);
  });
  render();
}
