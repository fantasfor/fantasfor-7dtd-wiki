// Tier List do 7 Days: Armas, Armaduras, Perks e Mods em níveis A–E.
// - "Minha tier list": arrastar os ícones para as linhas (ou tocar no ícone e depois na linha); fica no navegador
//   (localStorage 7dtd-tier-v1) e acompanha a conta (cloud.js).
// - Publicar: Firestore 7dtd_tierlists/{uid_categoria} (uma por categoria; publicar de novo atualiza).
// - Comunidade: cards, janela com os ícones e a dica decorada, estrelas, comentários, resposta do autor e datas.
import { t } from '../i18n.js';
import { esc, normalize } from '../data.js';
import { loadFirebase, getUser, onUser, requireUser, publicName, COLL, copyText } from '../cloud.js';
import { summarize } from '../ratings.js';
import { bindReviews, score, docTime, bindModal } from '../social.js';
import { bindInfoTip, hideInfoTip } from '../info-tip.js';
import {
  RANKS, RANK_NAMES, CATEGORIES, CATEGORY_LABEL, loadTierCatalog, tierTile, rankHead, tierCardHtml, tierViewerHtml, tierLink
} from '../tier-shared.js';

const KEY = '7dtd-tier-v1'; // { armas: { id: 'A' }, armaduras: {...}, perks: {...}, mods: {...} }

