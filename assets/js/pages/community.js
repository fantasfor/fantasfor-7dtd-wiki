// Página Comunidade (#comunidade, ?tipo=build|tier|server, ?abrir=coleção/id): junta num só lugar o que os
// jogadores publicam no site (builds do Builder Maker, tier lists e servidores), com filtro por tipo, ordem, busca,
// estrelas, comentários, resposta do autor e datas (social.js). Cada publicação continua na sua coleção e na sua
// página; aqui só lemos, avaliamos e (o autor) apagamos.
import { t } from '../i18n.js';
import { esc, escLines, normalize } from '../data.js';
import { loadFirebase, onUser, getUser, COLL, copyText } from '../cloud.js';
import { summarize, starsDisplay } from '../ratings.js';
import { reviewsHtml, bindReviews, cardStats, commentCount, score, docTime, dateLine, bindModal, shareButton } from '../social.js';
import { buildPreview, loadBuildCatalog, buildTipResolver, buildOpenLink, deleteBuildDoc } from './builds-community.js';
import { bindInfoTip, hideInfoTip } from '../info-tip.js';
import { loadTierCatalog, tierCardHtml, tierViewerHtml, tierLink, CATEGORY_LABEL } from '../tier-shared.js';

const ACTIVE_DAYS = 60; // mesmo prazo da página de servidores
const TYPES = {
  build: { coll: COLL.builds, label: 'cm.build' },
  tier: { coll: COLL.tierlists, label: 'cm.tier' },
  server: { coll: COLL.servers, label: 'cm.server' }
};

function normalizeDoc(type, d) {
  const base = { type, coll: TYPES[type].coll, id: d.id, doc: d, key: `${TYPES[type].coll}/${d.id}` };
  if (type === 'server') {
    return { ...base, title: d.name, author: d.author, photo: '', text: d.desc || '', time: docTime(d, 'createdAt'),
      link: `#servidores?id=${encodeURIComponent(d.id)}`, openLabel: 'cm.openServer' };
  }
  if (type === 'tier') {
    return { ...base, title: d.title, author: d.author, photo: d.photo, text: d.note || '', time: docTime(d),
      link: `#tier-list?lista=${encodeURIComponent(d.id)}`, openLabel: 'cm.openTier' };
  }
  return { ...base, title: d.title, author: d.author, photo: d.photo, text: d.note || '', time: docTime(d),
    link: buildOpenLink(d), openLabel: 'cm.openBuild' };
}

