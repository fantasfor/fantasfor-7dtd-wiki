// Tier lists do 7 Days: catálogos (Armas, Armaduras, Perks, Mods), card da lista e janela de detalhe.
// Usado pela página Tier List (aba Comunidade e "Minha tier list") e pela página Comunidade,
// para as duas mostrarem exatamente a mesma coisa.
import { t, pick } from './i18n.js';
import { loadData, loadIndex, esc, escLines } from './data.js';
import { summarize, starsDisplay } from './ratings.js';
import { reviewsHtml, cardStats, dateLine, shareButton } from './social.js';

export const RANKS = [
  { name: 'A', color: '#e5c85c' },
  { name: 'B', color: '#7ebf79' },
  { name: 'C', color: '#78a9d1' },
  { name: 'D', color: '#b28acb' },
  { name: 'E', color: '#d98972' }
];
export const RANK_NAMES = RANKS.map((r) => r.name);
export const CATEGORIES = ['armas', 'armaduras', 'perks', 'mods'];
export const CATEGORY_LABEL = { armas: 'tier.weapons', armaduras: 'tier.armors', perks: 'tier.perks', mods: 'tier.mods' };

// ---------------------------------------------------------------- catálogos
let catalogPromise = null;
export function loadTierCatalog() {
  if (!catalogPromise) {
    catalogPromise = Promise.all([loadIndex('items'), loadData('weapons'), loadData('armor-sets'), loadData('perks'), loadData('mods')])
      .then(([items, weapons, sets, atts, mods]) => buildCatalog(items, weapons, sets, atts, mods))
      .catch((e) => { catalogPromise = null; throw e; });
  }
  return catalogPromise;
}

function buildCatalog(items, weapons, sets, atts, mods) {
  const fromItem = (id) => { const it = items.get(id); return it ? { id, name: pick(it, 'name') || id, icon: it.icon || '' } : null; };
  const perkInfo = new Map();
  atts.forEach((a) => a.skills.forEach((s) => s.perks.forEach((p) => perkInfo.set(p.id, { p, a }))));
  const setById = new Map(sets.map((s) => [s.id, s]));
  const catalogs = {
    armas: weapons.map((w) => fromItem(w.id)).filter((x) => x && x.icon),
    armaduras: sets.map((s) => ({ id: s.id, name: pick(s, 'name'), icon: s.icon || items.get(s.pieces?.[0]?.id)?.icon || '' })).filter((x) => x.icon),
    perks: [...perkInfo.values()].map(({ p }) => ({ id: p.id, name: pick(p, 'name'), icon: p.icon || '' })).filter((x) => x.icon),
    mods: mods.filter((m) => !m.cosmetic).map((m) => fromItem(m.id)).filter((x) => x && x.icon)
  };
  const catalogIdx = Object.fromEntries(Object.entries(catalogs).map(([k, v]) => [k, new Map(v.map((x) => [x.id, x]))]));
  const idsOf = (cat, entries) => (entries || []).map(String).filter((id) => catalogIdx[cat]?.has(id));

  // caixa de dica dos ícones (data-tip="categoria:id"), no mesmo estilo do Builder Maker
  function tipInfo(cat, id) {
    const e = catalogIdx[cat]?.get(id);
    if (!e) return null;
    if (cat === 'perks') {
      const { p, a } = perkInfo.get(id);
      return { icon: e.icon, name: e.name, sub: pick(a, 'name'), desc: pick(p, 'desc') };
    }
    if (cat === 'armaduras') {
      const s = setById.get(id);
      return { icon: e.icon, name: e.name, sub: t('tier.tip.set'), desc: pick(s, 'bonus') };
    }
    return { icon: e.icon, name: e.name, sub: t(cat === 'mods' ? 'tier.tip.mod' : 'tier.tip.weapon'), desc: pick(items.get(id), 'desc') };
  }
  return { catalogs, catalogIdx, idsOf, tipInfo };
}

// ---------------------------------------------------------------- pedaços de HTML
export function tierTile(entry, cat, { draggable = false, selected = false } = {}) {
  return `<button type="button" class="tier-armor-item${selected ? ' is-selected' : ''}" ${draggable ? 'draggable="true"' : ''} data-entry="${esc(entry.id)}" data-tip="${esc(cat)}:${esc(entry.id)}" aria-label="${esc(entry.name)}">
      <img src="${esc(entry.icon)}" alt="${esc(entry.name)}" loading="lazy" draggable="false" />
    </button>`;
}

