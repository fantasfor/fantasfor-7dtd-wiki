// Página inicial: 3 servidores em destaque (igual à Soulmask Fantasfor Wiki), logo abaixo das builds e tier lists.
// Junta os cadastrados no site (Firestore 7dtd_servers) e os mais cheios da lista pública da Steam
// (Worker gdmbot-loja, /steamServers?game=7dtd). Ordem: maior apoio (boost) primeiro; depois mais jogadores agora.
// Esconde inativos (sem confirmação há 60 dias) e prefere os online. Carrega em segundo plano.
import { t } from '../i18n.js';
import { esc } from '../data.js';
import { loadFirebase, COLL } from '../cloud.js';

const API = 'https://gdmbot-loja.gdmbot-loja.workers.dev/api';
const ACTIVE_DAYS = 60;
const SHOW = 3;

const getJson = (url) => fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null);
const addrKey = (d) => (/^[a-z0-9.-]+:\d{1,5}$/i.test(String(d.address || '').trim()) ? String(d.address).trim().toLowerCase() : '');
const lastCheck = (d) => ((d.updatedAt?.seconds || d.createdAt?.seconds || 0) * 1000);

async function communityServers() {
  try {
    const fb = await loadFirebase();
    const { collection, query, where, orderBy, limit, getDocs } = fb.store;
    const coll = collection(fb.db, COLL.servers);
    const [recent, boosted] = await Promise.all([
      getDocs(query(coll, orderBy('updatedAt', 'desc'), limit(100))),
      getDocs(query(coll, where('boost', '>', 0), orderBy('boost', 'desc'), limit(20))).catch(() => null)
    ]);
    const byId = new Map();
    [...recent.docs, ...(boosted ? boosted.docs : [])].forEach((d) => byId.set(d.id, { id: d.id, ...d.data() }));
    const since = Date.now() - ACTIVE_DAYS * 24 * 3600 * 1000;
    return [...byId.values()].filter((d) => lastCheck(d) > since);
  } catch (e) {
    console.warn('home servers', e);
    return [];
  }
}

async function load() {
  const [community, steam] = await Promise.all([communityServers(), getJson(`${API}/steamServers?game=7dtd`)]);
  const keys = [...new Set(community.map(addrKey).filter(Boolean))].slice(0, 30);
  const status = keys.length ? (await getJson(`${API}/serverStatus?game=7dtd&addrs=${encodeURIComponent(keys.join(','))}`))?.servers || {} : {};
  const mine = new Set(keys);
  const items = community.map((d) => {
    const s = status[addrKey(d)];
    return {
      id: d.id, name: d.name, icon: d.icon || '', boost: Number(d.boost) || 0, region: d.region, mode: d.mode,
      online: s ? s.online : null, players: s?.online ? s.players : -1, max: s?.maxPlayers || d.slots || 0
    };
  });
  // os mais cheios da Steam (sem repetir os que já estão cadastrados no site)
  (steam?.servers || []).slice(0, 10).forEach((s) => {
    if (!s.addr || mine.has(String(s.addr).toLowerCase())) return;
    items.push({
      id: `steam:${s.addr}`, steam: true, name: String(s.name || ''), icon: '', boost: 0, region: '', mode: '',
      online: true, players: Number(s.players) || 0, max: Number(s.maxPlayers) || 0
    });
  });
  const online = items.filter((x) => x.online);
  const pool = online.length >= SHOW ? online : [...online, ...items.filter((x) => !x.online)];
  return pool.sort((a, b) => b.boost - a.boost || b.players - a.players).slice(0, SHOW);
}

function card(x) {
  const state = x.online === true ? 'is-on' : x.online === false ? 'is-off' : 'is-wait';
  const label = x.online === true ? t('srv.live.online') : x.online === false ? t('srv.live.offline') : t('srv.live.unknown');
  return `<a class="home-srv-card${x.boost ? ' is-boosted' : ''}${x.steam ? ' is-official' : ''}" href="#servidores?id=${encodeURIComponent(x.id)}">
    ${x.icon ? `<img class="home-srv-icon" src="${esc(x.icon)}" alt="" loading="lazy" />` : '<span class="home-srv-icon"></span>'}
    <span class="home-srv-body">
      <strong class="home-srv-name">${esc(x.name)}</strong>
      <span class="home-srv-meta">
        <span class="srv-live ${state}"><span class="srv-dot"></span>${esc(label)}</span>
        ${x.players >= 0 ? `<span class="home-srv-players">${esc(t('srv.live.players', { n: x.players, max: x.max || '?' }))}</span>` : ''}
      </span>
      <span class="home-srv-tags">
        ${x.steam ? `<span class="srv-chip srv-chip-official">${esc(t('srv.steam.tag'))}</span>` : ''}
        ${x.boost ? `<span class="srv-chip home-srv-boost">${esc(t('home.servers.supporter'))}</span>` : ''}
        ${x.mode ? `<span class="srv-mode srv-mode-${esc(x.mode)}">${esc(t(`srv.modeName.${x.mode}`))}</span>` : ''}
        ${x.region ? `<span class="srv-chip">${esc(t(`srv.reg.${x.region}`))}</span>` : ''}
      </span>
    </span>
  </a>`;
}

export function initHomeServers(root) {
  const box = (root.closest('.view') || document).querySelector('#home-servers');
  if (!box) return;
  const list = box.querySelector('[data-list]');
  list.innerHTML = `<p class="tier-muted">${esc(t('site.loading'))}</p>`;
  box.hidden = false;
  load().then((top) => {
    if (!box.isConnected) return;
    if (!top.length) { box.hidden = true; return; }
    list.innerHTML = top.map(card).join('');
  }).catch((e) => {
    console.warn('home servers', e);
    box.hidden = true;
  });
}
