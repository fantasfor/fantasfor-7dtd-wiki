// Acesso aos dados do jogo (assets/data/*.json gerados por tools/build_data.py)
// e componentes compartilhados (valores por qualidade, janela de detalhes do item).
import { t, pick, locale, getLang } from './i18n.js';
import { copyLinkButton } from './share.js';

const cache = {};

// 'no-cache' revalida com o servidor (ETag): dados atualizados aparecem sem precisar mudar a URL
export function loadData(name) {
  if (!cache[name]) {
    cache[name] = fetch(`assets/data/${name}.json`, { cache: 'no-cache' }).then((r) => {
      if (!r.ok) throw new Error(`${name}.json: HTTP ${r.status}`);
      return r.json();
    }).catch((e) => {
      delete cache[name];
      throw e;
    });
  }
  return cache[name];
}

const indexCache = {};
export async function loadIndex(name) {
  if (!indexCache[name]) {
    indexCache[name] = loadData(name).then((list) => new Map(list.map((x) => [String(x.id), x])));
  }
  return indexCache[name];
}

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Texto multi-linha seguro
export function escLines(value) {
  return esc(value).replace(/\n/g, '<br>');
}

export function normalize(value) {
  return (value || '').toString().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

export function fmtNum(v, digits = 2) {
  return Number(v).toLocaleString(locale(), { maximumFractionDigits: digits });
}

// Objeto {pt, en} -> texto no idioma atual
export function L(obj) {
  if (!obj) return '';
  return obj[getLang()] || obj.pt || obj.en || '';
}

export function categoryLabel(meta, key) {
  const c = meta?.categories?.[key];
  return c ? L(c) : key;
}

export function fmtDuration(seconds) {
  if (!seconds) return '';
  if (seconds >= 60) return t('common.minutes', { n: fmtNum(seconds / 60, 1) });
  return t('common.seconds', { n: fmtNum(seconds, 0) });
}

// valores por qualidade [q1..q6] -> "40" (todos iguais) ou "40 – 50"
const PCT_STATS = new Set(['ReloadSpeedMultiplier']);
export function qualityRange(arr, stat = '') {
  if (!arr?.length) return '';
  const f = (v) => (PCT_STATS.has(stat) ? `×${fmtNum(v, 2)}` : fmtNum(v, 1));
  const a = arr[0];
  const b = arr[arr.length - 1];
  const suffix = stat.endsWith('Resist') ? '%' : '';
  return a === b ? `${f(a)}${suffix}` : `${f(a)}${suffix} – ${f(b)}${suffix}`;
}

export function statRows(stats) {
  const entries = Object.entries(stats || {});
  if (!entries.length) return '';
  return `<ul class="stat-list">${entries.map(([k, v]) => `<li class="stat-line"><span class="stat-label">${esc(t(`stat.${k}`))}</span><span class="stat-value">${esc(qualityRange(v, k))}</span></li>`).join('')}</ul>`;
}

export function iconImg(item, cls = 'game-icon', alt = '') {
  if (!item?.icon) return `<span class="${cls} game-icon-empty" aria-hidden="true"></span>`;
  return `<img class="${cls}" src="${esc(item.icon)}" alt="${esc(alt)}" loading="lazy" width="64" height="64" />`;
}

export function tierBadge(it) {
  return it?.tier != null ? `<span class="tier-badge tier-${esc(it.tier)}" title="${esc(t('common.tier'))} ${esc(it.tier)}">T${esc(it.tier)}</span>` : '';
}

// Renderização incremental de listas grandes (evita travar com milhares de itens)
export function renderChunked(container, list, renderOne, { chunk = 120, empty = '' } = {}) {
  container.innerHTML = '';
  if (container._chunkObserver) container._chunkObserver.disconnect();
  if (!list.length) {
    container.innerHTML = empty;
    return;
  }
  let index = 0;
  const sentinel = document.createElement('div');
  sentinel.className = 'chunk-sentinel';
  const step = () => {
    const slice = list.slice(index, index + chunk);
    index += slice.length;
    sentinel.insertAdjacentHTML('beforebegin', slice.map(renderOne).join(''));
    if (index >= list.length) {
      observer.disconnect();
      sentinel.remove();
    }
  };
  container.appendChild(sentinel);
  const observer = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting)) step();
  }, { rootMargin: '600px' });
  container._chunkObserver = observer;
  step();
  if (index < list.length) observer.observe(sentinel);
}

