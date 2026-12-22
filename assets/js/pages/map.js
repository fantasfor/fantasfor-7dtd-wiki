// Mapa interativo da Navezgane: desenho do mundo (tools/build_map.py) com zoom (Leaflet),
// todos os POIs com nome oficial e dificuldade, filtros, busca e marcadores do jogador (salvos no navegador).
// Também abre um mundo gerado (RWG) do próprio jogador: os arquivos são lidos no navegador, nada é enviado.
import { t, pick } from '../i18n.js';
import { esc, normalize, loadData, loadIndex, iconImg, fmtNum, openItemModal } from '../data.js';
import { copyLinkButton } from '../share.js';

const LEAFLET_JS = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js';
const LEAFLET_CSS = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css';
// tiles 256 px gerados por tools/build_map.py: zoom 5 = 1 metro por pixel, mundo de 6144 m num quadro de 8192
const TILES = 'assets/img/map/tiles/{z}/{x}/{y}.webp';
const STORAGE_KEY = '7dtd-map-markers';
const FILTER_KEY = '7dtd-map-filters';
const POS_KEY = '7dtd-map-pos';
const NAV = 'nav';
const RWG_ON = '7dtd-map-rwg-open';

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
// biomas: cor do biomes.png do jogo (chave) e cor do terreno no desenho (a mesma de tools/build_map.py)
const BIOMES = {
  forest: { key: [0, 64, 0], color: [62, 98, 60] },
  burnt: { key: [186, 0, 255], color: [74, 70, 64] },
  desert: { key: [255, 228, 119], color: [204, 180, 128] },
  snow: { key: [255, 255, 255], color: [218, 222, 232] },
  wasteland: { key: [255, 168, 0], color: [128, 114, 94] }
};
const MY_CATS = {
  base: { color: '#e5484d', icon: 'map_bed' },
  loot: { color: '#ecd760', icon: 'loot_sack' },
  resource: { color: '#39d98a', icon: 'tree' },
  danger: { color: '#b974ff', icon: 'skull' },
  other: { color: '#f3efe8', icon: 'map_waypoint_set' }
};
const skulls = (n) => `<span class="map-skulls">${'<img src="assets/img/ui/skull.webp" alt="" />'.repeat(n)}</span>`;
const rgb = (c) => `rgb(${c.join(',')})`;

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

// lê a posição digitada: "1234 N, 567 L", "567 E 1234 S", "-567 1234" (x z) ou "-567 40 1234" (x y z, como no F1)
export function parseCoords(text) {
  const s = String(text || '').toUpperCase().replace(/[−–]/g, '-');
  const re = /(-?\d+(?:\.\d+)?)\s*([NSLEOW])?/g;
  let m; const nums = []; let x = null; let z = null;
  while ((m = re.exec(s))) {
    const v = Number(m[1]);
    if (!m[2]) nums.push(v);
    else if (m[2] === 'N') z = Math.abs(v);
    else if (m[2] === 'S') z = -Math.abs(v);
    else if (m[2] === 'L' || m[2] === 'E') x = Math.abs(v);
    else x = -Math.abs(v);
  }
  if (x !== null && z !== null) return { x, z };
  if (x === null && z === null) {
    if (nums.length === 2) return { x: nums[0], z: nums[1] };
    if (nums.length === 3) return { x: nums[0], z: nums[2] };
  }
  return null;
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch (e) { /* tenta o jeito antigo */ }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.cssText = 'position:fixed;left:-9999px;top:0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
  ta.remove();
  return ok;
}

// ---------------------------------------------------------------- mundo gerado salvo neste navegador (IndexedDB)
const DB_NAME = '7dtd-map';
const RWG_FILES = ['map_info.xml', 'prefabs.xml', 'biomes.png', 'splat3.png', 'radiation.png'];
function idb(mode, fn) {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) { reject(new Error('indexedDB')); return; }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore('worlds');
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const tx = req.result.transaction('worlds', mode);
      const r = fn(tx.objectStore('worlds'));
      tx.oncomplete = () => { resolve(r?.result); req.result.close(); };
      tx.onerror = () => { reject(tx.error); req.result.close(); };
    };
  });
}
const saveWorld = (w) => idb('readwrite', (s) => s.put(w, 'last')).catch(() => null);
const readWorld = () => idb('readonly', (s) => s.get('last')).catch(() => null);
async function imageData(file, size, quality = 'pixelated') {
  let src;
  try { src = await createImageBitmap(file, { resizeWidth: size, resizeHeight: size, resizeQuality: quality }); } catch (e) { src = null; }
  if (!src) {
    const url = URL.createObjectURL(file);
    try {
      src = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error(file.name)); im.src = url; });
    } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
  }
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingEnabled = quality !== 'pixelated';
  g.drawImage(src, 0, 0, size, size);
  src.close?.();
  return g.getImageData(0, 0, size, size);
}