export async function initCommunityPage(root, params) {
  const grid = root.querySelector('#cm-grid');
  const typeBtns = [...root.querySelectorAll('.cm-types [data-type]')];
  const search = root.querySelector('#cm-search');
  const sortSel = root.querySelector('#cm-sort');
  const mineChk = root.querySelector('#cm-mine');
  const viewer = root.querySelector('#cm-viewer');
  const body = root.querySelector('#cm-viewer-body');
  let items = [];
  let type = ['build', 'tier', 'server'].includes(params?.get('tipo')) ? params.get('tipo') : '';
  let open = null;
  let cat = null;
  let tc = null;

  async function load() {
    try {
      const fb = await loadFirebase();
      const { collection, query, orderBy, limit, getDocs } = fb.store;
      const get = (q, name) => getDocs(q).then((s) => s.docs.map((d) => ({ id: d.id, ...d.data() })))
        .catch((e) => { console.warn('comunidade', name, e); return []; });
      const [builds, tiers, servers] = await Promise.all([
        get(query(collection(fb.db, COLL.builds), orderBy('updatedAt', 'desc'), limit(200)), 'builds'),
        get(query(collection(fb.db, COLL.tierlists), orderBy('updatedAt', 'desc'), limit(200)), 'tierlists'),
        get(collection(fb.db, COLL.servers), 'servers')
      ]);
      const activeSince = Date.now() - ACTIVE_DAYS * 24 * 3600 * 1000;
      [cat, tc] = await Promise.all([
        builds.length ? loadBuildCatalog().catch(() => null) : null,
        tiers.length ? loadTierCatalog().catch(() => null) : null
      ]);
      items = [
        ...builds.map((d) => normalizeDoc('build', d)),
        ...tiers.map((d) => normalizeDoc('tier', d)),
        ...servers.filter((d) => docTime(d) > activeSince).map((d) => normalizeDoc('server', d))
      ];
      render();
      const linked = params?.get('abrir');
      if (linked) openItem(linked);
    } catch (e) {
      console.warn('comunidade', e);
      grid.innerHTML = `<p class="tier-muted">${esc(t('cm.loadError'))}</p>`;
    }
  }

  // ---------------------------------------------------------------- lista
  function preview(it) {
    const d = it.doc;
    if (it.type === 'build') return cat ? buildPreview(cat, d.code) : '';
    if (it.type === 'tier') {
      const n = Object.values(d.ranks || {}).reduce((a, x) => a + (Array.isArray(x) ? x.length : 0), 0);
      return `<span class="bc-mini"><span class="bc-mini-chips"><span class="srv-chip">${esc(t(CATEGORY_LABEL[d.category] || 'tier.title'))}</span><span class="srv-chip">${esc(t('cm.entriesN', { n }))}</span></span></span>`;
    }
    return `<span class="bc-mini"><span class="bc-mini-chips">
      <span class="srv-mode srv-mode-${esc(d.mode)}">${esc(t(`srv.modeName.${d.mode}`))}</span>
      <span class="srv-chip">${esc(t(`srv.reg.${d.region}`))}</span>
      ${d.world ? `<span class="srv-chip">${esc(t(`srv.world.${d.world}`))}</span>` : ''}
      ${d.lang ? `<span class="srv-chip">${esc(d.lang)}</span>` : ''}
    </span></span>`;
  }

  function card(it) {
    const d = it.doc;
    if (it.type === 'tier' && tc) return tierCardHtml(tc, d, { attrs: `data-open="${esc(it.key)}"` });
    const img = it.type === 'server' ? (d.icon ? `<img class="cm-card-icon" src="${esc(d.icon)}" alt="" loading="lazy" />` : '')
      : (it.photo ? `<img src="${esc(it.photo)}" alt="" referrerpolicy="no-referrer" />` : '');
    return `<article class="tier-card cm-card cm-card-${it.type}" data-open="${esc(it.key)}" tabindex="0" aria-label="${esc(it.title)}">
      <span class="tier-card-head">
        <span class="cm-type cm-type-${it.type}">${esc(t(TYPES[it.type].label))}</span>
        <span class="social-card-stats">${cardStats(d)}</span>
      </span>
      <strong class="tier-card-title">${esc(it.title)}</strong>
      <span class="tier-card-meta">${img}${esc(it.author || t('account.anonymous'))}</span>
      ${dateLine(d)}
      ${preview(it)}
      ${it.text ? `<span class="tier-card-note">${esc(it.text)}</span>` : ''}
    </article>`;
  }

  function render() {
    const counts = { '': items.length };
    items.forEach((it) => { counts[it.type] = (counts[it.type] || 0) + 1; });
    root.querySelectorAll('[data-n]').forEach((s) => { s.textContent = `(${counts[s.dataset.n] || 0})`; });
    typeBtns.forEach((b) => { const on = b.dataset.type === type; b.classList.toggle('is-active', on); b.setAttribute('aria-pressed', String(on)); });
    const q = normalize(search.value);
    const u = getUser();
    const list = items.filter((it) => (!type || it.type === type)
      && (!mineChk.checked || (u && it.doc.uid === u.uid))
      && (!q || normalize(`${it.title} ${it.author} ${it.text}`).includes(q)));
    const sort = sortSel.value;
    list.sort((a, b) => {
      if (sort === 'recent') return b.time - a.time;
      if (sort === 'comments') return commentCount(b.doc) - commentCount(a.doc) || b.time - a.time;
      if (sort === 'votes') return summarize(b.doc.ratings).count - summarize(a.doc.ratings).count || score(b.doc) - score(a.doc);
      return score(b.doc) - score(a.doc) || b.time - a.time;
    });
    grid.innerHTML = list.length ? list.map(card).join('') : `<p class="tier-muted">${esc(t('cm.empty'))}</p>`;
  }

  // ---------------------------------------------------------------- janela
  function renderViewer() {
    if (!open) { viewer.hidden = true; body.innerHTML = ''; return; }
    const it = open;
    const d = it.doc;
    const u = getUser();
    const own = Boolean(u && u.uid === d.uid);
    if (it.type === 'tier' && tc) {
      body.innerHTML = tierViewerHtml(tc, d, { own, titleId: 'cm-viewer-title' });
      viewer.hidden = false;
      return;
    }
    const r = summarize(d.ratings);
    const isBuild = it.type === 'build';
    body.innerHTML = `
      <header class="tier-viewer-head">
        <span class="tier-list-eyebrow">${esc(t(TYPES[it.type].label))}</span>
        <h2 id="cm-viewer-title">${esc(it.title)}</h2>
        <p class="tier-card-meta">${it.photo ? `<img src="${esc(it.photo)}" alt="" referrerpolicy="no-referrer" />` : ''}${esc(it.author || t('account.anonymous'))}</p>
        ${dateLine(d, { tag: 'p' })}
        ${starsDisplay(r.avg, r.count)}
      </header>
      ${it.text ? `<div class="tier-note">${isBuild ? `<strong>${esc(t('tier.authorNote'))}</strong>` : ''}<p>${escLines(it.text)}</p></div>` : ''}
      ${isBuild && cat ? buildPreview(cat, d.code, { full: true }) : preview(it)}
      <div class="tier-viewer-actions">
        <a class="tier-btn primary" href="${esc(it.link)}" data-follow>${esc(t(it.openLabel))}</a>
        <button type="button" class="tier-btn" data-act="link">${esc(t('social.copyLink'))}</button>
        ${isBuild ? shareButton(d, `${location.origin}${location.pathname}#comunidade?abrir=${encodeURIComponent(it.key)}`) : ''}
        ${own && isBuild ? `<button type="button" class="tier-btn danger" data-act="delete">${esc(t('tier.delete'))}</button>` : ''}
      </div>
      ${reviewsHtml(d, isBuild
        ? { title: t('bc.rateTitle'), ownText: t('bc.ownBuild'), placeholder: t('bc.commentPh') }
        : { title: t('srv.rateTitle'), ownText: t('srv.ownServer'), placeholder: t('srv.commentPlaceholder') })}`;
    viewer.hidden = false;
  }
  function openItem(key) {
    open = items.find((it) => it.key === key) || null;
    renderViewer();
    viewer.querySelector('.tier-viewer-close')?.focus();
  }
  const closeViewer = () => { open = null; hideInfoTip(); renderViewer(); };
  bindModal(viewer, closeViewer);
  // dica decorada nos ícones (tier list: catálogo da tier list; build: itens, atributos e perks)
  bindInfoTip(viewer, (kind, id, el) => {
    if (tc && tc.catalogIdx[kind]) return tc.tipInfo(kind, id);
    return cat ? buildTipResolver(cat)(kind, id, el) : null;
  });
  bindReviews(viewer, {
    coll: () => open?.coll || COLL.builds,
    getDoc: () => open?.doc,
    // servidores: toda edição do dono também confirma que está ativo (exigido pelas regras)
    ownerExtra: (fb) => (open?.type === 'server' ? { updatedAt: fb.store.serverTimestamp() } : {}),
    onChange: () => { renderViewer(); render(); }
  });

  viewer.addEventListener('click', async (e) => {
    if (e.target.closest('[data-follow]')) { open = null; hideInfoTip(); return; }
    const btn = e.target.closest('[data-act]');
    if (!btn || !open) return;
    const act = btn.dataset.act;
    const d = open.doc;
    if (act === 'link') {
      copyText(open.type === 'tier' ? tierLink(d) : `${location.origin}${location.pathname}#comunidade?abrir=${encodeURIComponent(open.key)}`, btn);
      return;
    }
    if (act === 'copy' && open.type === 'tier') { hideInfoTip(); location.hash = `#tier-list?lista=${encodeURIComponent(d.id)}`; return; }
    if (act === 'delete' && window.confirm(t(open.type === 'tier' ? 'tier.confirmDelete' : 'bc.confirmDelete'))) {
      try {
        if (open.type === 'build') await deleteBuildDoc(d.id);
        else {
          const fb = await loadFirebase();
          await fb.store.deleteDoc(fb.store.doc(fb.db, open.coll, d.id));
        }
        items = items.filter((x) => x !== open);
        closeViewer();
        render();
      } catch (err) { alert(t('tier.saveError')); }
    }
  });
  grid.addEventListener('click', (e) => {
    const c = e.target.closest('[data-open]');
    if (c) openItem(c.dataset.open);
  });
  grid.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-open]')) { e.preventDefault(); openItem(e.target.dataset.open); }
  });
  typeBtns.forEach((b) => b.addEventListener('click', () => { type = b.dataset.type; render(); }));
  [search, sortSel, mineChk].forEach((x) => x.addEventListener('input', render));
  const unsub = onUser(() => {
    if (!root.isConnected) { unsub(); return; }
    if (items.length) render();
    if (open) renderViewer();
  });
  render();
  grid.innerHTML = `<p class="tier-muted">${esc(t('site.loading'))}</p>`;
  await load();
}