// ------------------------------------------------------------------ receitas
export function ingredientChip(items, id, n, unit = false) {
  const it = items.get(id);
  const name = it ? pick(it, 'name') : id;
  const title = unit ? `${name} (${t('common.unit')})` : name;
  return `<a href="#" class="ing-chip" data-item-link="${esc(id)}" title="${esc(title)}">${iconImg(it, 'ing-icon')}<span class="ing-name">${esc(name)}</span>${n ? `<span class="ing-n">×${esc(n)}${unit ? '<small> un.</small>' : ''}</span>` : ''}</a>`;
}

function benchChip(b) {
  return `<span class="bench-chip">${b.icon ? `<img src="${esc(b.icon)}" alt="" loading="lazy" />` : ''}${esc(pick(b, 'name'))}</span>`;
}

export function recipeBlock(recipe, items, benches) {
  const ing = recipe.ing.map((g) => `<div class="ing-group">${g.ids.map((id) => ingredientChip(items, id, g.n, g.unit)).join(`<span class="ing-or">${esc(t('common.or'))}</span>`)}</div>`).join('');
  const benchNames = (recipe.benches || []).map((b) => benches[b]).filter(Boolean).map(benchChip).join('');
  const tool = recipe.tool && benches[`tool:${recipe.tool}`]
    ? `<span class="recipe-tool">${esc(t('common.tool'))}</span>${benchChip(benches[`tool:${recipe.tool}`])}` : '';
  const meta = [
    recipe.time ? `<span>${esc(t('common.craftTime'))}: ${esc(fmtDuration(recipe.time))}</span>` : '',
    recipe.count > 1 ? `<span>${esc(t('common.yields'))} ×${esc(recipe.count)}</span>` : ''
  ].join('');
  return `
    <div class="recipe-block">
      <div class="recipe-ings">${ing}</div>
      ${benchNames || tool ? `<div class="recipe-benches">${benchNames}${tool}</div>` : ''}
      ${meta ? `<div class="recipe-meta">${meta}</div>` : ''}
    </div>`;
}

// ------------------------------------------------------------------ efeitos de consumíveis (buffs)
// duração em segundos de jogo: por porção e o máximo que acumula comendo mais
export function buffDuration(b) {
  if (!b?.dur) return '';
  const m = (s) => (s >= 60 ? t('common.minutes', { n: fmtNum(s / 60, 0) }) : t('common.seconds', { n: fmtNum(s, 0) }));
  return b.max && b.max > b.dur ? t('buff.durStack', { a: m(b.dur), b: m(b.max) }) : m(b.dur);
}

export function buffBlock(buffs, { compact = false } = {}) {
  if (!buffs?.length) return '';
  return `<div class="buff-list${compact ? ' is-compact' : ''}">${buffs.map((b) => `
    <div class="buff-card">
      <div class="buff-head"><strong>${esc(pick(b, 'name'))}</strong>${buffDuration(b) ? `<small>${esc(buffDuration(b))}</small>` : ''}</div>
      ${b.effects?.length ? `<ul class="buff-effects">${b.effects.map((e) => `<li>${esc(e[getLang()] || e.pt)}</li>`).join('')}</ul>` : ''}
      ${!compact && pick(b, 'desc') ? `<p class="buff-desc">${escLines(pick(b, 'desc'))}</p>` : ''}
    </div>`).join('')}</div>`;
}

// o que um consumível faz: fome/sede/vida/vigor, efeitos (buffs) com valores e duração, e o que cura
export function consumeBlock(f) {
  if (!f) return '';
  const vals = ['food', 'water', 'health', 'stamina'].filter((k) => f[k]);
  const cures = (f.cures || []).map((c) => pick(c, 'name'));
  if (!vals.length && !f.buffs?.length && !cures.length) return '';
  return `<h3>${esc(t('buff.onUse'))}</h3>
    ${vals.length ? `<div class="food-values">${vals.map((k) => `<span class="food-val food-${k}"><small>${esc(t(`foods.${k}`))}</small><strong>${f[k] > 0 ? '+' : ''}${esc(f[k])}</strong></span>`).join('')}</div>` : ''}
    ${buffBlock(f.buffs)}
    ${cures.length ? `<p class="buff-cures"><strong>${esc(t('foods.cures'))}:</strong> ${cures.map(esc).join(', ')}</p>` : ''}`;
}