// lê os arquivos do mundo gerado e devolve { world, pois, towns, image (URL), name }
async function readRwg(files, name) {
  const by = {};
  [...files].forEach((f) => { by[f.name.toLowerCase()] = f; });
  if (!by['prefabs.xml']) throw new Error(t('map.rwg.noPrefabs'));
  const parse = async (f) => new DOMParser().parseFromString(await f.text(), 'application/xml');
  const [catalog, doc] = await Promise.all([loadData('poi-catalog'), parse(by['prefabs.xml'])]);
  if (doc.querySelector('parsererror')) throw new Error(t('map.rwg.badFile', { f: 'prefabs.xml' }));
  const decos = [...doc.getElementsByTagName('decoration')];
  // tamanho do mundo: map_info.xml (HeightMapSize); sem ele, o menor tamanho que cabe todos os prefabs
  let world = 0;
  if (by['map_info.xml']) {
    const info = await parse(by['map_info.xml']);
    const hm = [...info.getElementsByTagName('property')].find((p) => p.getAttribute('name') === 'HeightMapSize');
    world = parseInt(hm?.getAttribute('value') || '0', 10) || 0;
  }
  const pois = [];
  const cityTiles = [];   // rwg_tile_*: quadras de cidade de 150 x 150 m (as ruas da cidade ficam dentro delas)
  let far = 0;
  decos.forEach((d) => {
    const id = d.getAttribute('name') || '';
    const pos = (d.getAttribute('position') || '').split(',').map(Number);
    if (pos.length < 3 || pos.some(Number.isNaN)) return;
    far = Math.max(far, Math.abs(pos[0]), Math.abs(pos[2]));
    if (/^rwg_tile_/i.test(id)) { cityTiles.push([pos[0], pos[2]]); return; }
    const c = catalog.p[id.toLowerCase()];
    if (!c) return;
    const [en, pt, k, tier, sx0, sz0] = c;
    const rot = parseInt(d.getAttribute('rotation') || '0', 10) || 0;
    const [sx, sz] = rot % 2 === 0 ? [sx0, sz0] : [sz0, sx0];
    pois.push({ id, name_en: en, name_pt: pt, k, t: tier, x: Math.round(pos[0] + sx / 2), z: Math.round(pos[2] + sz / 2) });
  });
  if (!world) world = Math.max(2048, Math.ceil((far * 2) / 1024) * 1024);
  if (!pois.length) throw new Error(t('map.rwg.noPois'));
  // desenho: biomas (cor do terreno), estradas (splat3.png) e radiação (radiation.png), num quadro de até 2048 px
  const S = Math.min(2048, world);
  const cv = document.createElement('canvas');
  cv.width = S; cv.height = S;
  const g = cv.getContext('2d');
  const out = g.createImageData(S, S);
  const px = out.data;
  const biomeKeys = Object.entries(BIOMES);
  let bio = null;
  if (by['biomes.png']) {
    bio = await imageData(by['biomes.png'], S);
    for (let i = 0; i < px.length; i += 4) {
      const hit = biomeKeys.find(([, b]) => b.key[0] === bio.data[i] && b.key[1] === bio.data[i + 1] && b.key[2] === bio.data[i + 2]);
      const col = hit ? hit[1].color : [96, 104, 92];
      px[i] = col[0]; px[i + 1] = col[1]; px[i + 2] = col[2]; px[i + 3] = 255;
    }
    // bordas dos biomas suaves (o biomes.png é pequeno e fica em degraus quando ampliado)
    g.putImageData(out, 0, 0);
    if ('filter' in g) {
      const tmp = document.createElement('canvas');
      tmp.width = S; tmp.height = S;
      const tg = tmp.getContext('2d');
      tg.filter = `blur(${Math.max(2, Math.round(S / 512))}px)`;
      tg.drawImage(cv, 0, 0);
      px.set(tg.getImageData(0, 0, S, S).data);
      for (let i = 3; i < px.length; i += 4) px[i] = 255;
    }
  } else {
    for (let i = 0; i < px.length; i += 4) { px[i] = 70; px[i + 1] = 84; px[i + 2] = 66; px[i + 3] = 255; }
  }
  const blend = (i, col, a) => { px[i] += (col[0] - px[i]) * a; px[i + 1] += (col[1] - px[i + 1]) * a; px[i + 2] += (col[2] - px[i + 2]) * a; };
  if (by['splat3.png']) {
    try {
      const sp = (await imageData(by['splat3.png'], S, 'high')).data;
      for (let i = 0; i < px.length; i += 4) {
        if (!sp[i + 3]) continue;
        if (sp[i]) blend(i, [58, 58, 60], Math.min(1, sp[i] / 160));
        if (sp[i + 1]) blend(i, [152, 136, 112], Math.min(0.85, sp[i + 1] / 190));
      }
    } catch (e) { /* estradas são opcionais */ }
  }
  if (by['radiation.png']) {
    try {
      const rd = (await imageData(by['radiation.png'], S, 'high')).data;
      for (let i = 0; i < px.length; i += 4) if (rd[i + 3] && rd[i] > 128) blend(i, [150, 24, 28], 0.4);
    } catch (e) { /* radiação é opcional */ }
  }
  g.putImageData(out, 0, 0);
  const half = world / 2;
  // cidades: quadra cinza com a borda escura das ruas
  const k = S / world;
  g.fillStyle = 'rgba(132, 128, 120, 0.7)';
  g.strokeStyle = 'rgba(58, 58, 60, 0.9)';
  g.lineWidth = Math.max(1, 6 * k);
  cityTiles.forEach(([x, z]) => {
    const cx = (x + half) * k; const cy = (half - z - 150) * k; const s = 150 * k;
    g.fillRect(cx, cy, s, s);
    g.strokeRect(cx, cy, s, s);
  });
  if (bio) {
    pois.forEach((p) => {
      const ix = Math.min(S - 1, Math.max(0, Math.floor(((p.x + half) * S) / world)));
      const iy = Math.min(S - 1, Math.max(0, Math.floor(((half - p.z) * S) / world)));
      const i = (iy * S + ix) * 4;
      const hit = biomeKeys.find(([, b]) => b.key[0] === bio.data[i] && b.key[1] === bio.data[i + 1] && b.key[2] === bio.data[i + 2]);
      if (hit) p.b = hit[0];
    });
  }
  const blob = await new Promise((res) => cv.toBlob(res, 'image/webp', 0.85));
  pois.sort((a, b) => (a.k !== 'trader') - (b.k !== 'trader') || b.t - a.t || a.name_en.localeCompare(b.name_en));
  return { world, pois, towns: [], image: URL.createObjectURL(blob), name, hasBiomes: !!bio };
}

