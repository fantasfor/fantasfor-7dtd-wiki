// Livros e revistas (uma página só, com filtro Todos / Livros / Revistas):
// - Livros: cada série (book_group), o efeito de cada volume e o bônus por ler a coleção completa (books.json);
// - Revistas (crafting_skills): cada série e o que libera com quantas revistas lidas (magazines.json).
// Os endereços antigos #livros e #revistas viram #livros-revistas?tipo=livros|revistas (main.js, ROUTE_ALIASES).
import { t, tCount, pick } from '../i18n.js';
import { loadData, loadIndex, esc, escLines, normalize, iconImg, ingredientChip, openItemModal } from '../data.js';
import { bindInfoTip, itemTip } from '../info-tip.js';
import { checkBox, mountChecklistBar, bindCheckboxes, isDone } from '../checklist.js';

const TYPES = ['all', 'livros', 'revistas'];

export async function initBooksMagazinesPage(root, params) {
  const search = root.querySelector('#bm-search');
  const tabs = [...root.querySelectorAll('[data-bm-type]')];
  const count = root.querySelector('#bm-count');
  const container = root.querySelector('#bm-container');
  let series = [];
  let mags = [];
  let items = new Map();
  try {
    [series, mags, items] = await Promise.all([loadData('books'), loadData('magazines'), loadIndex('items')]);
  } catch (e) {
    container.innerHTML = `<div class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</div>`;
    return;
  }
  let type = TYPES.includes(params.get('tipo')) ? params.get('tipo') : 'all';
  if (params.get('q')) search.value = params.get('q');
  const itemName = (id) => { const x = items.get(id); return x ? `${x.name_pt} ${x.name_en}` : ''; };
  const tipChip = (id) => ingredientChip(items, id, 0).replace('class="ing-chip"', `class="ing-chip" data-tip="item:${esc(id)}"`);

  const volId = (b) => b.item || b.id;
  function bookCard(s) {
    return `
      <article class="item-card book-card">
        <h3 class="item-card-title">${esc(pick(s, 'name'))}</h3>
        <span class="item-card-category">${esc(t('bm2.book'))} · ${esc(t('books.volumes', { n: s.books.length }))}</span>
        ${pick(s, 'desc') ? `<p class="item-card-description">${escLines(pick(s, 'desc'))}</p>` : ''}
        <ol class="perk-levels book-list">${s.books.map((b) => `<li>
          <button type="button" class="book-vol"${b.item ? ` data-item-id="${esc(b.item)}" data-tip="item:${esc(b.item)}"` : ''}>${iconImg(items.get(b.item), 'ing-icon')}<strong>${esc(pick(b, 'name'))}</strong></button>${checkBox('books', volId(b))}
          ${pick(b, 'desc') ? `<p>${escLines(pick(b, 'desc'))}</p>` : ''}
        </li>`).join('')}</ol>
        ${pick(s, 'complete') ? `<div class="armor-bonus"><strong>${esc(t('books.complete'))}</strong><p>${escLines(pick(s, 'complete'))}</p></div>` : ''}
      </article>`;
  }

  function magCard(m) {
    const rows = m.unlocks.filter((u) => u.items.some((id) => items.has(id)));
    return `
      <article class="item-card magazine-card">
        <h3 class="item-card-title">${esc(pick(m, 'name'))}</h3>
        <span class="item-card-category">${esc(t('bm2.magazine'))}</span>${checkBox('mags', m.id)}
        ${pick(m, 'desc') ? `<p class="item-card-description">${escLines(pick(m, 'desc'))}</p>` : ''}
        ${rows.length ? `<ul class="mag-unlocks">${rows.map((u) => `<li>
          <div class="mag-items">${u.items.filter((id) => items.has(id)).map(tipChip).join('')}</div>
          ${u.levels.length ? `<small>${esc(t('mags.at', { n: u.levels[0] }))}${u.levels.length > 1 ? ` · ${esc(t('mags.tiers', { list: u.levels.slice(1).join(', ') }))}` : ''}</small>` : ''}
        </li>`).join('')}</ul>` : ''}
      </article>`;
  }

  // filtro da checklist: 'todo' mostra quem ainda tem algo sem marcar; 'done' quem tem algo marcado
  const ckOk = (ids, kind) => { const f = ck.filter(); return f === 'all' || ids.some((id) => isDone(kind, id) === (f === 'done')); };
  const ck = mountChecklistBar(root.querySelector('#bm-check'), {
    groups: [{ kind: 'books', ids: () => series.flatMap((s) => s.books.map(volId)) }, { kind: 'mags', ids: () => mags.filter((m) => m.unlocks.length).map((m) => m.id) }],
    what: 'books', onChange: () => render()
  });
  bindCheckboxes(container, () => { ck.refresh(); if (ck.filter() !== 'all') render(); });

  function render() {
    tabs.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.bmType === type)));
    const q = normalize(search.value);
    const books = type === 'revistas' ? [] : series
      .filter((s) => ckOk(s.books.map(volId), 'books'))
      .filter((s) => !q || normalize(`${s.name_pt} ${s.name_en} ${s.books.map((b) => `${b.name_pt} ${b.name_en} ${b.desc_pt || ''} ${b.desc_en || ''}`).join(' ')}`).includes(q))
      .sort((a, b) => pick(a, 'name').localeCompare(pick(b, 'name')));
    const magList = type === 'livros' ? [] : mags
      .filter((m) => ckOk([m.id], 'mags'))
      .filter((m) => m.unlocks.length && (!q || normalize(`${m.name_pt} ${m.name_en} ${m.unlocks.flatMap((u) => u.items).map(itemName).join(' ')}`).includes(q)))
      .sort((a, b) => pick(a, 'name').localeCompare(pick(b, 'name')));
    count.textContent = type === 'all'
      ? `${t('nav.books')}: ${books.length} · ${t('nav.magazines')}: ${magList.length}`
      : type === 'livros' ? tCount('books.count', books.length) : tCount('mags.count', magList.length);
    const section = (title, list, fn) => (list.length ? `${type === 'all' ? `<h2 class="bm2-h">${esc(title)} <small>${list.length}</small></h2>` : ''}
      <div class="items-grid bm2-grid">${list.map(fn).join('')}</div>` : '');
    const html = section(t('nav.books'), books, bookCard) + section(t('nav.magazines'), magList, magCard);
    container.innerHTML = html || `<div class="items-no-results">${esc(t('bm2.none'))}</div>`;
  }

  // o endereço acompanha o filtro (dá para copiar e mandar o link já filtrado)
  function syncHash() {
    const p = new URLSearchParams();
    if (type !== 'all') p.set('tipo', type);
    if (search.value) p.set('q', search.value);
    const qs = p.toString();
    history.replaceState(null, '', `#livros-revistas${qs ? `?${qs}` : ''}`);
  }

  search.addEventListener('input', () => { render(); syncHash(); });
  tabs.forEach((b) => b.addEventListener('click', () => { type = b.dataset.bmType; render(); syncHash(); }));
  container.addEventListener('click', (e) => {
    const link = e.target.closest('[data-item-link]');
    if (link) { e.preventDefault(); openItemModal(link.dataset.itemLink); return; }
    const c = e.target.closest('[data-item-id]');
    if (c) openItemModal(c.dataset.itemId);
  });
  bindInfoTip(root, itemTip(items));
  render();
}