// ------------------------------------------------------------------ "Mostrar mais" genérico
export function moreBlock(body, { cls = '', open = false } = {}) {
  if (!body) return '';
  return `<details class="boss-more more-block${cls ? ` ${cls}` : ''}"${open ? ' open' : ''}>
    <summary><span class="boss-more-on">${esc(t('bosses.more'))}</span><span class="boss-more-off">${esc(t('bosses.less'))}</span></summary>
    <div class="boss-more-body">${body}</div>
  </details>`;
}

// quem desbloqueia o item (perk, revista ou livro) -> link para a página certa
export function unlockLinks(meta, items, ids) {
  return (ids || []).map((u) => {
    const info = meta?.unlocks?.[u];
    if (!info) return '';
    if (info.item) return ingredientChip(items, info.item, 0);
    const href = info.page === 'revistas' ? `#livros-revistas?tipo=revistas&q=${encodeURIComponent(pick(info, 'name'))}` : `#habilidades?q=${encodeURIComponent(pick(info, 'name'))}`;
    return `<a class="bench-chip unlock-chip" href="${esc(href)}">${esc(pick(info, 'name'))}</a>`;
  }).filter(Boolean).join('');
}

// ------------------------------------------------------------------ janela de detalhes do item
let modalEl = null;

function ensureModal() {
  if (modalEl) return modalEl;
  modalEl = document.createElement('div');
  modalEl.className = 'item-modal';
  modalEl.hidden = true;
  modalEl.innerHTML = `
    <section class="item-modal-dialog" role="dialog" aria-modal="true" aria-labelledby="itemModalTitle">
      <button type="button" class="item-modal-close" aria-label="${esc(t('common.close'))}">&times;</button>
      <div class="item-modal-body"></div>
    </section>`;
  document.body.appendChild(modalEl);
  const close = () => { modalEl.hidden = true; };
  modalEl.addEventListener('click', (e) => {
    if (e.target === modalEl || e.target.closest('.item-modal-close')) close();
    const link = e.target.closest('[data-item-link]');
    if (link) {
      e.preventDefault();
      openItemModal(link.dataset.itemLink);
      return;
    }
    if (e.target.closest('a[href^="#"]')) close();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modalEl && !modalEl.hidden) close();
  });
  window.addEventListener('hashchange', close);
  return modalEl;
}