function readPlacements() {
  let v = {};
  try { v = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { v = {}; }
  const out = {};
  CATEGORIES.forEach((c) => { out[c] = v[c] && typeof v[c] === 'object' && !Array.isArray(v[c]) ? v[c] : {}; });
  return out;
}
const writePlacements = (p) => { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch (e) { /* ignora */ } };

export async function initTierListPage(root, params) {
  const $ = (s) => root.querySelector(s);
  const board = $('#tier-list-board');
  const pool = $('#tier-pool');
  const poolSearch = $('#tier-pool-search');
  const catButtons = [...root.querySelectorAll('.tier-category')];
  const tabButtons = [...root.querySelectorAll('.tier-tab')];
  const mine = $('#tier-mine');
  const community = $('#tier-community');
  const grid = $('#tier-community-grid');
  const viewer = $('#tier-viewer');
  const viewerBody = $('#tier-viewer-body');
  const pubForm = $('#tier-publish');
  const pubTitle = $('#tier-publish-title');
  const pubNote = $('#tier-publish-note');
  const pubStatus = $('#tier-publish-status');
  const cSearch = $('#tier-community-search');
  const cSort = $('#tier-community-sort');

  let category = 'armas';
  let view = 'mine';
  let selected = null;
  let placements = readPlacements();

  let tc;
  try {
    tc = await loadTierCatalog();
  } catch (e) {
    board.innerHTML = `<p class="tier-muted">${esc(t('common.errorLoading', { msg: e.message }))}</p>`;
    return;
  }
  const { catalogs, catalogIdx, idsOf, tipInfo } = tc;
  bindInfoTip(root, tipInfo);

  // ---------------------------------------------------------------- minha tier list
  const tile = (entry) => tierTile(entry, category, { draggable: true, selected: selected === entry.id });

  function renderMine() {
    const list = catalogs[category];
    const place = placements[category];
    const q = normalize(poolSearch.value.trim());
    const free = list.filter((e) => !place[e.id] && (!q || normalize(e.name).includes(q)));
    pool.innerHTML = `<h2>${esc(t(`tier.pool.${category}`))} <span class="tier-muted">(${free.length})</span></h2>
      <p class="tier-muted tier-pool-hint">${esc(t('tier.poolHint'))}</p>
      <div class="tier-armor-grid" data-pool="1">${free.map(tile).join('')}</div>`;
    board.innerHTML = RANKS.map(({ name, color }) => `
      <section class="tier-row" data-rank="${name}" style="--tier-color:${color}">
        ${rankHead(name)}
        <div class="tier-content">${list.filter((e) => place[e.id] === name).map(tile).join('')}</div>
      </section>`).join('');
  }

  function place(id, rank) {
    if (rank) placements[category][id] = rank; else delete placements[category][id];
    writePlacements(placements);
    selected = null;
    renderMine();
  }

  const currentRanks = (cat = category) => {
    const out = Object.fromEntries(RANK_NAMES.map((r) => [r, []]));
    Object.entries(placements[cat]).forEach(([id, r]) => { if (out[r] && catalogIdx[cat].has(id)) out[r].push(id); });
    return out;
  };

  // ---------------------------------------------------------------- comunidade (Firebase)
  let communityDocs = [];
  let communityLoaded = false;
  let openDoc = null;

  async function fetchCommunity() {
    grid.innerHTML = `<p class="tier-muted">${esc(t('site.loading'))}</p>`;
    try {
      const fb = await loadFirebase();
      const { collection, query, orderBy, limit, getDocs } = fb.store;
      const snap = await getDocs(query(collection(fb.db, COLL.tierlists), orderBy('updatedAt', 'desc'), limit(200)));
      communityDocs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      communityLoaded = true;
      renderCommunity();
    } catch (e) {
      console.warn('tierlists', e);
      grid.innerHTML = `<p class="tier-muted">${esc(t('tier.communityError'))}</p>`;
    }
  }

  function renderCommunity() {
    if (!communityLoaded) return;
    const q = normalize(cSearch.value);
    const list = communityDocs
      .filter((d) => d.category === category)
      .filter((d) => !q || normalize(`${d.title} ${d.author} ${d.note || ''}`).includes(q))
      .map((d) => ({ d, r: summarize(d.ratings) }));
    const sort = cSort.value;
    list.sort((a, b) => {
      if (sort === 'recent') return docTime(b.d) - docTime(a.d);
      if (sort === 'votes') return b.r.count - a.r.count || b.r.avg - a.r.avg;
      return score(b.d) - score(a.d);
    });
    grid.innerHTML = list.length ? list.map(({ d }) => tierCardHtml(tc, d)).join('') : `<p class="tier-muted">${esc(t('tier.communityEmpty'))}</p>`;
  }

  function renderViewer() {
    if (!openDoc) { viewer.hidden = true; viewerBody.innerHTML = ''; return; }
    const u = getUser();
    viewerBody.innerHTML = tierViewerHtml(tc, openDoc, { own: Boolean(u && u.uid === openDoc.uid) });
    viewer.hidden = false;
  }
  const closeViewer = () => { openDoc = null; hideInfoTip(); renderViewer(); };
  bindModal(viewer, closeViewer);
  bindReviews(viewer, { coll: COLL.tierlists, getDoc: () => openDoc, onChange: () => { renderViewer(); renderCommunity(); } });

  function loadIntoMine(doc) {
    const cat = doc.category;
    placements[cat] = {};
    RANK_NAMES.forEach((r) => idsOf(cat, doc.ranks?.[r]).forEach((id) => { if (!placements[cat][id]) placements[cat][id] = r; }));
    writePlacements(placements);
  }
  function selectCategory(cat) {
    if (!CATEGORIES.includes(cat)) return;
    category = cat;
    catButtons.forEach((x) => { const on = x.dataset.category === cat; x.classList.toggle('is-active', on); x.setAttribute('aria-pressed', String(on)); });
  }
  function openViewer(id) {
    openDoc = communityDocs.find((d) => d.id === id) || null;
    renderViewer();
    viewer.querySelector('.tier-viewer-close')?.focus();
  }

  async function publish() {
    const ranks = currentRanks();
    if (!Object.values(ranks).some((x) => x.length)) { pubStatus.textContent = t('tier.publishEmpty'); return; }
    const title = pubTitle.value.trim().slice(0, 80);
    if (!title) { pubTitle.focus(); return; }
    const u = await requireUser();
    if (!u) return;
    pubStatus.textContent = t('account.syncing');
    try {
      const fb = await loadFirebase();
      const { doc, getDoc, setDoc, updateDoc, serverTimestamp } = fb.store;
      const ref = doc(fb.db, COLL.tierlists, `${u.uid}_${category}`);
      const fields = {
        uid: u.uid, author: publicName(u), photo: (u.photoURL || '').slice(0, 500), title,
        note: pubNote.value.trim().slice(0, 1000), category, ranks, updatedAt: serverTimestamp()
      };
      const snap = await getDoc(ref);
      if (snap.exists()) await updateDoc(ref, fields);
      else await setDoc(ref, { ...fields, createdAt: serverTimestamp(), ratings: {} });
      pubStatus.textContent = t('tier.published');
      communityLoaded = false;
    } catch (e) {
      console.warn('publish', e);
      pubStatus.textContent = t('tier.saveError');
    }
  }

  // preenche o formulário com a lista já publicada (se houver)
  async function fillPublishForm() {
    const u = getUser();
    pubStatus.textContent = '';
    if (!u) return;
    try {
      const fb = await loadFirebase();
      const snap = await fb.store.getDoc(fb.store.doc(fb.db, COLL.tierlists, `${u.uid}_${category}`));
      if (snap.exists()) {
        pubTitle.value = snap.data().title || '';
        pubNote.value = snap.data().note || '';
        pubStatus.textContent = t('tier.alreadyPublished');
      } else {
        pubTitle.value = '';
        pubNote.value = '';
      }
    } catch (e) { /* sem acesso: o envio mostra o erro */ }
  }

  // ---------------------------------------------------------------- navegação
  function render() {
    tabButtons.forEach((b) => b.setAttribute('aria-selected', String(b.dataset.view === view)));
    mine.hidden = view !== 'mine';
    community.hidden = view !== 'community';
    if (view === 'mine') renderMine();
    else if (!communityLoaded) fetchCommunity();
    else renderCommunity();
  }

  tabButtons.forEach((b) => b.addEventListener('click', () => { view = b.dataset.view; render(); }));
  catButtons.forEach((b) => b.addEventListener('click', () => {
    selectCategory(b.dataset.category);
    selected = null;
    poolSearch.value = '';
    render();
    fillPublishForm();
  }));
  poolSearch.addEventListener('input', renderMine);
  $('#tier-clear').addEventListener('click', () => {
    if (!Object.keys(placements[category]).length || !window.confirm(t('tier.clearConfirm'))) return;
    placements[category] = {};
    writePlacements(placements);
    renderMine();
  });
  cSearch.addEventListener('input', renderCommunity);
  cSort.addEventListener('change', renderCommunity);
  grid.addEventListener('click', (e) => {
    const c = e.target.closest('[data-doc]');
    if (c) openViewer(c.dataset.doc);
  });
  pubForm.addEventListener('submit', (e) => { e.preventDefault(); publish(); });

  viewer.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn || !openDoc) return;
    const act = btn.dataset.act;
    if (act === 'link') { copyText(tierLink(openDoc), btn); return; }
    if (act === 'copy') {
      const doc = openDoc;
      if (Object.keys(placements[doc.category]).length && !window.confirm(t('tier.openReplace', { cat: t(CATEGORY_LABEL[doc.category]) }))) return;
      loadIntoMine(doc);
      selectCategory(doc.category);
      closeViewer();
      view = 'mine';
      render();
      fillPublishForm();
      return;
    }
    if (act === 'delete' && window.confirm(t('tier.confirmDelete'))) {
      try {
        const fb = await loadFirebase();
        await fb.store.deleteDoc(fb.store.doc(fb.db, COLL.tierlists, openDoc.id));
        communityDocs = communityDocs.filter((d) => d.id !== openDoc.id);
        closeViewer();
        renderCommunity();
      } catch (err) {
        alert(t('tier.saveError'));
      }
    }
  });

  // minha tier list: toque para escolher e toque na linha para posicionar, ou arrastar
  mine.addEventListener('click', (e) => {
    const item = e.target.closest('[data-entry]');
    if (item) {
      const id = item.dataset.entry;
      if (placements[category][id]) { place(id, null); return; }
      selected = selected === id ? null : id;
      renderMine();
      return;
    }
    const row = e.target.closest('.tier-row');
    if (row && selected) place(selected, row.dataset.rank);
  });
  mine.addEventListener('dragstart', (e) => {
    const item = e.target.closest('[data-entry]');
    if (!item) return;
    hideInfoTip();
    e.dataTransfer.setData('text/plain', `${category}:${item.dataset.entry}`);
    e.dataTransfer.effectAllowed = 'move';
  });
  mine.addEventListener('dragover', (e) => {
    const target = e.target.closest('.tier-row, [data-pool]');
    if (!target) return;
    e.preventDefault();
    mine.querySelectorAll('.is-drop').forEach((x) => x.classList.remove('is-drop'));
    target.classList.add('is-drop');
  });
  mine.addEventListener('dragleave', (e) => { e.target.closest?.('.tier-row, [data-pool]')?.classList.remove('is-drop'); });
  mine.addEventListener('drop', (e) => {
    const target = e.target.closest('.tier-row, [data-pool]');
    mine.querySelectorAll('.is-drop').forEach((x) => x.classList.remove('is-drop'));
    if (!target) return;
    e.preventDefault();
    const [cat, id] = e.dataTransfer.getData('text/plain').split(/:(.*)/s);
    if (cat !== category || !catalogIdx[cat]?.has(id)) return;
    place(id, target.dataset.rank || null);
  });

  const unsub = onUser(() => {
    if (!root.isConnected) { unsub(); return; }
    fillPublishForm();
    if (openDoc) renderViewer();
  });
  const onSynced = () => { if (!root.isConnected) { window.removeEventListener('cloud-synced', onSynced); return; } placements = readPlacements(); if (view === 'mine') renderMine(); };
  window.addEventListener('cloud-synced', onSynced);

  // link direto para uma lista da comunidade: #tier-list?lista=ID (usado também pela página Comunidade)
  const linked = params?.get?.('lista');
  if (linked) {
    view = 'community';
    selectCategory(linked.split('_').pop());
    render();
    await fetchCommunity();
    if (!communityDocs.some((d) => d.id === linked)) {
      try {
        const fb = await loadFirebase();
        const snap = await fb.store.getDoc(fb.store.doc(fb.db, COLL.tierlists, linked));
        if (snap.exists()) communityDocs.push({ id: snap.id, ...snap.data() });
      } catch (e) { /* lista apagada */ }
    }
    openViewer(linked);
    return;
  }
  render();
}
