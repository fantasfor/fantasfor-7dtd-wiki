// Servidores de 7 Days to Die.
// - Cadastrados pela comunidade (Firestore 7dtd_servers/{uid_data}; regras: GDMbot/servidor/firestore.rules):
//   adicionar/editar só com login; cada um avalia com estrelas (e comentário) os servidores dos outros;
//   o dono pode responder (social.js) e confirma que o servidor está ativo a cada 60 dias.
//   Imagens: ícone estático pequeno no documento; GIF animado e banner em 7dtd_serverMedia/{id}.
// - Status ao vivo e lista pública da Steam (appid 251570) pelo Worker gdmbot-loja (lib/steam.js), com game=7dtd:
//   /serverStatus?game=7dtd&addrs=IP:porta  e  /steamServers?game=7dtd&all=1&part=N (TODOS os servidores, em partes;
//   a senha vem do "gametype" do jogo, lida no Worker). A região da Steam vem -1 para o 7DTD: o filtro de região
//   só pega os cadastrados no site. A lista toda fica na memória; só PAGE cartões por vez são desenhados.
// - Busca tolerante (fuzzy.js) e filtros (origem, modo, região, mapa, vanilla/mods, ordem).
import { t, locale } from '../i18n.js';
import { esc, escLines } from '../data.js';
import { helpTip } from '../help-tip.js';
import { fuzzyQuery, fuzzyText, fuzzyScore, isExact } from '../fuzzy.js';
import { loadFirebase, getUser, onUser, requireUser, publicName, freeSlotId, COLL, copyText } from '../cloud.js';
import { summarize, starsDisplay } from '../ratings.js';
import { reviewsHtml, bindReviews, commentCount, score, dateLine, bindModal } from '../social.js';

const MODES = ['pvp', 'pve', 'pvpve'];
const REGIONS = ['SouthAmerica', 'America', 'Europe', 'Asia', 'Oceania'];
const WORLDS = ['navezgane', 'pregen', 'rwg', 'custom'];
const STYLES = ['vanilla', 'modded', 'overhaul'];
// região da lista da Steam (campo "region" do servidor) -> região do site
const STEAM_REGION = { 0: 'America', 1: 'America', 2: 'SouthAmerica', 3: 'Europe', 4: 'Asia', 5: 'Oceania' };
const ICON_SIZE = 128;
const BANNER_W = 936;
const BANNER_H = 120;
const ICON_GIF_MAX = 250 * 1024;
const BANNER_GIF_MAX = 400 * 1024;
const ICON_MEDIA_MAX = 350000; // caracteres (mesmo limite das regras)
const BANNER_MEDIA_MAX = 560000;
const DAY = 24 * 3600 * 1000;

const isUrl = (s) => /^https:\/\/[^\s<>"]{3,190}$/i.test(s || '');
const lastCheck = (d) => ((d.updatedAt?.seconds || d.createdAt?.seconds || 0) * 1000) || Date.now();
const mediaCache = new Map(); // id -> { v, icon, banner }

const readAsDataUrl = (file) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result));
  r.onerror = () => reject(new Error('read'));
  r.readAsDataURL(file);
});