export async function openItemModal(id) {
  const el = ensureModal();
  const body = el.querySelector('.item-modal-body');
  body.innerHTML = `<p class="item-modal-loading">${esc(t('site.loading'))}</p>`;
  el.hidden = false;
  const [items, meta, recipes, benches, weapons, sets, creatures, foods, scrap, resData] = await Promise.all([
    loadIndex('items'), loadData('meta'), loadData('recipes'), loadData('benches'),
    loadIndex('weapons').catch(() => new Map()), loadData('armor-sets').catch(() => []), loadData('creatures').catch(() => []),
    loadIndex('foods').catch(() => new Map()),
    loadData('scrap').catch(() => ({})), loadData('resources').catch(() => ({ list: [] }))
  ]);
  const it = items.get(String(id));
  if (!it) {
    body.innerHTML = `<p>${esc(t('items.none'))}</p>`;
    return;
  }
  const own = recipes.filter((r) => r.item === it.id);
  const usedIn = [...new Set(recipes.filter((r) => r.ing.some((g) => g.ids.includes(it.id))).map((r) => r.item))];
  const USED_FOLD = 12;
  const usedShown = usedIn.length > USED_FOLD + 1 ? USED_FOLD : usedIn.length;
  const w = weapons.get(it.id);
  const set = sets.find((s) => s.pieces.some((p) => p.id === it.id));
  const piece = set?.pieces.find((p) => p.id === it.id);
  const harvest = creatures.filter((c) => c.harvest?.some((h) => h.id === it.id) && c.variant === 'normal');
  const facts = [
    it.tier != null ? `<span>${esc(t('common.tier'))} <strong>${esc(it.tier)}</strong></span>` : '',
    it.quality ? `<span><strong>${esc(t('common.quality'))}</strong></span>` : '',
    it.stack ? `<span>${esc(t('common.stack'))} <strong>${esc(it.stack)}</strong></span>` : '',
    it.value ? `<span>${esc(t('common.value'))} <strong>${esc(fmtNum(it.value, 0))}</strong></span>` : ''
  ].join('');
  const ammo = w?.ammo?.length ? `<h3>${esc(t('items.ammo'))}</h3><ul class="stat-list">${w.ammo.map((a) => `<li class="stat-line"><span class="stat-label">${ingredientChip(items, a.id, 0)}</span><span class="stat-value">${esc(qualityRange(a.dmg))}</span></li>`).join('')}</ul>` : '';
  const statsBlock = w ? statRows(w.stats) : piece ? statRows(piece.stats) : '';
  body.innerHTML = `
    <header class="item-modal-header">
      ${iconImg(it, 'item-modal-icon')}
      <div>
        <h2 id="itemModalTitle">${esc(pick(it, 'name'))}</h2>
        <span class="item-modal-cat">${esc(categoryLabel(meta, it.cat))}</span>
        <div class="item-modal-facts">${facts}</div>
        ${copyLinkButton(`#itens?item=${encodeURIComponent(it.id)}`, 'item-modal-copy')}
      </div>
    </header>
    ${pick(it, 'desc') ? `<p class="item-modal-desc">${escLines(pick(it, 'desc'))}</p>` : ''}
    ${statsBlock ? `<h3>${esc(t('common.stats'))} <small class="q-note">${esc(t('common.q1q6'))}</small></h3>${statsBlock}` : ''}
    ${consumeBlock(foods.get(it.id))}
    ${ammo}
    ${it.compat?.length ? `<h3>${esc(t('items.installs'))} (${it.compat.length})</h3><div class="used-in">${it.compat.slice(0, 12).map((cid) => ingredientChip(items, cid, 0)).join('')}</div>
      ${it.compat.length > 12 ? moreBlock(`<div class="used-in">${it.compat.slice(12).map((cid) => ingredientChip(items, cid, 0)).join('')}</div>`) : ''}
      ${weapons.has(it.compat[0]) ? `<p><a class="item-modal-link" href="#bancada-armas?w=${encodeURIComponent(it.compat.find((c) => weapons.has(c)))}&m=${encodeURIComponent(it.id)}">${esc(t('gs.tryMod'))}</a></p>` : ''}` : ''}
    ${set ? `<h3>${esc(t('items.setBonus'))}</h3><p><a href="#armaduras?q=${encodeURIComponent(pick(set, 'name'))}" class="item-modal-link">${esc(pick(set, 'name'))}</a></p>` : ''}
    ${it.unlockedBy?.length && unlockLinks(meta, items, it.unlockedBy) ? `<h3>${esc(t('items.unlockedBy'))}</h3><div class="used-in">${unlockLinks(meta, items, it.unlockedBy)}</div>` : ''}
    ${own.length ? `<h3>${esc(t('items.howToCraft'))}</h3>${own.map((r) => recipeBlock(r, items, benches)).join('')}
      <p><a class="item-modal-link" href="#bancada?item=${encodeURIComponent(it.id)}">${esc(t('items.seeTree'))}</a></p>` : ''}
    ${scrap[it.id] ? `<h3>${esc(t('scrap.title'))}</h3><div class="used-in">${ingredientChip(items, scrap[it.id][0], scrap[it.id][1])}</div><p class="q-note">${esc(t('scrap.note'))}</p>` : ''}
    ${resData.list?.some((r) => r.id === it.id) ? `<p><a class="item-modal-link" href="#recursos?r=${encodeURIComponent(it.id)}">${esc(t('items.whereRes'))}</a></p>` : ''}
    ${resData.list?.find((r) => r.id === it.id)?.salvage ? `<p><a class="item-modal-link" href="#sucatear?r=${encodeURIComponent(it.id)}">${esc(t('items.fromObjects'))}</a></p>` : ''}
    <p><a class="item-modal-link" href="#mapa?loot=${encodeURIComponent(it.id)}">${esc(t('items.findOnMap'))}</a></p>
    ${harvest.length ? `<h3>${esc(t('items.harvestFrom'))}</h3><div class="used-in">${harvest.map((c) => `<a class="bench-chip unlock-chip" href="#${c.kind === 'zombie' ? 'zumbis' : 'animais'}?q=${encodeURIComponent(pick(c, 'name'))}">${esc(pick(c, 'name'))} ×${esc(c.harvest.find((h) => h.id === it.id).n)}</a>`).join('')}</div>` : ''}
    ${usedIn.length ? `<h3>${esc(t('items.usedIn'))}</h3><div class="used-in">${usedIn.slice(0, usedShown).map((rid) => ingredientChip(items, rid, 0)).join('')}</div>
      ${usedIn.length > usedShown ? moreBlock(`<div class="used-in">${usedIn.slice(usedShown).map((rid) => ingredientChip(items, rid, 0)).join('')}</div>`) : ''}` : ''}
  `;
  el.querySelector('.item-modal-close').setAttribute('aria-label', t('common.close'));
}

window.openItemModal = openItemModal;
