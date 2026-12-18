// Mapa interativo da Navezgane: desenho do mundo (tools/build_map.py) com zoom (Leaflet),
// todos os POIs com nome oficial e dificuldade, filtros, busca e marcadores do jogador (salvos no navegador).
import { t, pick } from '../i18n.js';
import { esc, normalize, loadData, loadIndex, iconImg, fmtNum, openItemModal } from '../data.js';

const LEAFLET_JS = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js';
const LEAFLET_CSS = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css';
// tiles 256 px gerados por tools/build_map.py: zoom 5 = 1 metro por pixel, mundo de 6144 m num quadro de 8192
const TILES = 'assets/img/map/tiles/{z}/{x}/{y}.webp';
const STORAGE_KEY = '7dtd-map-markers';
const FILTER_KEY = '7dtd-map-filters';

// tipos de POI: cor e se começa ligado
// ícones: assets/img/ui/<nome>.webp, recortados do UIAtlas do jogo por tools/build_icons.py
const UI = (n) => `assets/img/ui/${n}.webp`;
const KINDS = {
  trader: { color: '#ecd760', on: true, icon: 'map_trader' },
  downtown: { color: '#e5484d', on: true, icon: 'map_city' },
  industrial: { color: '#c98a4b', on: true, icon: 'shape_factory' },
  commercial: { color: '#ff8a93', on: true, icon: 'shopping_cart' },
  residential: { color: '#d9d2c5', on: true, icon: 'map_house' },
  wild: { color: '#39d98a', on: true, icon: 'map_cabin' }
};
const TIERS = [0, 1, 2, 3, 4, 5];
const MY_CATS = {
  base: { color: '#e5484d', icon: 'map_bed' },
  loot: { color: '#ecd760', icon: 'loot_sack' },
  resource: { color: '#39d98a', icon: 'tree' },
  danger: { color: '#b974ff', icon: 'skull' },
  other: { color: '#f3efe8', icon: 'map_waypoint_set' }
};
const skulls = (n) => `<span class="map-skulls">${'<img src="assets/img/ui/skull.webp" alt="" />'.repeat(n)}</span>`;

let leafletPromise = null;
function loadLeaflet() {
  if (window.L?.map) return Promise.resolve(window.L);
  if (!leafletPromise) {
    leafletPromise = new Promise((resolve, reject) => {
      if (!document.querySelector(`link[href="${LEAFLET_CSS}"]`)) {
        const css = document.createElement('link');
        css.rel = 'stylesheet';
        css.href = LEAFLET_CSS;
        document.head.appendChild(css);
      }
      const s = document.createElement('script');
      s.src = LEAFLET_JS;
      s.onload = () => resolve(window.L);
      s.onerror = () => { leafletPromise = null; reject(new Error('Leaflet')); };
      document.head.appendChild(s);
    });
  }
  return leafletPromise;
}

const readJSON = (key, fallback) => {
  try { const v = JSON.parse(localStorage.getItem(key) || 'null'); return v ?? fallback; } catch (e) { return fallback; }
};
const writeJSON = (key, v) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* ignora */ } };

// coordenadas como o jogo mostra: "1234 N, 567 L"
export function gameCoords(x, z) {
  const ns = `${Math.abs(Math.round(z))} ${z >= 0 ? t('map.n') : t('map.s')}`;
  const ew = `${Math.abs(Math.round(x))} ${x >= 0 ? t('map.e') : t('map.w')}`;
  return `${ns}, ${ew}`;
}