// desenha a imagem (1º quadro, se for GIF) recortada para w x h e devolve WebP (ou JPEG)
function drawCover(file, w, h, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const ctx = c.getContext('2d');
      const scale = Math.max(w / img.width, h / img.height);
      const sw = w / scale; const sh = h / scale;
      ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, 0, 0, w, h);
      let url = c.toDataURL('image/webp', quality);
      if (!url.startsWith('data:image/webp')) url = c.toDataURL('image/jpeg', quality);
      URL.revokeObjectURL(img.src);
      resolve(url);
    };
    img.onerror = () => reject(new Error('load'));
    img.src = URL.createObjectURL(file);
  });
}
const isGif = (file) => file?.type === 'image/gif';
async function iconFromFile(file) {
  if (!file || !/^image\//.test(file.type)) throw new Error('type');
  const still = await drawCover(file, ICON_SIZE, ICON_SIZE);
  if (!isGif(file)) return { still, anim: '' };
  if (file.size > ICON_GIF_MAX) throw new Error('gifSize');
  return { still, anim: await readAsDataUrl(file) };
}
async function bannerFromFile(file) {
  if (!file || !/^image\//.test(file.type)) throw new Error('type');
  if (isGif(file)) {
    if (file.size > BANNER_GIF_MAX) throw new Error('gifSize');
    return readAsDataUrl(file);
  }
  let url = await drawCover(file, BANNER_W, BANNER_H, 0.85);
  if (url.length > BANNER_MEDIA_MAX) url = await drawCover(file, BANNER_W, BANNER_H, 0.6);
  return url;
}

export async function initServersPage(root, params) {
  let config = {};
  try { config = JSON.parse(root.querySelector('#serversConfig').textContent); } catch (e) { /* padrão */ }
  const $ = (s) => root.querySelector(s);
  const grid = $('#srv-grid');
  const count = $('#srv-count');
  const status = $('#srv-status');
  const viewer = $('#srv-viewer');
  const body = $('#srv-viewer-body');
  const filters = ['#srv-search', '#srv-kind', '#srv-mode', '#srv-region', '#srv-world', '#srv-style', '#srv-sort', '#srv-people', '#srv-pass'].map($);
  const [qEl, kindEl, modeEl, regionEl, worldEl, styleEl, sortEl, peopleEl, passEl] = filters;
  let docs = [];
  let steam = [];
  let openId = null;
  const ACTIVE_DAYS = config.activeDays || 60;
  const activeUntil = (d) => lastCheck(d) + ACTIVE_DAYS * DAY;
  const isActive = (d) => activeUntil(d) > Date.now();
  const isOwn = (d) => getUser()?.uid === d.uid;
  const iconOf = (d) => mediaCache.get(d.id)?.icon || d.icon || '';
  const bannerOf = (d) => mediaCache.get(d.id)?.banner || '';
  const say = (msg) => { status.hidden = !msg; status.textContent = msg || ''; };

  // ---------------------------------------------------------------- status ao vivo (Steam, via Worker)
  const api = String(config.apiBase || '').replace(/\/$/, '');
  const LIVE_EVERY = (config.liveMinutes || 3) * 60 * 1000;
  const live = new Map(); // "ip:porta" -> { online, players, maxPlayers, name, map, version, checkedAt }
  let liveState = 'loading'; // loading | ok | nokey | error
  const addrKey = (d) => (/^[a-z0-9.-]+:\d{1,5}$/i.test(String(d.address || '').trim()) ? String(d.address).trim().toLowerCase() : '');
  const hhmm = (ms) => new Date(ms).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });

  async function loadLive() {
    const keys = [...new Set(docs.filter((d) => isActive(d) || isOwn(d)).map(addrKey).filter(Boolean))];
    if (!api || !keys.length) { liveState = 'ok'; return; }
    try {
      for (let i = 0; i < keys.length; i += 30) {
        const r = await fetch(`${api}/serverStatus?game=7dtd&addrs=${encodeURIComponent(keys.slice(i, i + 30).join(','))}`);
        if (r.status === 503) { liveState = 'nokey'; return; }
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const out = await r.json();
        Object.entries(out.servers || {}).forEach(([k, v]) => live.set(k, v));
      }
      liveState = 'ok';
    } catch (e) {
      console.warn('server status', e);
      liveState = 'error';
    }
  }

  // lista pública da Steam: entra na mesma lista, marcada "Steam" (sem avaliação; não tem cadastro no site).
  // all=1&part=N traz TODOS (com senha e vazios) em partes (a 0 = com jogadores; "parts" diz quantas são),
  // no formato enxuto { fields: [...], servers: [[...], ...] }. A parte 0 aparece logo; as outras vêm juntas depois.
  // Se o Worker ainda for o antigo, chega a lista de objetos dos 300 mais cheios sem senha (sem "parts").
  const steamRows = (out) => {
    const at = out.checkedAt || Date.now();
    const fields = Array.isArray(out.fields) ? out.fields : null;
    return (out.servers || []).map((x) => {
      const s = fields && Array.isArray(x) ? Object.fromEntries(fields.map((f, i) => [f, x[i]])) : x;
      return {
        id: `steam:${s.addr || s.name}`, steam: true, name: String(s.name || ''), address: s.addr || '', region: STEAM_REGION[s.steamRegion] || '',
        password: Boolean(s.password), slots: s.maxPlayers, ratings: {},
        live: { online: true, players: Number(s.players) || 0, maxPlayers: s.maxPlayers, name: s.name, map: s.map, version: s.version, checkedAt: at }
      };
    });
  };
  const steamPart = async (p) => {
    const r = await fetch(`${api}/steamServers?game=7dtd&all=1&part=${p}`);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  };
  const setSteam = (lists) => {
    const seen = new Set();
    steam = lists.flat().filter((d) => (seen.has(d.id) ? false : seen.add(d.id)));
  };
  async function loadSteam() {
    if (!api || config.showSteam === false) return;
    try {
      const first = await steamPart(0);
      const lists = [steamRows(first)];
      // primeira carga: mostra logo os com jogadores; nas atualizações, troca a lista só quando tudo chegou
      if (!steam.length) { setSteam(lists); render(); }
      const n = Math.min(Number(first.parts) || 1, 10);
      const rest = await Promise.all(Array.from({ length: n - 1 }, (_, i) => steamPart(i + 1).then(steamRows).catch((e) => { console.warn('steam part', i + 1, e); return null; })));
      // parte que falhou numa atualização: mantém a lista anterior
      if (rest.some((x) => x === null) && steam.length > lists[0].length) return;
      setSteam([...lists, ...rest.filter(Boolean)]);
      render();
      const want = params?.get('id');
      if (want?.startsWith('steam:') && !openId && steam.some((d) => d.id === want)) openServer(want);
    } catch (e) {
      console.warn('steam servers', e);
    }
  }

  function liveHtml(d, { full = false } = {}) {
    const k = addrKey(d);
    if (!d.steam && (!k || liveState === 'nokey')) return '';
    const s = d.steam ? d.live : live.get(k);
    const region = d.region ? `<span class="srv-live-region" title="${esc(t('srv.live.pingNote'))}">${esc(t(`srv.reg.${d.region}`))}</span>` : '';
    if (!s) return `<div class="srv-live is-wait"><span class="srv-dot"></span>${esc(t(liveState === 'error' ? 'srv.live.unknown' : 'srv.live.checking'))}</div>`;
    if (s.online === null) return `<div class="srv-live is-wait"><span class="srv-dot"></span>${esc(t('srv.live.unknown'))}</div>`;
    const when = `<span class="srv-live-time">${esc(t('srv.live.checked', { h: hhmm(s.checkedAt) }))}</span>`;
    if (!s.online) return `<div class="srv-live is-off" title="${esc(t('srv.live.offHint'))}"><span class="srv-dot"></span><strong>${esc(t('srv.live.offline'))}</strong>${region}${when}</div>`;
    return `<div class="srv-live is-on"><span class="srv-dot"></span><strong>${esc(t('srv.live.online'))}</strong>
      <span class="srv-live-players">${esc(t('srv.live.players', { n: s.players, max: s.maxPlayers || d.slots || '?' }))}</span>${region}
      ${full && s.name && !d.steam ? `<span class="srv-live-name">${esc(t('srv.live.gameName', { n: s.name }))}</span>` : ''}
      ${full && s.map ? `<span class="srv-live-name">${esc(t('srv.live.map', { n: s.map }))}</span>` : ''}
      ${full && s.version ? `<span class="srv-live-name">${esc(t('srv.live.version', { n: s.version }))}</span>` : ''}${when}</div>`;
  }
  const timer = setInterval(async () => {
    if (!root.isConnected) { clearInterval(timer); return; }
    if (document.hidden || liveState === 'nokey') return;
    await loadLive();
    render();
    loadSteam();
  }, LIVE_EVERY);

  async function loadMedia(list) {
    const need = list.filter((d) => d.media && mediaCache.get(d.id)?.v !== d.media);
    if (!need.length) return false;
    const fb = await loadFirebase();
    await Promise.all(need.map(async (d) => {
      try {
        const snap = await fb.store.getDoc(fb.store.doc(fb.db, COLL.serverMedia, d.id));
        const m = snap.exists() ? snap.data() : {};
        mediaCache.set(d.id, { v: d.media, icon: m.icon || '', banner: m.banner || '' });
      } catch (e) { console.warn('server media', d.id, e); }
    }));
    return true;
  }

  async function load() {
    try {
      const fb = await loadFirebase();
      // no máximo os 300 confirmados há menos tempo (proteção contra cadastro em massa);
      // os do próprio usuário vêm sempre, mesmo se forem mais antigos
      const { collection, query, where, orderBy, limit, getDocs } = fb.store;
      const u = getUser();
      const [snap, mine] = await Promise.all([
        getDocs(query(collection(fb.db, COLL.servers), orderBy('updatedAt', 'desc'), limit(300))),
        u ? getDocs(query(collection(fb.db, COLL.servers), where('uid', '==', u.uid))).catch(() => null) : null
      ]);
      const byId = new Map();
      [...snap.docs, ...(mine ? mine.docs : [])].forEach((d) => byId.set(d.id, { id: d.id, ...d.data() }));
      docs = [...byId.values()];
      render();
      const [mediaChanged] = await Promise.all([loadMedia(docs.filter((d) => isActive(d) || isOwn(d))), loadLive()]);
      if (mediaChanged || live.size || liveState !== 'loading') render();
    } catch (e) {
      // sem os cadastrados (banco fora do ar): avisa e continua mostrando a lista da Steam
      console.warn('servers', e);
      docs = [];
      say(t('srv.loadError'));
      render();
    }
  }

  const lockTag = (d) => (d.password ? `<span class="srv-chip srv-chip-lock" title="${esc(t('srv.locked.note'))}"><span aria-hidden="true">&#128274;</span> ${esc(t('srv.locked.tag'))}</span>` : '');
  const badges = (d) => (d.steam
    ? `<span class="srv-chip srv-chip-official">${esc(t('srv.steam.tag'))}</span>${lockTag(d)}${d.region ? `<span class="srv-chip">${esc(t(`srv.reg.${d.region}`))}</span>` : ''}`
    : `<span class="srv-mode srv-mode-${esc(d.mode)}">${esc(t(`srv.modeName.${d.mode}`))}</span>
    <span class="srv-chip">${esc(t(`srv.reg.${d.region}`))}</span>
    ${d.lang ? `<span class="srv-chip">${esc(d.lang)}</span>` : ''}
    ${d.world ? `<span class="srv-chip">${esc(t(`srv.world.${d.world}`))}</span>` : ''}
    ${d.style ? `<span class="srv-chip">${esc(t(`srv.style.${d.style}`))}</span>` : ''}`);

  const ipBox = (d) => (d.address
    ? `<div class="srv-ip"><code title="${esc(d.address)}">${esc(d.address)}</code><button type="button" class="srv-ip-copy" data-copy="${esc(d.address)}">${esc(t('srv.copyIp'))}</button></div>`
    : isUrl(d.discord) ? `<div class="srv-ip"><a class="srv-ip-copy srv-ip-discord" href="${esc(d.discord)}" target="_blank" rel="noopener noreferrer nofollow">Discord</a></div>` : '');

  // linha da lista: ícone e nome | banner e descrição | IP e números
  function row(d, pos) {
    const r = summarize(d.ratings);
    const icon = d.steam ? '' : iconOf(d);
    const banner = d.steam ? '' : bannerOf(d);
    const desc = d.steam ? '' : d.desc;
    const tag = d.steam ? `<span class="srv-boost-tag srv-official-tag">${esc(t('srv.steam.tag'))}</span>`
      : !isActive(d) ? `<span class="srv-boost-tag srv-inactive-tag">${esc(t('srv.active.tag'))}</span>` : '';
    return `<article class="srv-row${d.steam ? ' is-official is-steam' : ''}${!d.steam && !isActive(d) ? ' is-inactive' : ''}" data-open="${esc(d.id)}" tabindex="0" aria-label="${esc(d.name)}">
      <div class="srv-row-id">
        ${icon ? `<img class="srv-icon" src="${esc(icon)}" alt="" loading="lazy" />` : '<span class="srv-icon srv-icon-empty"></span>'}
        <strong class="srv-row-name">${d.password ? `<span class="srv-lock" role="img" aria-label="${esc(t('srv.locked.tag'))}" title="${esc(t('srv.locked.note'))}">&#128274;</span> ` : ''}${esc(d.name)}</strong>
        <span class="srv-row-pos">#${pos}</span>
        ${tag}
      </div>
      <div class="srv-row-mid">
        ${banner ? `<img class="srv-banner" src="${esc(banner)}" alt="" loading="lazy" />` : `<span class="srv-banner srv-banner-empty"><span>${esc(d.name)}</span></span>`}
        ${desc ? `<p class="srv-desc">${esc(desc.slice(0, 170))}${desc.length > 170 ? '...' : ''}</p>` : ''}
        <span class="srv-badges">${badges(d)}</span>
      </div>
      <div class="srv-row-side">
        ${ipBox(d)}
        ${liveHtml(d)}
        <ul class="srv-stats">
          ${d.steam ? '' : `<li>${starsDisplay(r.avg, r.count)}</li><li>${esc(t('social.commentsN', { n: commentCount(d) }))}</li>`}
          ${d.slots ? `<li>${esc(t('srv.slotsN', { n: d.slots }))}</li>` : ''}
        </ul>
        ${(d.tags || []).length ? `<span class="srv-tags">${d.tags.slice(0, 4).map((x) => `<i>#${esc(x)}</i>`).join('')}</span>` : ''}
      </div>
    </article>`;
  }

  const PAGE = 40;
  let shown = PAGE;
  const findAny = (id) => docs.find((x) => x.id === id) || steam.find((x) => x.id === id);
  const playersOf = (d) => { const s = d.steam ? d.live : live.get(addrKey(d)); return s?.online ? s.players : -1; };

  // texto onde a busca procura, guardado por idioma
  const hayCache = new WeakMap();
  function hayOf(d) {
    const lang = locale();
    const hit = hayCache.get(d);
    if (hit && hit.lang === lang) return hit.hay;
    const text = d.steam
      ? [d.name, d.address, d.live?.map, d.region, d.region ? t(`srv.reg.${d.region}`) : '', t('srv.steam.tag'), d.password ? t('srv.locked.tag') : '']
      : [d.name, d.desc, (d.tags || []).join(' '), d.lang, d.author, d.address, live.get(addrKey(d))?.name, d.mode, t(`srv.modeName.${d.mode}`),
        d.region, t(`srv.reg.${d.region}`), d.world ? t(`srv.world.${d.world}`) : '', d.style ? t(`srv.style.${d.style}`) : '', d.style];
    const hay = fuzzyText(text.filter(Boolean).join(' '));
    hayCache.set(d, { lang, hay });
    return hay;
  }

  function render() {
    const query = fuzzyQuery(qEl.value);
    const found = new Map();
    const hits = (d) => { if (!query.length) return true; const s = fuzzyScore(query, hayOf(d)); if (s) found.set(d, s); return s > 0; };
    const kind = kindEl.value;
    // senha: só a lista da Steam sabe; os cadastrados no site contam como "sem senha"
    // jogadores: "com jogadores" = online com 1 ou mais; "vazios" = online com 0 (offline ou sem status não entra)
    const people = peopleEl?.value || '';
    const pass = passEl?.value || '';
    const match = (d) => (!modeEl.value || d.mode === modeEl.value) && (!regionEl.value || d.region === regionEl.value)
      && (!worldEl.value || d.world === worldEl.value) && (!styleEl.value || d.style === styleEl.value)
      && (!pass || (pass === 'locked') === Boolean(d.password))
      && (!people || (people === 'some' ? playersOf(d) > 0 : playersOf(d) === 0));
    // inativos (sem confirmação há 60 dias) só aparecem para o próprio dono
    const community = kind === 'steam' ? [] : docs.filter((d) => (isActive(d) || isOwn(d)) && match(d) && hits(d));
    // servidores da Steam que já estão cadastrados no site não aparecem duas vezes
    const listed = new Set(docs.map(addrKey).filter(Boolean));
    const fromSteam = kind === 'community' ? [] : steam.filter((d) => !listed.has(String(d.address).toLowerCase()) && match(d) && hits(d));
    const list = [...community, ...fromSteam].map((d) => ({ d, r: summarize(d.ratings) }));
    list.sort((a, b) => {
      if (query.length) {
        const ea = isExact(query, found.get(a.d) || 0);
        const eb = isExact(query, found.get(b.d) || 0);
        if (ea !== eb) return ea ? -1 : 1;
      }
      if (sortEl.value === 'players') return playersOf(b.d) - playersOf(a.d) || score(b.d) - score(a.d);
      // nas outras ordens, os cadastrados vêm antes dos da Steam (que não têm avaliação nem data)
      if (Boolean(a.d.steam) !== Boolean(b.d.steam)) return a.d.steam ? 1 : -1;
      if (a.d.steam) return playersOf(b.d) - playersOf(a.d);
      if (sortEl.value === 'recent') return (b.d.createdAt?.seconds || 0) - (a.d.createdAt?.seconds || 0);
      if (sortEl.value === 'votes') return b.r.count - a.r.count || b.r.avg - a.r.avg;
      return score(b.d) - score(a.d);
    });
    count.textContent = fromSteam.length ? t('srv.countMixed', { n: list.length, o: fromSteam.length }) : t('srv.count', { n: list.length });
    grid.innerHTML = list.length ? `<div class="srv-list">${list.slice(0, shown).map(({ d }, i) => row(d, i + 1)).join('')}</div>
      ${list.length > shown ? `<button type="button" class="tier-btn srv-more" data-more-servers>${esc(t('srv.moreServers', { n: list.length - shown }))}</button>` : ''}`
      : `<p class="tier-muted">${esc(t('srv.empty'))}</p>`;
    watchMore();
    if (openId) renderViewer();
  }

  // rolagem infinita: quando o botão "Mostrar mais" chega perto da tela, mostra mais PAGE servidores
  // (só desenha os que aparecem; a lista toda fica na memória para a busca e os filtros)
  const moreObs = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
    if (!root.isConnected) { moreObs.disconnect(); return; }
    if (entries.some((e) => e.isIntersecting)) { shown += PAGE; render(); }
  }, { rootMargin: '600px 0px' }) : null;
  function watchMore() {
    if (!moreObs) return;
    moreObs.disconnect();
    const btn = grid.querySelector('[data-more-servers]');
    if (btn) moreObs.observe(btn);
  }

  // ---------------------------------------------------------------- janela do servidor
  function renderSteamViewer(d) {
    body.innerHTML = `
      <header class="srv-view-head">
        <div>
          <h2 id="srv-viewer-title">${esc(d.name)}</h2>
          <p class="tier-card-meta">${esc(t('srv.steam.by'))}</p>
        </div>
      </header>
      <div class="srv-badges">${badges(d)}<span class="srv-chip">${esc(t('srv.slotsN', { n: d.slots }))}</span></div>
      <div class="srv-view-ip">${ipBox(d)}${liveHtml(d, { full: true })}</div>
      ${d.password ? `<p class="srv-lock-note"><span aria-hidden="true">&#128274;</span> ${esc(t('srv.locked.note'))}</p>` : ''}
      <p class="tier-muted">${esc(t('srv.steam.note'))}</p>
      <p class="tier-muted">${esc(t('srv.steam.claim'))}</p>
      <div class="srv-links"><button type="button" class="tier-btn" data-act="link">${esc(t('social.copyLink'))}</button></div>`;
    viewer.hidden = false;
  }

  function renderViewer() {
    const d = findAny(openId);
    if (!d) { closeViewer(); return; }
    if (d.steam) { renderSteamViewer(d); return; }
    const own = isOwn(d);
    const r = summarize(d.ratings);
    const icon = iconOf(d);
    const banner = bannerOf(d);
    body.innerHTML = `
      ${banner ? `<img class="srv-banner srv-banner-lg" src="${esc(banner)}" alt="" />` : ''}
      <header class="srv-view-head">
        ${icon ? `<img class="srv-icon srv-icon-lg" src="${esc(icon)}" alt="" />` : ''}
        <div>
          <h2 id="srv-viewer-title">${esc(d.name)}</h2>
          ${starsDisplay(r.avg, r.count)}
          <p class="tier-card-meta">${esc(t('srv.by', { n: d.author || t('account.anonymous') }))}</p>
          ${dateLine(d, { tag: 'p' })}
        </div>
      </header>
      <div class="srv-badges">${badges(d)}${d.slots ? `<span class="srv-chip">${esc(t('srv.slotsN', { n: d.slots }))}</span>` : ''}</div>
      ${d.desc ? `<p class="srv-view-desc">${escLines(d.desc)}</p>` : ''}
      ${d.address ? `<div class="srv-view-ip">${ipBox(d)}${liveHtml(d, { full: true })}</div>` : ''}
      <div class="srv-links">
        ${isUrl(d.discord) ? `<a class="tier-btn primary" href="${esc(d.discord)}" target="_blank" rel="noopener noreferrer nofollow">Discord</a>` : ''}
        ${(d.links || []).filter((l) => isUrl(l?.url)).map((l) => `<a class="tier-btn" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer nofollow">${esc(l.label || t('srv.link'))}</a>`).join('')}
        <button type="button" class="tier-btn" data-act="link">${esc(t('social.copyLink'))}</button>
      </div>
      ${(d.tags || []).length ? `<p class="srv-tags">${d.tags.map((x) => `<i>#${esc(x)}</i>`).join('')}</p>` : ''}
      ${own ? activeBox(d) : ''}
      ${own ? `<div class="tier-viewer-actions">
        <button type="button" class="tier-btn" data-act="edit">${esc(t('srv.edit'))}</button>
        <button type="button" class="tier-btn danger" data-act="delete">${esc(t('tier.delete'))}</button>
      </div>` : ''}
      ${reviewsHtml(d, { title: t('srv.rateTitle'), ownText: t('srv.ownServer'), placeholder: t('srv.commentPlaceholder') })}`;
    viewer.hidden = false;
  }
  function activeBox(d) {
    const left = Math.ceil((activeUntil(d) - Date.now()) / DAY);
    const msg = left <= 0 ? t('srv.active.expired') : left <= 7 ? t('srv.active.soon', { n: left })
      : t('srv.active.until', { d: new Date(activeUntil(d)).toLocaleDateString(locale()) });
    return `<div class="srv-active-box${left <= 7 ? ' is-warn' : ''}">
      <p>${esc(msg)}</p>
      <button type="button" class="tier-btn${left <= 7 ? ' primary' : ''}" data-act="active">${esc(t('srv.active.confirm'))}</button>
    </div>`;
  }
  function closeViewer() { openId = null; viewer.hidden = true; body.innerHTML = ''; }
  function openServer(id) { openId = id; renderViewer(); viewer.querySelector('.tier-viewer-close')?.focus(); }

  // ---------------------------------------------------------------- formulário (novo / editar)
  async function renderForm(d = null) {
    openId = null;
    if (d) await loadMedia([d]).catch(() => {});
    const v = d || { mode: 'pve', region: 'SouthAmerica', world: 'rwg', style: 'vanilla', links: [], tags: [] };
    const m = d ? (mediaCache.get(d.id) || {}) : {};
    const opt = (list, cur, label) => list.map((x) => `<option value="${x}" ${x === cur ? 'selected' : ''}>${esc(label(x))}</option>`).join('');
    body.innerHTML = `
      <h2 id="srv-viewer-title">${esc(t(d ? 'srv.editTitle' : 'srv.addTitle'))}</h2>
      <form class="srv-form" data-form="${esc(d?.id || '')}">
        <div class="srv-form-icon">
          <span class="srv-icon srv-icon-lg" data-icon-preview>${m.icon || v.icon ? `<img src="${esc(m.icon || v.icon)}" alt="" />` : ''}</span>
          <div class="srv-form-media">
            <label class="tier-btn">${esc(t('srv.iconPick'))}<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" data-icon-file hidden /></label>
            ${helpTip(t('srv.iconHint', { kb: ICON_GIF_MAX / 1024 }))}
          </div>
          <input type="hidden" name="icon" value="${esc(v.icon || '')}" />
          <input type="hidden" name="iconAnim" value="${esc(m.icon || '')}" />
        </div>
        <div class="srv-form-banner">
          <span class="srv-banner srv-banner-empty" data-banner-preview>${m.banner ? `<img src="${esc(m.banner)}" alt="" />` : `<span>${esc(t('srv.bannerNone'))}</span>`}</span>
          <div class="srv-form-media">
            <label class="tier-btn">${esc(t('srv.bannerPick'))}<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" data-banner-file hidden /></label>
            <button type="button" class="tier-btn" data-banner-clear ${m.banner ? '' : 'hidden'}>${esc(t('srv.bannerRemove'))}</button>
            ${helpTip(t('srv.bannerHint', { kb: BANNER_GIF_MAX / 1024 }))}
          </div>
          <input type="hidden" name="banner" value="${esc(m.banner || '')}" />
        </div>
        <label><span>${esc(t('srv.fName'))} *</span><input class="tier-entry-input" name="name" maxlength="60" required value="${esc(v.name || '')}" /></label>
        <label><span>${esc(t('srv.fDesc'))}</span><textarea class="tier-entry-input tier-textarea" name="desc" maxlength="1000" rows="4" placeholder="${esc(t('srv.fDescPh'))}">${esc(v.desc || '')}</textarea></label>
        <div class="srv-form-row">
          <label><span>${esc(t('srv.mode'))} *</span><select class="tier-entry-input" name="mode">${opt(MODES, v.mode, (x) => t(`srv.modeName.${x}`))}</select></label>
          <label><span>${esc(t('srv.region'))} *</span><select class="tier-entry-input" name="region">${opt(REGIONS, v.region, (x) => t(`srv.reg.${x}`))}</select></label>
          <label><span>${esc(t('srv.fWorld'))}</span><select class="tier-entry-input" name="world">${opt(WORLDS, v.world, (x) => t(`srv.world.${x}`))}</select></label>
          <label><span>${esc(t('srv.fStyle'))}</span><select class="tier-entry-input" name="style">${opt(STYLES, v.style, (x) => t(`srv.style.${x}`))}</select></label>
          <label><span>${esc(t('srv.fLang'))}</span><input class="tier-entry-input" name="lang" maxlength="20" placeholder="PT-BR" value="${esc(v.lang || '')}" /></label>
          <label><span>${esc(t('srv.fSlots'))}</span><input class="tier-entry-input" name="slots" type="number" min="0" max="500" value="${esc(v.slots || '')}" /></label>
        </div>
        <label><span>${esc(t('srv.fDiscord'))}</span><input class="tier-entry-input" name="discord" maxlength="200" placeholder="https://discord.gg/..." value="${esc(v.discord || '')}" /></label>
        ${[0, 1].map((i) => `<div class="srv-form-row srv-form-link">
          <label><span>${esc(t('srv.fLinkLabel', { n: i + 1 }))}</span><input class="tier-entry-input" name="linkLabel${i}" maxlength="30" placeholder="${esc(t('srv.fLinkLabelPh'))}" value="${esc(v.links?.[i]?.label || '')}" /></label>
          <label><span>${esc(t('srv.fLinkUrl', { n: i + 1 }))}</span><input class="tier-entry-input" name="linkUrl${i}" maxlength="200" placeholder="https://..." value="${esc(v.links?.[i]?.url || '')}" /></label>
        </div>`).join('')}
        <div class="srv-form-row">
          <label><span>${esc(t('srv.fAddress'))}${helpTip(t('srv.fAddressHint'))}</span><input class="tier-entry-input" name="address" maxlength="80" placeholder="123.45.67.89:26900" value="${esc(v.address || '')}" /></label>
          <label><span>${esc(t('srv.fTags'))}</span><input class="tier-entry-input" name="tags" maxlength="130" placeholder="${esc(t('srv.fTagsPh'))}" value="${esc((v.tags || []).join(', '))}" /></label>
        </div>
        <div class="tier-publish-actions">
          <button type="submit" class="tier-btn primary">${esc(t(d ? 'srv.save' : 'srv.publish'))}</button>
          <span class="tier-muted" data-form-status aria-live="polite"></span>
        </div>
      </form>`;
    viewer.hidden = false;
  }

  async function saveForm(form) {
    const st = form.querySelector('[data-form-status]');
    const u = await requireUser();
    if (!u) return;
    const f = form.elements;
    const links = [0, 1].map((i) => ({ label: f[`linkLabel${i}`].value.trim().slice(0, 30), url: f[`linkUrl${i}`].value.trim() })).filter((l) => l.url);
    const discord = f.discord.value.trim();
    if ((discord && !isUrl(discord)) || links.some((l) => !isUrl(l.url))) { st.textContent = t('srv.badUrl'); return; }
    const iconAnim = f.iconAnim.value.length <= ICON_MEDIA_MAX ? f.iconAnim.value : '';
    const banner = f.banner.value.length <= BANNER_MEDIA_MAX ? f.banner.value : '';
    const hasMedia = Boolean(iconAnim || banner);
    const data = {
      uid: u.uid,
      author: publicName(u),
      name: f.name.value.trim().slice(0, 60),
      desc: f.desc.value.trim().slice(0, 1000),
      icon: f.icon.value.length <= 70000 ? f.icon.value : '',
      discord,
      links,
      mode: MODES.includes(f.mode.value) ? f.mode.value : 'pve',
      region: REGIONS.includes(f.region.value) ? f.region.value : 'SouthAmerica',
      lang: f.lang.value.trim().slice(0, 20),
      world: WORLDS.includes(f.world.value) ? f.world.value : 'rwg',
      style: STYLES.includes(f.style.value) ? f.style.value : 'vanilla',
      slots: Math.max(0, Math.min(500, Math.round(Number(f.slots.value) || 0))),
      address: f.address.value.trim().slice(0, 80),
      tags: f.tags.value.split(',').map((x) => x.trim().replace(/^#/, '').slice(0, 20)).filter(Boolean).slice(0, 6)
    };
    if (hasMedia) data.media = Date.now();
    if (!data.name) { st.textContent = t('srv.needName'); return; }
    const editId = form.dataset.form;
    const maxPer = config.maxPerUser || 3;
    if (!editId && docs.filter((d) => d.uid === u.uid).length >= maxPer) { st.textContent = t('srv.maxReached', { n: maxPer }); return; }
    st.textContent = t('account.syncing');
    try {
      const fb = await loadFirebase();
      const { doc, setDoc, deleteDoc, serverTimestamp } = fb.store;
      // id com vaga (uid_1 a uid_5): as regras do banco limitam quantos servidores cada conta cadastra
      const id = editId || await freeSlotId(COLL.servers, u.uid, 5);
      if (!id) { st.textContent = t('srv.maxReached', { n: maxPer }); return; }
      const old = editId ? (docs.find((d) => d.id === editId) || {}) : null;
      if (old) {
        const full = { ...data, ratings: old.ratings || {}, createdAt: old.createdAt || serverTimestamp(), updatedAt: serverTimestamp() };
        if (old.replies) full.replies = old.replies;
        await setDoc(doc(fb.db, COLL.servers, id), full);
      } else {
        await setDoc(doc(fb.db, COLL.servers, id), { ...data, ratings: {}, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      }
      // imagens grandes: documento à parte (gravado depois do servidor, porque as regras conferem o dono nele)
      if (hasMedia) {
        await setDoc(doc(fb.db, COLL.serverMedia, id), { uid: u.uid, icon: iconAnim, banner, updatedAt: serverTimestamp() });
        mediaCache.set(id, { v: data.media, icon: iconAnim, banner });
      } else if (old?.media) {
        await deleteDoc(doc(fb.db, COLL.serverMedia, id)).catch(() => {});
        mediaCache.delete(id);
      }
      closeViewer();
      say(t(editId ? 'srv.saved' : 'srv.published'));
      await load();
    } catch (e) {
      console.warn('save server', e);
      st.textContent = t('tier.saveError');
    }
  }

  // ---------------------------------------------------------------- eventos
  const onListClick = (e) => {
    const cp = e.target.closest('[data-copy]');
    if (cp) { e.stopPropagation(); copyText(cp.dataset.copy, cp); return; }
    if (e.target.closest('[data-more-servers]')) { shown += PAGE; render(); return; }
    if (e.target.closest('a')) return;
    const b = e.target.closest('[data-open]');
    if (b) openServer(b.dataset.open);
  };
  filters.forEach((el) => el.addEventListener('input', () => { shown = PAGE; render(); }));
  grid.addEventListener('click', onListClick);
  grid.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-open]')) { e.preventDefault(); openServer(e.target.dataset.open); }
  });
  $('#srv-add').addEventListener('click', async () => { if (await requireUser()) renderForm(); });

  bindModal(viewer, closeViewer);
  bindReviews(viewer, {
    coll: COLL.servers,
    getDoc: () => docs.find((x) => x.id === openId),
    ownerExtra: (fb) => ({ updatedAt: fb.store.serverTimestamp() }), // toda edição do dono confirma que está ativo
    onChange: () => render()
  });

  viewer.addEventListener('click', async (e) => {
    const cp = e.target.closest('[data-copy]');
    if (cp) { copyText(cp.dataset.copy, cp); return; }
    if (e.target.closest('[data-banner-clear]')) {
      const form = e.target.closest('form');
      form.elements.banner.value = '';
      form.querySelector('[data-banner-preview]').innerHTML = `<span>${esc(t('srv.bannerNone'))}</span>`;
      e.target.closest('[data-banner-clear]').hidden = true;
      return;
    }
    const btn = e.target.closest('[data-act]');
    const d = findAny(openId);
    if (!btn || !d) return;
    const act = btn.dataset.act;
    if (act === 'link') { copyText(`${location.origin}${location.pathname}#servidores?id=${encodeURIComponent(d.id)}`, btn); return; }
    if (d.steam) return;
    if (act === 'edit') renderForm(d);
    if (act === 'active') {
      try {
        const fb = await loadFirebase();
        await fb.store.updateDoc(fb.store.doc(fb.db, COLL.servers, d.id), { updatedAt: fb.store.serverTimestamp() });
        d.updatedAt = { seconds: Math.floor(Date.now() / 1000) };
        say(t('srv.active.done', { days: ACTIVE_DAYS }));
        render();
      } catch (err) {
        console.warn('active server', err);
        alert(t('tier.saveError'));
      }
    }
    if (act === 'delete' && window.confirm(t('srv.deleteConfirm', { n: d.name }))) {
      try {
        const fb = await loadFirebase();
        if (d.media) await fb.store.deleteDoc(fb.store.doc(fb.db, COLL.serverMedia, d.id)).catch(() => {});
        await fb.store.deleteDoc(fb.store.doc(fb.db, COLL.servers, d.id));
        mediaCache.delete(d.id);
        closeViewer();
        await load();
      } catch (err) {
        console.warn('delete server', err);
        alert(t('tier.saveError'));
      }
    }
  });
  viewer.addEventListener('change', async (e) => {
    const iconInp = e.target.closest('[data-icon-file]');
    const bannerInp = e.target.closest('[data-banner-file]');
    if (!iconInp && !bannerInp) return;
    const form = e.target.closest('form');
    const st = form.querySelector('[data-form-status]');
    try {
      st.textContent = '';
      if (iconInp) {
        const { still, anim } = await iconFromFile(iconInp.files[0]);
        form.elements.icon.value = still;
        form.elements.iconAnim.value = anim;
        form.querySelector('[data-icon-preview]').innerHTML = `<img src="${esc(anim || still)}" alt="" />`;
      } else {
        const url = await bannerFromFile(bannerInp.files[0]);
        form.elements.banner.value = url;
        form.querySelector('[data-banner-preview]').innerHTML = `<img src="${esc(url)}" alt="" />`;
        form.querySelector('[data-banner-clear]').hidden = false;
      }
    } catch (x) {
      st.textContent = x.message === 'gifSize' ? t('srv.gifTooBig', { kb: (iconInp ? ICON_GIF_MAX : BANNER_GIF_MAX) / 1024 }) : t('srv.iconError');
    } finally {
      e.target.value = '';
    }
  });
  viewer.addEventListener('submit', (e) => {
    const form = e.target;
    if (form.closest('[data-social]')) return; // avaliações: social.js
    e.preventDefault();
    if (form.matches('[data-form]')) saveForm(form);
  });
  const unsub = onUser(() => {
    if (!root.isConnected) { unsub(); return; }
    if (docs.length) render(); else if (openId) renderViewer();
  });
  loadSteam();
  await load();
  // link direto: #servidores?id=ID (usado também pela página Comunidade)
  const linked = params?.get('id');
  if (linked && docs.some((d) => d.id === linked)) openServer(linked);
}