export const rankHead = (name) => `<div class="tier-rank" aria-label="${esc(t('tier.level', { rank: name }))}">${name}</div>`;

// miniatura do card: até 8 ícones por nível
function miniBoard(tc, doc) {
  const idx = tc.catalogIdx[doc.category];
  return `<div class="tier-mini">${RANKS.map(({ name, color }) => {
    const ids = tc.idsOf(doc.category, doc.ranks?.[name]);
    if (!ids.length || !idx) return '';
    return `<div class="tier-mini-row" style="--tier-color:${color}"><span>${name}</span><div>${ids.slice(0, 8).map((id) => idx.get(id)).map((e) => `<img src="${esc(e.icon)}" alt="${esc(e.name)}" title="${esc(e.name)}" loading="lazy" />`).join('')}</div></div>`;
  }).join('')}</div>`;
}

// níveis A–E montados com os ícones (janela de detalhe)
export function tierFullBoard(tc, doc) {
  const idx = tc.catalogIdx[doc.category];
  return RANKS.map(({ name, color }) => {
    const content = idx ? tc.idsOf(doc.category, doc.ranks?.[name]).map((id) => tierTile(idx.get(id), doc.category)).join('') : '';
    return `<section class="tier-row" style="--tier-color:${color}">${rankHead(name)}<div class="tier-content">${content}</div></section>`;
  }).join('');
}

// card da lista (o mesmo na Tier List e na Comunidade); attrs: atributos extras do botão (ex.: data-open)
export function tierCardHtml(tc, d, { attrs = '' } = {}) {
  const r = summarize(d.ratings);
  return `
      <button type="button" class="tier-card" data-doc="${esc(d.id)}" ${attrs}>
        <span class="tier-card-head">
          <strong class="tier-card-title">${esc(d.title)}</strong>
          <span class="social-card-stats">${cardStats(d)}</span>
        </span>
        <span class="tier-card-meta">${d.photo ? `<img src="${esc(d.photo)}" alt="" referrerpolicy="no-referrer" />` : ''}${esc(d.author)} · ${esc(t(CATEGORY_LABEL[d.category] || 'tier.title'))} · ${esc(t('tier.reviewsN', { n: r.count }))}</span>
        ${dateLine(d)}
        ${miniBoard(tc, d)}
        ${d.note ? `<span class="tier-card-note">${esc(d.note)}</span>` : ''}
      </button>`;
}

// conteúdo da janela de detalhe (cabeçalho, nota, níveis, botões e avaliações)
// botões: data-act="copy" (abrir na Minha tier list), "link" e, para o dono, "delete"
export function tierViewerHtml(tc, doc, { own = false, titleId = 'tier-viewer-title' } = {}) {
  const r = summarize(doc.ratings);
  return `
      <header class="tier-viewer-head">
        <span class="tier-list-eyebrow">${esc(t(CATEGORY_LABEL[doc.category] || 'tier.title'))}</span>
        <h2 id="${esc(titleId)}">${esc(doc.title)}</h2>
        <p class="tier-card-meta">${doc.photo ? `<img src="${esc(doc.photo)}" alt="" referrerpolicy="no-referrer" />` : ''}${esc(doc.author)}</p>
        ${dateLine(doc, { tag: 'p' })}
        ${starsDisplay(r.avg, r.count)}
      </header>
      ${doc.note ? `<div class="tier-note"><strong>${esc(t('tier.authorNote'))}</strong><p>${escLines(doc.note)}</p></div>` : ''}
      <div class="tier-list-board tier-viewer-board">${tierFullBoard(tc, doc)}</div>
      <div class="tier-viewer-actions">
        <button type="button" class="tier-btn" data-act="copy">${esc(t('tier.copyToMine'))}</button>
        <button type="button" class="tier-btn" data-act="link">${esc(t('social.copyLink'))}</button>
        ${shareButton(doc, tierLink(doc))}
        ${own ? `<button type="button" class="tier-btn danger" data-act="delete">${esc(t('tier.delete'))}</button>` : ''}
      </div>
      ${reviewsHtml(doc, { title: t('tier.rateTitle'), ownText: t('tier.ownList'), placeholder: t('tier.commentPlaceholder') })}`;
}

// link "Copiar link" da lista (abre a janela dela na aba Comunidade da Tier List)
export const tierLink = (doc) => `${location.origin}${location.pathname}#tier-list?lista=${encodeURIComponent(doc.id)}`;