export async function initMapPage(root, params) {
  const canvas = root.querySelector('#map-canvas');
  const search = root.querySelector('#map-search');
  const results = root.querySelector('#map-results');
  const kindsEl = root.querySelector('#map-kinds');
  const tiersEl = root.querySelector('#map-tiers');
  const biomesEl = root.querySelector('#map-biomes');
  const addBtn = root.querySelector('#map-add');
  const hint = root.querySelector('#map-hint');
  const listEl = root.querySelector('#map-markers');
  const coordsEl = root.querySelector('#map-coords');
  const dialog = root.querySelector('#map-dialog');
  const titleEl = root.querySelector('#map-title');

  let L; let navData;
  try {
    [L, navData] = await Promise.all([loadLeaflet(), loadData('map-pois')]);
  } catch (e) {
    canvas.innerHTML = `<div class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</div>`;
    return;
  }
  let data = navData;
  let worldKey = NAV;
  let HALF = data.world / 2;
  let bounds = [[0, 0], [data.world, data.world]];
  // unidade do mapa = 1 metro (lat = norte, lng = leste, com 0,0 no canto sudoeste do mundo)
  const toLatLng = (x, z) => [z + HALF, x + HALF];
  const toWorld = (ll) => ({ x: ll.lng - HALF, z: ll.lat - HALF });
  const crs = L.extend({}, L.CRS.Simple, { transformation: new L.Transformation(1 / 32, 0, -1 / 32, 256) });

  const map = L.map(canvas, {
    crs, minZoom: 0, maxZoom: 7, zoomSnap: 0.25, attributionControl: false,
    maxBounds: [[-600, -600], [data.world + 600, data.world + 600]]
  });
  const tileLayer = L.tileLayer(TILES, { minZoom: 0, maxZoom: 7, maxNativeZoom: 5, tileSize: 256, noWrap: true, bounds, keepBuffer: 4 }).addTo(map);
  let rwgOverlay = null;
  map.fitBounds(bounds);
  // nome das cidades (das quadras do prefabs.xml)
  const townLayer = L.layerGroup().addTo(map);
  function drawTowns() {
    townLayer.clearLayers();
    const townNames = (data.towns || []).map((tw) => tw.name_en);
    (data.towns || []).filter((tw) => !townNames.some((o) => o !== tw.name_en && tw.name_en.startsWith(`${o} `))).forEach((tw) => L.marker(toLatLng(tw.x, tw.z), {
      icon: L.divIcon({ className: 'map-town', html: `<span>${esc(pick(tw, 'name'))}</span>`, iconSize: [160, 24], iconAnchor: [80, 12] }),
      interactive: false, zIndexOffset: 2000
    }).addTo(townLayer));
  }
  drawTowns();
  root._map = map;

  // ---------------------------------------------------------------- POIs
  const saved = readJSON(FILTER_KEY, {});
  const kindOn = Object.fromEntries(Object.entries(KINDS).map(([k, v]) => [k, saved.kinds?.[k] ?? v.on]));
  const tierOn = Object.fromEntries(TIERS.map((n) => [n, saved.tiers?.[n] ?? true]));
  const biomeOn = Object.fromEntries(Object.keys(BIOMES).map((b) => [b, saved.biomes?.[b] ?? true]));
  const saveFilters = () => writeJSON(FILTER_KEY, { kinds: kindOn, tiers: tierOn, biomes: biomeOn });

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

  // ---------------------------------------------------------------- posição do jogador e distâncias
  const allPos = readJSON(POS_KEY, {});
  let myPos = allPos[worldKey] || null;
  const posLayer = L.layerGroup().addTo(map);
  const DIRS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'];
  const distTo = (p) => Math.hypot(p.x - myPos.x, p.z - myPos.z);
  const fmtDist = (m) => (m < 1000 ? `${Math.round(m)} m` : `${fmtNum(m / 1000, 1)} km`);
  // direção de onde o jogador está até o lugar (norte = +z, leste = +x)
  const dirTo = (p) => {
    const a = (Math.atan2(p.x - myPos.x, p.z - myPos.z) * 180) / Math.PI;
    return t(`map.dir.${DIRS[Math.round(((a + 360) % 360) / 45) % 8]}`);
  };
  const distLabel = (p) => (myPos ? `${fmtDist(distTo(p))} ${dirTo(p)}` : '');

  const headHtml = (p, d) => `
    ${d?.img ? `<img class="poi-photo" src="${esc(d.img)}" alt="" loading="lazy" />` : ''}
    <strong class="map-popup-title">${esc(pick(p, 'name'))}</strong>
    <p class="map-popup-cat"><span class="map-dot" style="background:${KINDS[p.k].color}"></span> ${esc(t(`map.kind.${p.k}`))}
      ${p.k !== 'trader' ? ` · ${esc(t('map.tierN', { n: p.t }))} ${skulls(p.t)}` : ''}
      ${p.b ? ` · <span class="map-biome-dot" style="background:${rgb(BIOMES[p.b].color)}"></span>${esc(t(`map.biome.${p.b}`))}` : ''}</p>
    <p class="map-popup-coords">${esc(gameCoords(p.x, p.z))}${myPos ? ` · <span class="map-popup-dist">${esc(t('map.pos.fromYou', { d: distLabel(p) }))}</span>` : ''}</p>
    ${actionsHtml(p.x, p.z)}`;
  // comando de teletransporte do jogo (F1) e link direto para o lugar (só na Navezgane: o mundo gerado fica no computador do jogador)
  function actionsHtml(x, z) {
    const cmd = `teleport ${Math.round(x)} ${Math.round(z)}`;
    return `<div class="map-actions">
      <span class="map-cmd"><code>${esc(cmd)}</code><button type="button" class="map-copy" data-copy="${esc(cmd)}" title="${esc(t('map.tp.help'))}">${esc(t('map.copy'))}</button></span>
      ${worldKey === NAV ? copyLinkButton(`#mapa?at=${Math.round(x)},${Math.round(z)}`, 'map-copy') : ''}
    </div>`;
  }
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
    try {
      const [all, items] = await loadOneDetail(p.id);
      const d = all.prefabs[p.id];
      popup.setContent(`<div class="poi-pop">${headHtml(p, d)}${detailsHtml(p, d, all, items)}</div>`);
    } catch (e) {
      popup.setContent(`<div class="poi-pop">${headHtml(p)}<p class="map-hint">${esc(t('map.noDetails'))}</p></div>`);
    }
  }
  let markers = [];
  let hay = [];
  function buildMarkers() {
    layer.clearLayers();
    markers = data.pois.map((p) => {
      const trader = p.k === 'trader';
      const m = L.marker(toLatLng(p.x, p.z), {
        icon: poiIcon(p, baseSize(p)), zIndexOffset: trader ? 1000 : p.t * 50, riseOnHover: true
      }).bindPopup(() => `<div class="poi-pop">${headHtml(p)}<p class="map-hint">${esc(t('site.loading'))}</p></div>`, { maxWidth: 380, minWidth: 280, maxHeight: 480, className: 'poi-popup' })
        .bindTooltip(() => esc(pick(p, 'name')), { direction: 'top', offset: [0, -baseSize(p) / 2] });
      m.on('popupopen', (e) => fillPopup(e.popup, p));
      m.poi = p;
      m.size = baseSize(p);
      return m;
    });
    hay = markers.map((m) => normalize(`${m.poi.name_pt} ${m.poi.name_en}`));
  }
  buildMarkers();
  const setSize = (m, size) => { if (m.size !== size) { m.size = size; m.setIcon(poiIcon(m.poi, size)); } };
  const flash = (b, text) => {
    const old = b.textContent;
    b.textContent = text;
    b.disabled = true;
    setTimeout(() => { b.textContent = old; b.disabled = false; }, 1400);
  };
  canvas.addEventListener('click', async (e) => {
    const link = e.target.closest('[data-item-link]');
    if (link) { e.preventDefault(); openItemModal(link.dataset.itemLink); return; }
    const cp = e.target.closest('[data-copy]');
    // "Copiar link" usa o botão do site todo (share.js)
    if (cp) { e.preventDefault(); flash(cp, (await copyText(cp.dataset.copy)) ? t('map.copied') : t('map.copyFail')); }
  });

  let lootScore = null;   // Procurar loot: prefab -> quantidade esperada do item por visita
  let poiSet = null;      // Mostrar no mapa (Sucatear o mapa): prefab -> quantos do objeto há nele
  const passFilters = (p) => kindOn[p.k] && (p.k === 'trader' || tierOn[p.t]) && (!p.b || biomeOn[p.b]);
  const isShown = (p) => {
    if (poiSet) return poiSet.has(p.id);
    if (lootScore && !lootScore.get(p.id)) return false;
    return passFilters(p);
  };
  // só tira/coloca o que mudou: assim um popup aberto não fecha quando o zoom muda o tamanho dos ícones
  function refresh() {
    markers.forEach((m) => {
      const p = m.poi;
      // filtro de construções: só os POIs da lista, mesmo com o tipo/dificuldade desligado
      const show = isShown(p);
      if (lootScore && show) setSize(m, Math.round(Math.min(40, 16 + Math.sqrt(lootScore.get(p.id)) * 8) * Math.max(0.6, zoomFactor())));
      else setSize(m, baseSize(p));
      if (show && !layer.hasLayer(m)) layer.addLayer(m);
      if (!show && layer.hasLayer(m)) layer.removeLayer(m);
    });
    renderNear();
  }

  function renderFilters() {
    const count = (fn) => data.pois.filter(fn).length;
    kindsEl.innerHTML = Object.keys(KINDS).map((k) => `<button type="button" class="map-filter" style="--pin:${KINDS[k].color}" data-kind="${k}" aria-pressed="${kindOn[k]}"><span class="map-filter-ico" style="--c:${KINDS[k].color}"><img src="${UI(KINDS[k].icon)}" alt="" /></span>${esc(t(`map.kind.${k}`))} <small>${count((p) => p.k === k)}</small></button>`).join('');
    tiersEl.innerHTML = TIERS.map((n) => `<button type="button" class="map-filter" style="--pin:#e5484d" data-tier="${n}" aria-pressed="${tierOn[n]}">${n === 0 ? esc(t('map.tier0')) : `${n} ${skulls(n)}`}</button>`).join('');
    const hasBiomes = data.pois.some((p) => p.b);
    biomesEl.innerHTML = hasBiomes ? Object.keys(BIOMES).map((b) => `<button type="button" class="map-filter" style="--pin:${rgb(BIOMES[b].color)}" data-biome="${b}" aria-pressed="${biomeOn[b]}"><span class="map-biome-dot" style="background:${rgb(BIOMES[b].color)}"></span>${esc(t(`map.biome.${b}`))} <small>${count((p) => p.b === b)}</small></button>`).join('')
      : `<p class="map-hint">${esc(t('map.rwg.noBiomes'))}</p>`;
  }
  renderFilters();
  const toggle = (el, attr, state) => el.addEventListener('click', (e) => {
    const b = e.target.closest(`[data-${attr}]`);
    if (!b) return;
    const k = b.dataset[attr];
    state[k] = !state[k];
    b.setAttribute('aria-pressed', state[k]);
    saveFilters(); refresh();
  });
  toggle(kindsEl, 'kind', kindOn);
  toggle(tiersEl, 'tier', tierOn);
  toggle(biomesEl, 'biome', biomeOn);
  let lastFactor = zoomFactor();
  map.on('zoomend', () => { if (zoomFactor() !== lastFactor) { lastFactor = zoomFactor(); refresh(); } });

  // ---------------------------------------------------------------- busca única: locais e itens
  // locais: nome do POI (cada lugar no mapa); itens: tudo que aparece no loot dos containers -> mostra onde achar
  const lootInfo = root.querySelector('#map-loot-info');
  let focused = false;
  function focusPoi(m) {
    focused = true;
    const p = m.poi;
    if (!kindOn[p.k]) { kindOn[p.k] = true; kindsEl.querySelector(`[data-kind="${p.k}"]`).setAttribute('aria-pressed', 'true'); }
    if (!tierOn[p.t]) { tierOn[p.t] = true; tiersEl.querySelector(`[data-tier="${p.t}"]`).setAttribute('aria-pressed', 'true'); }
    if (p.b && !biomeOn[p.b]) { biomeOn[p.b] = true; biomesEl.querySelector(`[data-biome="${p.b}"]`)?.setAttribute('aria-pressed', 'true'); }
    if (!isShown(p)) { lootScore = null; poiSet = null; lootInfo.innerHTML = ''; }
    refresh();
    map.setView(m.getLatLng(), Math.max(4.5, map.getZoom()));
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
  const placeItem = (m, i, extra) => `<li><button type="button" class="map-marker-item" style="--pin:${KINDS[m.poi.k].color}" data-idx="${i}">
        <span class="map-res-ico" style="--c:${KINDS[m.poi.k].color}"><img src="${UI(KINDS[m.poi.k].icon)}" alt="" /></span>
        <span><strong>${esc(pick(m.poi, 'name'))}</strong><small>${extra}</small></span></button></li>`;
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
    const placeHtml = places.map(([m, i]) => placeItem(m, i, `${esc(t(`map.kind.${m.poi.k}`))}${m.poi.k !== 'trader' ? ` · ${esc(t('map.tierN', { n: m.poi.t }))}` : ''} · ${esc(myPos ? distLabel(m.poi) : gameCoords(m.poi.x, m.poi.z))}`)).join('');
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
    const best = markers.filter((m) => lootScore.has(m.poi.id) && passFilters(m.poi))
      .sort((a, b) => lootScore.get(b.poi.id) - lootScore.get(a.poi.id));
    lootInfo.innerHTML = `<div class="loot-head">${iconImg(items.get(id), 'ing-icon')}<strong>${esc(pick(items.get(id), 'name'))}</strong>
        <button type="button" class="map-marker-del" data-loot-clear aria-label="${esc(t('map.clear'))}" title="${esc(t('map.clear'))}">&times;</button></div>
      <p class="map-hint">${esc(t('map.lootFound', { n: best.length }))}</p>
      <ul class="map-markers">${best.slice(0, 20).map((m) => `<li><button type="button" class="map-marker-item" style="--pin:${KINDS[m.poi.k].color}" data-idx="${markers.indexOf(m)}">
        <strong>${esc(pick(m.poi, 'name'))}</strong><small>${esc(t('map.lootPerVisit', { n: fmtNum(lootScore.get(m.poi.id), 2) }))}${myPos ? ` · ${esc(distLabel(m.poi))}` : ''}</small></button></li>`).join('')}</ul>`;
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
  const clearLoot = () => { lootScore = null; poiSet = null; lootInfo.innerHTML = ''; search.value = ''; refresh(); if (params.get('obj')) history.replaceState(null, '', '#mapa'); };
  lootInfo.addEventListener('click', (e) => {
    if (e.target.closest('[data-loot-clear]')) { clearLoot(); return; }
    const b = e.target.closest('[data-idx]');
    if (b) focusPoi(markers[Number(b.dataset.idx)]);
  });

  // ---------------------------------------------------------------- coordenadas do mouse
  map.on('mousemove', (e) => {
    const w = toWorld(e.latlng);
    coordsEl.textContent = Math.abs(w.x) <= HALF && Math.abs(w.z) <= HALF ? gameCoords(w.x, w.z) : '';
  });

  // ---------------------------------------------------------------- minha posição: comerciante mais perto e lugares por distância
  const posInput = root.querySelector('#map-pos');
  const posForm = root.querySelector('#map-pos-form');
  const posPick = root.querySelector('#map-pos-pick');
  const posClear = root.querySelector('#map-pos-clear');
  const posMsg = root.querySelector('#map-pos-msg');
  const nearEl = root.querySelector('#map-near');
  const youIcon = () => L.divIcon({ className: 'map-you', html: '<span></span>', iconSize: [22, 22], iconAnchor: [11, 11] });
  function drawPos() {
    posLayer.clearLayers();
    posClear.hidden = !myPos;
    if (!myPos) return;
    L.marker(toLatLng(myPos.x, myPos.z), { icon: youIcon(), zIndexOffset: 3000, keyboard: false })
      .bindTooltip(() => `${esc(t('map.pos.you'))} · ${esc(gameCoords(myPos.x, myPos.z))}`, { direction: 'top', offset: [0, -10] })
      .addTo(posLayer);
  }
  function renderNear() {
    if (!myPos) { nearEl.innerHTML = ''; return; }
    const withIdx = markers.map((m, i) => [m, i, distTo(m.poi)]);
    const traders = withIdx.filter(([m]) => m.poi.k === 'trader').sort((a, b) => a[2] - b[2]);
    const places = withIdx.filter(([m]) => m.poi.k !== 'trader' && isShown(m.poi)).sort((a, b) => a[2] - b[2]).slice(0, 15);
    const tr = traders[0];
    nearEl.innerHTML = `
      ${tr ? `<h3 class="map-res-title">${esc(t('map.pos.trader'))}</h3><ul class="map-markers map-near-trader">${placeItem(tr[0], tr[1], esc(distLabel(tr[0].poi)))}</ul>` : ''}
      ${places.length ? `<h3 class="map-res-title">${esc(t('map.pos.nearest'))} <small>${places.length}</small></h3>
        <ul class="map-markers map-near-list">${places.map(([m, i]) => placeItem(m, i, `${m.poi.k !== 'trader' ? `${esc(t('map.tierN', { n: m.poi.t }))} · ` : ''}${esc(distLabel(m.poi))}`)).join('')}</ul>` : ''}`;
  }
  nearEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-idx]');
    if (b) focusPoi(markers[Number(b.dataset.idx)]);
  });
  function setPos(p, center) {
    myPos = p ? { x: Math.round(p.x), z: Math.round(p.z) } : null;
    if (myPos) allPos[worldKey] = myPos; else delete allPos[worldKey];
    writeJSON(POS_KEY, allPos);
    posInput.value = myPos ? gameCoords(myPos.x, myPos.z) : '';
    posMsg.hidden = true;
    drawPos();
    renderNear();
    if (myPos && center) { focused = true; map.setView(toLatLng(myPos.x, myPos.z), Math.max(3, map.getZoom())); }
  }
  posForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const p = parseCoords(posInput.value);
    if (!p || Math.abs(p.x) > HALF || Math.abs(p.z) > HALF) { posMsg.textContent = t('map.pos.bad'); posMsg.hidden = false; return; }
    setPos(p, true);
  });
  let picking = false;
  const setPicking = (on) => {
    picking = on;
    posPick.setAttribute('aria-pressed', String(on));
    canvas.classList.toggle('is-adding', on || adding);
    posMsg.textContent = t('map.pos.pickHint');
    posMsg.hidden = !on;
  };
  posPick.addEventListener('click', () => { setAdding(false); setPicking(!picking); });
  posClear.addEventListener('click', () => setPos(null));

  // ---------------------------------------------------------------- meus marcadores (cada mundo tem os seus)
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
  const inWorld = (m) => (m.w || NAV) === worldKey;

  function renderMine() {
    myLayer.clearLayers();
    const list = mine.map((m, i) => [m, i]).filter(([m]) => inWorld(m));
    list.forEach(([m]) => {
      L.marker(toLatLng(m.x, m.z), { icon: pinIcon(m.cat) }).addTo(myLayer)
        .bindPopup(() => `<strong>${esc(m.name)}</strong><p class="map-popup-cat">${esc(t(`map.cat.${m.cat}`))}</p>${m.note ? `<p>${esc(m.note)}</p>` : ''}<p class="map-popup-coords">${esc(gameCoords(m.x, m.z))}${myPos ? ` · ${esc(t('map.pos.fromYou', { d: distLabel(m) }))}` : ''}</p>${actionsHtml(m.x, m.z)}`, { minWidth: 220 });
    });
    listEl.innerHTML = list.map(([m, i]) => `<li><button type="button" class="map-marker-item" style="--pin:${myCat(m.cat).color}" data-go="${i}">
      <strong>${esc(m.name)}</strong><small>${esc(gameCoords(m.x, m.z))}</small></button>
      <button type="button" class="map-marker-del" data-del="${i}" aria-label="${esc(t('map.delete'))}" title="${esc(t('map.delete'))}">&times;</button></li>`).join('');
  }
  renderMine();

  let adding = false;
  let pending = null;
  function setAdding(on) {
    adding = on;
    addBtn.setAttribute('aria-pressed', String(on));
    canvas.classList.toggle('is-adding', on || picking);
    // a instrução fica no "?" ao lado de "Meus marcadores"; aqui só o aviso enquanto está adicionando
    hint.textContent = t('map.hintAdding');
    hint.hidden = !on;
  }
  addBtn.addEventListener('click', () => { setPicking(false); setAdding(!adding); });
  map.on('click', (e) => {
    if (picking) { setPicking(false); setPos(toWorld(e.latlng)); return; }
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
    const m = { name: String(f.get('name') || '').trim().slice(0, 60), cat: f.get('cat'), note: String(f.get('note') || '').trim().slice(0, 300), x: Math.round(pending.x), z: Math.round(pending.z) };
    if (worldKey !== NAV) m.w = worldKey;
    mine.push(m);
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

  // ---------------------------------------------------------------- mundo gerado (RWG)
  const rwgFiles = root.querySelector('#map-rwg-files');
  const rwgFolder = root.querySelector('#map-rwg-folder');
  const rwgAgain = root.querySelector('#map-rwg-again');
  const rwgBack = root.querySelector('#map-rwg-back');
  const rwgStatus = root.querySelector('#map-rwg-status');
  const worldName = root.querySelector('#map-world-name');
  const status = (msg, err) => { rwgStatus.textContent = msg || ''; rwgStatus.hidden = !msg; rwgStatus.classList.toggle('is-error', !!err); };
  // pasta escolhida no celular nem sempre funciona: o botão de pasta só aparece onde o navegador aceita
  if (!('webkitdirectory' in rwgFolder) || matchMedia('(pointer: coarse)').matches) rwgFolder.closest('label').hidden = true;

  const wName = (w) => w.name || t('map.rwg.defaultName');
  function switchWorld(next) {
    map.closePopup();
    clearLoot();
    results.hidden = true;
    setAdding(false); setPicking(false);
    if (rwgOverlay) { map.removeLayer(rwgOverlay); URL.revokeObjectURL(rwgOverlay._url); rwgOverlay = null; }
    data = next || navData;
    worldKey = next ? `rwg:${next.name}` : NAV;
    HALF = data.world / 2;
    bounds = [[0, 0], [data.world, data.world]];
    if (next) {
      map.removeLayer(tileLayer);
      rwgOverlay = L.imageOverlay(next.image, bounds, { className: 'map-rwg-img' }).addTo(map);
      map.setMinZoom(-1.5);
    } else {
      tileLayer.addTo(map);
      map.setMinZoom(0);
    }
    map.setMaxBounds([[-600, -600], [data.world + 600, data.world + 600]]);
    drawTowns();
    buildMarkers();
    renderFilters();
    myPos = allPos[worldKey] || null;
    posInput.value = myPos ? gameCoords(myPos.x, myPos.z) : '';
    drawPos();
    renderMine();
    refresh();
    focused = false;
    map.fitBounds(bounds, { animate: false });
    titleEl.textContent = next ? t('map.rwg.pageTitle', { name: wName(next) }) : t('map.title');
    root.querySelector('#map-subtitle').textContent = next ? t('map.rwg.subtitle') : t('map.subtitle');
    // a troca de idioma recarrega a página: lembra (nesta aba) que o mundo gerado estava aberto
    try { if (next) sessionStorage.setItem(RWG_ON, '1'); else sessionStorage.removeItem(RWG_ON); } catch (e) { /* ignora */ }
    worldName.hidden = !next;
    worldName.textContent = next ? t('map.rwg.loaded', { name: wName(next), size: fmtNum(next.world, 0), n: next.pois.length }) : '';
    rwgBack.hidden = !next;
    rwgAgain.hidden = true;
    if (!next) offerSaved();
  }
  async function openWorld(files, name, remember) {
    status(t('map.rwg.reading'));
    try {
      const w = await readRwg(files, name);
      switchWorld(w);
      status(w.hasBiomes ? '' : t('map.rwg.noBiomes'));
      if (remember) {
        const keep = {};
        [...files].forEach((f) => { if (RWG_FILES.includes(f.name.toLowerCase())) keep[f.name.toLowerCase()] = f; });
        saveWorld({ name, files: keep });
      }
    } catch (e) {
      status(e.message || String(e), true);
    }
  }
  const worldNameOf = (files) => {
    const rel = files[0]?.webkitRelativePath || '';
    return rel.split('/').filter(Boolean).slice(-2, -1)[0] || '';
  };
  rwgFiles.addEventListener('change', () => { if (rwgFiles.files.length) openWorld([...rwgFiles.files], '', true); rwgFiles.value = ''; });
  rwgFolder.addEventListener('change', () => {
    const files = [...rwgFolder.files].filter((f) => RWG_FILES.includes(f.name.toLowerCase()));
    if (rwgFolder.files.length) openWorld(files, worldNameOf([...rwgFolder.files]), true);
    rwgFolder.value = '';
  });
  rwgBack.addEventListener('click', () => { status(''); switchWorld(null); });
  let savedWorld = null;
  async function offerSaved() {
    savedWorld = await readWorld();
    rwgAgain.hidden = !savedWorld || worldKey !== NAV;
    if (savedWorld) rwgAgain.textContent = t('map.rwg.again', { name: wName(savedWorld) });
  }
  rwgAgain.addEventListener('click', () => { if (savedWorld) openWorld(Object.values(savedWorld.files), savedWorld.name, false); });
  let reopen = false;
  try { reopen = sessionStorage.getItem(RWG_ON) === '1' && !params.get('at') && !params.get('q') && !params.get('loot') && !params.get('obj'); } catch (e) { reopen = false; }
  if (reopen) readWorld().then((w) => (w ? openWorld(Object.values(w.files), w.name, false) : offerSaved()));
  else {
    // link direto (lugar, busca, item) é sempre da Navezgane
    try { sessionStorage.removeItem(RWG_ON); } catch (e) { /* ignora */ }
    offerSaved();
  }

  // ---------------------------------------------------------------- links diretos: #mapa?q=Nome  /  #mapa?loot=itemId  /  #mapa?at=x,z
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
  drawPos();
  renderNear();
  if (myPos) posInput.value = gameCoords(myPos.x, myPos.z);
  const later = (fn) => {
    const timer = setTimeout(fn, 350);
    results.addEventListener('click', () => clearTimeout(timer), { once: true });
    search.addEventListener('input', () => clearTimeout(timer), { once: true });
  };
  if (params.get('at')) {
    const [ax, az] = params.get('at').split(',').map(Number);
    if (Number.isFinite(ax) && Number.isFinite(az)) {
      focused = true;
      let best = null; let bd = 40;
      markers.forEach((m) => { const d = Math.hypot(m.poi.x - ax, m.poi.z - az); if (d < bd) { bd = d; best = m; } });
      const mk = mine.map((m, i) => [m, i]).find(([m]) => inWorld(m) && Math.hypot(m.x - ax, m.z - az) < 3);
      if (best) later(() => focusPoi(best));
      else {
        // ponto sem POI (ex.: um marcador de outra pessoa): mostra um alfinete com as coordenadas
        later(() => {
          map.setView(toLatLng(ax, az), 4.5);
          if (!mk) {
            L.marker(toLatLng(ax, az), { icon: pinIcon('other') }).addTo(myLayer)
              .bindPopup(() => `<p class="map-popup-coords">${esc(gameCoords(ax, az))}</p>${actionsHtml(ax, az)}`, { minWidth: 220 }).openPopup();
          }
        });
      }
    }
  } else if (params.get('q')) {
    search.value = params.get('q');
    renderResults();
    const q = normalize(params.get('q'));
    const i = hay.findIndex((h) => h === q || h.includes(q));
    // foco do link; cancelado se a pessoa já escolheu outra coisa antes de ele acontecer
    if (i >= 0) later(() => focusPoi(markers[i]));
  }
}