export async function initMapPage(root, params) {
  const canvas = root.querySelector('#map-canvas');
  const search = root.querySelector('#map-search');
  const results = root.querySelector('#map-results');
  const kindsEl = root.querySelector('#map-kinds');
  const tiersEl = root.querySelector('#map-tiers');
  const addBtn = root.querySelector('#map-add');
  const hint = root.querySelector('#map-hint');
  const listEl = root.querySelector('#map-markers');
  const coordsEl = root.querySelector('#map-coords');
  const dialog = root.querySelector('#map-dialog');

  let L; let data;
  try {
    [L, data] = await Promise.all([loadLeaflet(), loadData('map-pois')]);
  } catch (e) {
    canvas.innerHTML = `<div class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</div>`;
    return;
  }
  const HALF = data.world / 2;
  // unidade do mapa = 1 metro (lat = norte, lng = leste, com 0,0 no canto sudoeste do mundo)
  const toLatLng = (x, z) => [z + HALF, x + HALF];
  const toWorld = (ll) => ({ x: ll.lng - HALF, z: ll.lat - HALF });
  const crs = L.extend({}, L.CRS.Simple, { transformation: new L.Transformation(1 / 32, 0, -1 / 32, 256) });

  const bounds = [[0, 0], [data.world, data.world]];
  const map = L.map(canvas, {
    crs, minZoom: 0, maxZoom: 7, zoomSnap: 0.25, attributionControl: false,
    maxBounds: [[-600, -600], [data.world + 600, data.world + 600]]
  });
  L.tileLayer(TILES, { minZoom: 0, maxZoom: 7, maxNativeZoom: 5, tileSize: 256, noWrap: true, bounds, keepBuffer: 4 }).addTo(map);
  map.fitBounds(bounds);
  // nome das cidades (das quadras do prefabs.xml)
  const townLayer = L.layerGroup().addTo(map);
  const townNames = (data.towns || []).map((tw) => tw.name_en);
  (data.towns || []).filter((tw) => !townNames.some((o) => o !== tw.name_en && tw.name_en.startsWith(`${o} `))).forEach((tw) => L.marker(toLatLng(tw.x, tw.z), {
    icon: L.divIcon({ className: 'map-town', html: `<span>${esc(pick(tw, 'name'))}</span>`, iconSize: [160, 24], iconAnchor: [80, 12] }),
    interactive: false, zIndexOffset: 2000
  }).addTo(townLayer));
  root._map = map;

  // ---------------------------------------------------------------- POIs
  const saved = readJSON(FILTER_KEY, {});
  const kindOn = Object.fromEntries(Object.entries(KINDS).map(([k, v]) => [k, saved.kinds?.[k] ?? v.on]));
  const tierOn = Object.fromEntries(TIERS.map((n) => [n, saved.tiers?.[n] ?? true]));
  const saveFilters = () => writeJSON(FILTER_KEY, { kinds: kindOn, tiers: tierOn });

  const layer = L.layerGroup().addTo(map);
  // marcador com o ícone do jogo dentro de um círculo na cor do tipo; tamanho cresce com a dificuldade
  const poiIcon = (p, size) => L.divIcon({
    className: `poi-ico${p.k === 'trader' ? ' is-trader' : ''}`,
    html: `<span style="--c:${KINDS[p.k].color}"><img src="${UI(KINDS[p.k].icon)}" alt="" style="width:${Math.round(size * 0.6)}px;height:${Math.round(size * 0.6)}px" /></span>`,
    iconSize: [size, size], iconAnchor: [size / 2, size / 2]
  });
  // afastado, os marcadores encolhem para não cobrir o mapa
  const zoomFactor = () => { const z = map.getZoom(); return z < 1.5 ? 0.5 : z < 2.5 ? 0.62 : z < 3.5 ? 0.8 : 1; };
  const baseSize = (p) => Math.round((p.k === 'trader' ? 32 : 18 + p.t * 2) * (p.k === 'trader' ? Math.max(0.7, zoomFactor()) : zoomFactor()));

  // detalhes (zumbis, containers, chances de loot, foto) carregam só quando a pessoa abre um local
  // map-poi/p0..p15.json + loot.json (tools/split_data.py): o clique num POI baixa só o pedaço dele;
  // a busca de item junta todos. Sem os pedaços, usa o map-poi-details.json inteiro.
  const POI_CHUNKS = 16;
  const poiChunk = (id) => [...id].reduce((s, ch) => s + ch.charCodeAt(0), 0) % POI_CHUNKS;
  const chunkP = {};
  const loadChunk = (i) => (chunkP[i] ??= loadData(`map-poi/p${i}`));
  let detailsP = null;
  const loadAllDetails = () => Promise.all([loadData('map-poi/loot'), ...Array.from({ length: POI_CHUNKS }, (_, i) => loadChunk(i))])
    .then(([l, ...parts]) => ({ stage: l.stage, loot: l.loot, prefabs: Object.assign({}, ...parts.map((x) => x.prefabs)) }))
    .catch(() => loadData('map-poi-details'));
  const loadDetails = () => (detailsP ??= Promise.all([loadAllDetails(), loadIndex('items')]));
  const loadOneDetail = (id) => (detailsP || Promise.all([
    Promise.all([loadData('map-poi/loot'), loadChunk(poiChunk(id))]).then(([l, c]) => ({ stage: l.stage, loot: l.loot, prefabs: c.prefabs }))
      .catch(() => loadData('map-poi-details')),
    loadIndex('items')]));
  const headHtml = (p, d) => `
    ${d?.img ? `<img class="poi-photo" src="${esc(d.img)}" alt="" loading="lazy" />` : ''}
    <strong class="map-popup-title">${esc(pick(p, 'name'))}</strong>
    <p class="map-popup-cat"><span class="map-dot" style="background:${KINDS[p.k].color}"></span> ${esc(t(`map.kind.${p.k}`))}
      ${p.k !== 'trader' ? ` · ${esc(t('map.tierN', { n: p.t }))} ${skulls(p.t)}` : ''}</p>
    <p class="map-popup-coords">${esc(gameCoords(p.x, p.z))}</p>`;
  const lootRows = (rows, items) => rows.map(([id, pct]) => `<li><a href="#" data-item-link="${esc(id)}">${iconImg(items.get(id), 'ing-icon')}<span>${esc(pick(items.get(id), 'name') || id)}</span></a><b>${esc(fmtNum(pct, pct < 1 ? 1 : 0))}%</b></li>`).join('');
  function detailsHtml(p, d, all, items) {
    if (!d) return `<p class="map-hint">${esc(t('map.noDetails'))}</p>`;
    const z = d.z;
    const zombies = z.vol ? `<div class="poi-sec"><h4><img class="poi-h-ico" src="${UI('zombie')}" alt="" />${esc(t('map.zombies'))}</h4>
      <p class="poi-big">${esc(z.min === z.max ? z.max : `${z.min}–${z.max}`)} <small>${esc(t('map.zombieGroups', { n: z.vol }))}</small>${z.boss ? ` <span class="poi-boss">${esc(t('map.boss'))}</span>` : ''}</p>
      ${z.g.length ? `<ul class="poi-groups">${z.g.map(([en, pt, n]) => `<li><span>${esc(pick({ name_pt: pt, name_en: en }, 'name'))}</span><b>${esc(n)}</b></li>`).join('')}</ul>` : ''}</div>`
      : `<div class="poi-sec"><h4>${esc(t('map.zombies'))}</h4><p class="poi-big">0</p></div>`;
    const total = d.c.reduce((n, c) => n + c.n, 0);
    const loot = d.c.length ? `<div class="poi-sec"><h4><img class="poi-h-ico" src="${UI('loot_sack')}" alt="" />${esc(t('map.containers', { n: total }))}</h4>
      ${d.c.map((c) => {
        const tab = all.loot[c.l];
        return `<details class="poi-cont"><summary><span>${esc(pick({ name_pt: c.pt, name_en: c.en }, 'name'))}</span><b>×${esc(c.n)}</b>${c.brk ? `<small>${esc(t('map.breakFirst'))}</small>` : ''}</summary>
          ${tab?.items.length ? `<ul class="poi-loot">${lootRows(tab.items.slice(0, 15), items)}</ul>
          ${tab.items.length > 15 ? `<details class="poi-more"><summary>${esc(t('map.moreItems', { n: tab.items.length - 15 }))}</summary><ul class="poi-loot">${lootRows(tab.items.slice(15), items)}</ul></details>` : ''}` : `<p class="map-hint">${esc(t('map.noLoot'))}</p>`}
        </details>`;
      }).join('')}
      <p class="map-hint">${esc(t('map.lootNote', { n: all.stage }))}</p></div>` : '';
    return zombies + loot;
  }
  async function fillPopup(popup, p) {
    const [all, items] = await loadOneDetail(p.id);
    const d = all.prefabs[p.id];
    popup.setContent(`<div class="poi-pop">${headHtml(p, d)}${detailsHtml(p, d, all, items)}</div>`);
  }
  const markers = data.pois.map((p) => {
    const trader = p.k === 'trader';
    const m = L.marker(toLatLng(p.x, p.z), {
      icon: poiIcon(p, baseSize(p)), zIndexOffset: trader ? 1000 : p.t * 50, riseOnHover: true
    }).bindPopup(`<div class="poi-pop">${headHtml(p)}<p class="map-hint">${esc(t('site.loading'))}</p></div>`, { maxWidth: 380, minWidth: 280, maxHeight: 480, className: 'poi-popup' })
      .bindTooltip(() => esc(pick(p, 'name')), { direction: 'top', offset: [0, -baseSize(p) / 2] });
    m.on('popupopen', (e) => fillPopup(e.popup, p));
    m.poi = p;
    m.size = baseSize(p);
    return m;
  });
  const setSize = (m, size) => { if (m.size !== size) { m.size = size; m.setIcon(poiIcon(m.poi, size)); } };
  canvas.addEventListener('click', (e) => {
    const link = e.target.closest('[data-item-link]');
    if (link) { e.preventDefault(); openItemModal(link.dataset.itemLink); }
  });

  let lootScore = null;   // Procurar loot: prefab -> quantidade esperada do item por visita
  let poiSet = null;      // Mostrar no mapa (Sucatear o mapa): prefab -> quantos do objeto há nele
  // só tira/coloca o que mudou: assim um popup aberto não fecha quando o zoom muda o tamanho dos ícones
  function refresh() {
    markers.forEach((m) => {
      const p = m.poi;
      let show = kindOn[p.k] && (p.k === 'trader' || tierOn[p.t]);
      // filtro de construções: só os POIs da lista, mesmo com o tipo/dificuldade desligado
      if (poiSet) show = poiSet.has(p.id);
      if (lootScore) {
        const s = lootScore.get(p.id);
        if (!s) show = false;
        else setSize(m, Math.round(Math.min(40, 16 + Math.sqrt(s) * 8) * Math.max(0.6, zoomFactor())));
      } else setSize(m, baseSize(p));
      if (show && !layer.hasLayer(m)) layer.addLayer(m);
      if (!show && layer.hasLayer(m)) layer.removeLayer(m);
    });
  }

  const count = (k) => data.pois.filter((p) => p.k === k).length;
  kindsEl.innerHTML = Object.keys(KINDS).map((k) => `<button type="button" class="map-filter" style="--pin:${KINDS[k].color}" data-kind="${k}" aria-pressed="${kindOn[k]}"><span class="map-filter-ico" style="--c:${KINDS[k].color}"><img src="${UI(KINDS[k].icon)}" alt="" /></span>${esc(t(`map.kind.${k}`))} <small>${count(k)}</small></button>`).join('');
  tiersEl.innerHTML = TIERS.map((n) => `<button type="button" class="map-filter" style="--pin:#e5484d" data-tier="${n}" aria-pressed="${tierOn[n]}">${n === 0 ? esc(t('map.tier0')) : `${n} ${skulls(n)}`}</button>`).join('');
  kindsEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-kind]');
    if (!b) return;
    kindOn[b.dataset.kind] = !kindOn[b.dataset.kind];
    b.setAttribute('aria-pressed', kindOn[b.dataset.kind]);
    saveFilters(); refresh();
  });
  tiersEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tier]');
    if (!b) return;
    tierOn[b.dataset.tier] = !tierOn[b.dataset.tier];
    b.setAttribute('aria-pressed', tierOn[b.dataset.tier]);
    saveFilters(); refresh();
  });
  refresh();
  let lastFactor = zoomFactor();
  map.on('zoomend', () => { if (zoomFactor() !== lastFactor) { lastFactor = zoomFactor(); refresh(); } });

  // ---------------------------------------------------------------- busca única: locais e itens
  // locais: nome do POI (cada lugar no mapa); itens: tudo que aparece no loot dos containers -> mostra onde achar
  const hay = markers.map((m) => normalize(`${m.poi.name_pt} ${m.poi.name_en}`));
  const lootInfo = root.querySelector('#map-loot-info');
  let focused = false;
  function focusPoi(m) {
    focused = true;
    const p = m.poi;
    if (!kindOn[p.k]) { kindOn[p.k] = true; kindsEl.querySelector(`[data-kind="${p.k}"]`).setAttribute('aria-pressed', 'true'); }
    if (!tierOn[p.t]) { tierOn[p.t] = true; tiersEl.querySelector(`[data-tier="${p.t}"]`).setAttribute('aria-pressed', 'true'); }
    refresh();
    map.setView(m.getLatLng(), 4.5);
    m.openPopup();
  }
  let lootItems = null;
  async function lootCandidates() {
    if (lootItems) return lootItems;
    const [all, items] = await loadDetails();
    const ids = new Set(Object.values(all.loot).flatMap((tab) => tab.items.map(([id]) => id)));
    lootItems = [...ids].map((id) => items.get(id)).filter(Boolean).map((it) => ({ it, hay: normalize(`${it.name_pt} ${it.name_en}`) }));
    return lootItems;
  }
  const rank = (h, q) => (h.startsWith(q) ? 0 : 1);
  let searchToken = 0;
  async function renderResults() {
    const token = ++searchToken;
    const q = normalize(search.value.trim());
    if (q.length < 2) { results.hidden = true; results.innerHTML = ''; return; }
    const places = markers.map((m, i) => [m, i]).filter(([, i]) => hay[i].includes(q))
      .sort((x, y) => rank(hay[x[1]], q) - rank(hay[y[1]], q) || pick(x[0].poi, 'name').localeCompare(pick(y[0].poi, 'name'))).slice(0, 15);
    let found = [];
    try {
      found = (await lootCandidates()).filter((x) => x.hay.includes(q))
        .sort((x, y) => rank(x.hay, q) - rank(y.hay, q) || pick(x.it, 'name').localeCompare(pick(y.it, 'name'))).slice(0, 12);
    } catch (e) { found = []; }
    if (token !== searchToken) return;   // a pessoa já digitou outra coisa
    const placeHtml = places.map(([m, i]) => `<li><button type="button" class="map-marker-item" style="--pin:${KINDS[m.poi.k].color}" data-idx="${i}">
        <span class="map-res-ico" style="--c:${KINDS[m.poi.k].color}"><img src="${UI(KINDS[m.poi.k].icon)}" alt="" /></span>
        <span><strong>${esc(pick(m.poi, 'name'))}</strong><small>${esc(t(`map.kind.${m.poi.k}`))}${m.poi.k !== 'trader' ? ` · ${esc(t('map.tierN', { n: m.poi.t }))}` : ''} · ${esc(gameCoords(m.poi.x, m.poi.z))}</small></span></button></li>`).join('');
    const itemHtml = found.map(({ it }) => `<li><button type="button" class="map-marker-item loot-pick" data-loot="${esc(it.id)}">
        ${iconImg(it, 'ing-icon')}<span><strong>${esc(pick(it, 'name'))}</strong><small>${esc(t('map.whereFind'))}</small></span></button></li>`).join('');
    results.innerHTML = placeHtml || itemHtml ? `
      ${placeHtml ? `<h3 class="map-res-title">${esc(t('map.resPlaces'))} <small>${places.length}</small></h3><ul class="map-markers">${placeHtml}</ul>` : ''}
      ${itemHtml ? `<h3 class="map-res-title">${esc(t('map.resItems'))} <small>${found.length}</small></h3><ul class="map-markers">${itemHtml}</ul>` : ''}`
      : `<p class="map-hint">${esc(t('site.noResults'))}</p>`;
    results.hidden = false;
  }
  search.addEventListener('input', renderResults);
  search.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { const first = results.querySelector('[data-idx], [data-loot]'); if (first) first.click(); }
    if (e.key === 'Escape') { search.value = ''; results.hidden = true; }
  });
  results.addEventListener('click', (e) => {
    const b = e.target.closest('[data-idx]');
    if (b) { results.hidden = true; focusPoi(markers[Number(b.dataset.idx)]); return; }
    const l = e.target.closest('[data-loot]');
    if (l) { results.hidden = true; pickLoot(l.dataset.loot); }
  });

  // item escolhido: mostra só os locais onde ele pode aparecer (círculo maior = mais chance)
  async function pickLoot(id) {
    const [all, items] = await loadDetails();
    poiSet = null;
    search.value = pick(items.get(id), 'name');
    const chance = Object.fromEntries(Object.entries(all.loot).map(([k, tab]) => [k, (tab.items.find((r) => r[0] === id) || [0, 0])[1] / 100]));
    lootScore = new Map();
    Object.entries(all.prefabs).forEach(([pid, d]) => {
      const s = d.c.reduce((n, c) => n + c.n * (chance[c.l] || 0), 0);
      if (s > 0.001) lootScore.set(pid, s);
    });
    // fecha o local aberto e mostra o mapa inteiro (sem animação: um popup carregando não cancela o enquadramento)
    map.closePopup();
    map.stop();
    refresh();
    map.fitBounds(bounds, { animate: false });
    const best = markers.filter((m) => lootScore.has(m.poi.id) && kindOn[m.poi.k] && (m.poi.k === 'trader' || tierOn[m.poi.t]))
      .sort((a, b) => lootScore.get(b.poi.id) - lootScore.get(a.poi.id));
    lootInfo.innerHTML = `<div class="loot-head">${iconImg(items.get(id), 'ing-icon')}<strong>${esc(pick(items.get(id), 'name'))}</strong>
        <button type="button" class="map-marker-del" data-loot-clear aria-label="${esc(t('map.clear'))}" title="${esc(t('map.clear'))}">&times;</button></div>
      <p class="map-hint">${esc(t('map.lootFound', { n: best.length }))}</p>
      <ul class="map-markers">${best.slice(0, 20).map((m) => `<li><button type="button" class="map-marker-item" style="--pin:${KINDS[m.poi.k].color}" data-idx="${markers.indexOf(m)}">
        <strong>${esc(pick(m.poi, 'name'))}</strong><small>${esc(t('map.lootPerVisit', { n: fmtNum(lootScore.get(m.poi.id), 2) }))}</small></button></li>`).join('')}</ul>`;
  }
  // Sucatear o mapa -> "Mostrar no mapa": só os POIs onde aquele objeto aparece (assets/data/salvage-where.json).
  // POI da lista sem marcador no mapa não ganha posição inventada: aparece no aviso como "sem marcador".
  async function pickObject(id) {
    let where;
    try { where = await loadData('salvage-where'); } catch (e) { return; }
    const o = where.o[id];
    lootScore = null;
    map.closePopup();
    if (!o) { lootInfo.innerHTML = `<p class="map-hint">${esc(t('map.objNone'))}</p>`; return; }
    const [namePt, nameEn, list] = o;
    const name = pick({ name_pt: namePt, name_en: nameEn }, 'name');
    poiSet = new Map(list.map(([i, n]) => [where.pois[i], n]));
    const onMap = new Set(markers.map((m) => m.poi.id));
    const missing = [...poiSet.keys()].filter((pid) => !onMap.has(pid));
    map.stop();
    refresh();
    map.fitBounds(bounds, { animate: false });
    const shown = markers.filter((m) => poiSet.has(m.poi.id)).sort((a, b) => poiSet.get(b.poi.id) - poiSet.get(a.poi.id));
    lootInfo.innerHTML = `<div class="loot-head map-obj-head"><strong>${esc(name)}</strong>
        <button type="button" class="map-marker-del" data-loot-clear aria-label="${esc(t('map.clear'))}" title="${esc(t('map.clear'))}">&times;</button></div>
      <p class="map-hint map-obj-note">${esc(t('map.objFilter', { n: shown.length, name }))}</p>
      ${missing.length ? `<p class="map-hint">${esc(t('map.objMissing', { n: missing.length, list: missing.join(', ') }))}</p>` : ''}
      <button type="button" class="map-btn map-obj-clear" data-loot-clear>${esc(t('map.objClear'))}</button>
      <ul class="map-markers">${shown.slice(0, 20).map((m) => `<li><button type="button" class="map-marker-item" style="--pin:${KINDS[m.poi.k].color}" data-idx="${markers.indexOf(m)}">
        <strong>${esc(pick(m.poi, 'name'))}</strong><small>×${esc(poiSet.get(m.poi.id))} · ${esc(t(`map.kind.${m.poi.k}`))}</small></button></li>`).join('')}</ul>`;
  }
  lootInfo.addEventListener('click', (e) => {
    if (e.target.closest('[data-loot-clear]')) { lootScore = null; poiSet = null; lootInfo.innerHTML = ''; search.value = ''; refresh(); if (params.get('obj')) history.replaceState(null, '', '#mapa'); return; }
    const b = e.target.closest('[data-idx]');
    if (b) focusPoi(markers[Number(b.dataset.idx)]);
  });

  // ---------------------------------------------------------------- coordenadas do mouse
  map.on('mousemove', (e) => {
    const w = toWorld(e.latlng);
    coordsEl.textContent = Math.abs(w.x) <= HALF && Math.abs(w.z) <= HALF ? gameCoords(w.x, w.z) : '';
  });

  // ---------------------------------------------------------------- meus marcadores
  let mine = readJSON(STORAGE_KEY, []);
  if (!Array.isArray(mine)) mine = [];
  const myLayer = L.layerGroup().addTo(map);
  const catSel = dialog.querySelector('[name="cat"]');
  catSel.innerHTML = Object.keys(MY_CATS).map((c) => `<option value="${c}">${esc(t(`map.cat.${c}`))}</option>`).join('');
  const myCat = (c) => MY_CATS[c] || MY_CATS.other;
  const pinIcon = (c) => L.divIcon({
    className: 'poi-ico my-pin', html: `<span style="--c:${myCat(c).color}"><img src="${UI(myCat(c).icon)}" alt="" style="width:18px;height:18px" /></span>`,
    iconSize: [30, 30], iconAnchor: [15, 15]
  });

  function renderMine() {
    myLayer.clearLayers();
    mine.forEach((m) => {
      L.marker(toLatLng(m.x, m.z), { icon: pinIcon(m.cat) }).addTo(myLayer)
        .bindPopup(`<strong>${esc(m.name)}</strong><p class="map-popup-cat">${esc(t(`map.cat.${m.cat}`))}</p>${m.note ? `<p>${esc(m.note)}</p>` : ''}<p class="map-popup-coords">${esc(gameCoords(m.x, m.z))}</p>`);
    });
    listEl.innerHTML = mine.map((m, i) => `<li><button type="button" class="map-marker-item" style="--pin:${myCat(m.cat).color}" data-go="${i}">
      <strong>${esc(m.name)}</strong><small>${esc(gameCoords(m.x, m.z))}</small></button>
      <button type="button" class="map-marker-del" data-del="${i}" aria-label="${esc(t('map.delete'))}" title="${esc(t('map.delete'))}">&times;</button></li>`).join('');
  }
  renderMine();

  let adding = false;
  let pending = null;
  const setAdding = (on) => {
    adding = on;
    addBtn.setAttribute('aria-pressed', String(on));
    canvas.classList.toggle('is-adding', on);
    // a instrução fica no "?" ao lado de "Meus marcadores"; aqui só o aviso enquanto está adicionando
    hint.textContent = t('map.hintAdding');
    hint.hidden = !on;
  };
  addBtn.addEventListener('click', () => setAdding(!adding));
  map.on('click', (e) => {
    if (!adding) return;
    pending = toWorld(e.latlng);
    dialog.reset();
    dialog.hidden = false;
    dialog.querySelector('[name="name"]').focus();
  });
  dialog.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!pending) return;
    const f = new FormData(dialog);
    mine.push({ name: String(f.get('name') || '').trim().slice(0, 60), cat: f.get('cat'), note: String(f.get('note') || '').trim().slice(0, 300), x: Math.round(pending.x), z: Math.round(pending.z) });
    writeJSON(STORAGE_KEY, mine);
    dialog.hidden = true;
    pending = null;
    setAdding(false);
    renderMine();
  });
  dialog.querySelector('[data-cancel]').addEventListener('click', () => { dialog.hidden = true; pending = null; });
  listEl.addEventListener('click', (e) => {
    const del = e.target.closest('[data-del]');
    if (del) {
      mine.splice(Number(del.dataset.del), 1);
      writeJSON(STORAGE_KEY, mine);
      renderMine();
      return;
    }
    const go = e.target.closest('[data-go]');
    if (go) {
      focused = true;
      const m = mine[Number(go.dataset.go)];
      map.setView(toLatLng(m.x, m.z), 4.5);
    }
  });

  // ---------------------------------------------------------------- links diretos: #mapa?q=Nome  /  #mapa?loot=itemId
  if (params.get('loot')) pickLoot(params.get('loot'));
  if (params.get('obj')) pickObject(params.get('obj'));
  // o tamanho da área só fica certo depois da animação de troca de página: reenquadra quando ela muda
  // (até a pessoa mexer no mapa ou escolher um local)
  const ro = new ResizeObserver(() => {
    map.invalidateSize();
    if (!focused) map.fitBounds(bounds);
  });
  ro.observe(canvas);
  ['pointerdown', 'wheel', 'touchstart'].forEach((ev) => canvas.addEventListener(ev, () => { focused = true; }, { passive: true }));
  if (params.get('q')) {
    search.value = params.get('q');
    renderResults();
    const q = normalize(params.get('q'));
    const i = hay.findIndex((h) => h === q || h.includes(q));
    // foco do link; cancelado se a pessoa já escolheu outra coisa antes de ele acontecer
    if (i >= 0) {
      const timer = setTimeout(() => focusPoi(markers[i]), 350);
      results.addEventListener('click', () => clearTimeout(timer), { once: true });
      search.addEventListener('input', () => clearTimeout(timer), { once: true });
    }
  }
}
