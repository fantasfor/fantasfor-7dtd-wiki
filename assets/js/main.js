import { initUI } from './ui.js';
import { t, tCount, pick, getLang, setLang, applyI18n, locale } from './i18n.js';
import { loadData, esc, normalize, moreBlock } from './data.js';
import { trackPageView } from './analytics.js';
import { initFavorites, initHomeFavGrid } from './favorites.js';
// conta (login Google), Comunidade, Tier List e Servidores (coleções 7dtd_* no Firebase)
import { initCloud, mountAccountWidget } from './cloud.js';
import { setupSidebarSearch } from './search.js';
import { initHelpTips } from './help-tip.js';
import { initSidebarCollapse } from './sidebar-collapse.js';
import { addVersionBadge, addHomeVersion } from './game-version.js?v=7d-30';

// ícone de cada página na barra recolhida: os mesmos da navegação rápida da página inicial
// (as páginas sem cartão lá usam o ícone de reserva de sidebar-collapse.js)
const NAV_ICONS = {
  itens: 'itens', bancada: 'bancada', mapa: 'mapa', 'builder-maker': 'builder-maker', 'bancada-armas': 'bancada-armas',
  armas: 'armas', armaduras: 'armaduras', alimentos: 'alimentos', zumbis: 'zumbis', animais: 'animais',
  habilidades: 'habilidades', 'livros-revistas': 'livros', apoie: 'apoie', mods: 'mods', reportar: 'reportar'
};
const navIcon = (p) => (NAV_ICONS[p] ? `assets/img/home-icons/${NAV_ICONS[p]}.webp?v=w1` : '');

const SITE_NAME = '7 Days to Die Fantasfor Wiki';

// página -> função de inicialização (recebe o elemento raiz e os parâmetros da URL)
// módulos das páginas: cada um só é baixado quando a página abre (antes vinham todos juntos com o main.js)
const pageModule = (path, name) => (...args) => import(path).then((m) => m[name](...args));
const page_initItemsPage = pageModule('./pages/items.js?v=7d-28', 'initItemsPage');
const page_initWorkbenchPage = pageModule('./pages/workbench.js?v=7d-27', 'initWorkbenchPage');
const page_initWeaponsPage = pageModule('./pages/weapons.js', 'initWeaponsPage');
const page_initArmorsPage = pageModule('./pages/armors.js', 'initArmorsPage');
const page_initFoodsPage = pageModule('./pages/foods.js', 'initFoodsPage');
const page_initCreaturesPage = pageModule('./pages/creatures.js', 'initCreaturesPage');
const page_initPerksPage = pageModule('./pages/perks.js', 'initPerksPage');
const page_initBooksMagazinesPage = pageModule('./pages/books-magazines.js?v=7d-28', 'initBooksMagazinesPage');
const page_initMapPage = pageModule('./pages/map.js?v=7d-28', 'initMapPage');
const page_initGunsmithPage = pageModule('./pages/gunsmith.js?v=7d-27', 'initGunsmithPage');
const page_initSupportPage = pageModule('./pages/support.js?v=7d-25', 'initSupportPage');
const page_initBuilderPage = pageModule('./pages/builder.js?v=7d-28', 'initBuilderPage');
const page_initReportPage = pageModule('./pages/report.js?v=rf1', 'initReportPage');
const page_initConstructionPage = pageModule('./pages/construction.js', 'initConstructionPage');
const page_initCookingPage = pageModule('./pages/cooking.js', 'initCookingPage');
const page_initTradersPage = pageModule('./pages/traders.js?v=7d-28', 'initTradersPage');
const page_initResourcesPage = pageModule('./pages/resources.js', 'initResourcesPage');
const page_initSalvagePage = pageModule('./pages/salvage.js', 'initSalvagePage');
const page_initPoisPage = pageModule('./pages/pois.js?v=7d-28', 'initPoisPage');
const page_initCommandsPage = pageModule('./pages/commands.js', 'initCommandsPage');
const page_initHordePage = pageModule('./pages/horde.js?v=7d-28', 'initHordePage');
const page_initTierListPage = pageModule('./pages/tierlist.js', 'initTierListPage');
const page_initCommunityPage = pageModule('./pages/community.js', 'initCommunityPage');
const page_initServersPage = pageModule('./pages/servers.js?v=7d-29', 'initServersPage');
const page_initHomeCommunity = pageModule('./pages/home-community.js', 'initHomeCommunity');
const page_initHomeServers = pageModule('./pages/home-servers.js?v=7d-30', 'initHomeServers');
const page_initMechanicsPage = pageModule('./pages/mechanics.js?v=7d-28', 'initMechanicsPage');

const PAGE_INIT = {
  itens: page_initItemsPage,
  mods: (root, params) => page_initItemsPage(root, params, { fixedCat: 'mod' }),
  bancada: page_initWorkbenchPage,
  armas: page_initWeaponsPage,
  armaduras: page_initArmorsPage,
  alimentos: page_initFoodsPage,
  zumbis: (root, params) => page_initCreaturesPage(root, params, 'zombie'),
  animais: (root, params) => page_initCreaturesPage(root, params, 'animal'),
  habilidades: page_initPerksPage,
  'livros-revistas': page_initBooksMagazinesPage,
  mapa: page_initMapPage,
  'bancada-armas': page_initGunsmithPage,
  apoie: page_initSupportPage,
  'builder-maker': page_initBuilderPage,
  reportar: page_initReportPage,
  construcao: page_initConstructionPage,
  cozinha: page_initCookingPage,
  comerciantes: page_initTradersPage,
  recursos: page_initResourcesPage,
  sucatear: page_initSalvagePage,
  pois: page_initPoisPage,
  comandos: page_initCommandsPage,
  horda: page_initHordePage,
  'tier-list': page_initTierListPage,
  comunidade: page_initCommunityPage,
  servidores: page_initServersPage,
  eletricidade: (root, params) => page_initMechanicsPage(root, params, 'power'),
  agricultura: (root, params) => page_initMechanicsPage(root, params, 'farm'),
  clima: (root, params) => page_initMechanicsPage(root, params, 'weather'),
  veiculos: (root, params) => page_initMechanicsPage(root, params, 'vehicles'),
  home: (root) => { initHomeFavGrid(); page_initHomeCommunity(root); page_initHomeServers(root); return initHome(root); } // favoritas primeiro na grade + builds/tier lists + servidores em destaque
};

async function fetchHTML(path) {
  const r = await fetch(path, { cache: 'no-store' });
  if (!r.ok) throw new Error('fetch failed');
  return await r.text();
}

// "#itens?item=XYZ" -> "itens" (o que vem depois do "?" são parâmetros da página)
function currentPageName() {
  return (location.hash || '#home').replace('#', '').split('?')[0] || 'home';
}

function hashParams() {
  return new URLSearchParams(location.hash.split('?')[1] || '');
}
window.getHashParams = hashParams;

// Páginas de entrada para o Google (mapa.html, itens.html... geradas por tools/build_seo.py):
// mostram a seção do nome do arquivo e o endereço volta para o formato do site (./#mapa).
function adoptLandingPage() {
  const file = (location.pathname.split('/').pop() || '').replace(/\.html$/, '');
  if (location.hash || !file || file === 'index') return;
  history.replaceState(null, '', `./${location.search}#${file}`);
}
adoptLandingPage();
// título feito para o Google (tools/build_seo.py) da página por onde a pessoa entrou: fica nela
const SEO_TITLE = { page: currentPageName(), title: document.title };

// ------------------------------------------------------------------ busca global
// assets/js/search.js (índice assets/data/search-index.json, gerado por tools/build_search.py)

// ------------------------------------------------------------------ menu em ordem alfabética (no idioma atual)
function sortSidebar() {
  document.querySelectorAll('#site-sidebar .nav-list[data-sort="alpha"]').forEach((ul) => {
    [...ul.children]
      .sort((a, b) => a.textContent.trim().localeCompare(b.textContent.trim(), locale(), { sensitivity: 'base' }))
      .forEach((li) => ul.appendChild(li));
  });
}

// ------------------------------------------------------------------ rodapé (direitos autorais)
function renderFooter() {
  const f = document.querySelector('#site-footer');
  if (!f) return;
  const year = new Date().getFullYear();
  f.innerHTML = `
    <p class="site-footer-main">${esc(t('footer.copyright', { year }))}</p>
    <p>${esc(t('footer.rights'))}</p>
    <p>${esc(t('footer.game'))}</p>`;
}

// ------------------------------------------------------------------ idioma
function setupLangSwitch() {
  const update = () => document.querySelectorAll('.lang-switch-btn').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.lang === getLang()));
  });
  document.querySelectorAll('.lang-switch-btn').forEach((b) => b.addEventListener('click', () => setLang(b.dataset.lang)));
  update();
  window.addEventListener('langchange', () => {
    update();
    applyI18n(document.querySelector('#site-sidebar'));
    sortSidebar();
    renderFooter();
    updateDocumentTitle();
    loadPageFromHash({ keepScroll: true });
  });
}

function pageLabelTitle() {
  const link = document.querySelector(`a.nav-link[data-page="${currentPageName()}"]`);
  return link && currentPageName() !== 'home' ? `${link.textContent.trim()} — ${SITE_NAME}` : SITE_NAME;
}

function updateDocumentTitle() {
  if (currentPageName() === SEO_TITLE.page && SEO_TITLE.title && SEO_TITLE.title !== SITE_NAME) { document.title = SEO_TITLE.title; return; }
  document.title = pageLabelTitle();
}

// ------------------------------------------------------------------ troca de conteúdo
async function swapContent(html, token = loadToken) {
  const container = document.querySelector('#page-content');
  if (!container) return null;
  const oldView = container.querySelector('.view');
  if (oldView) {
    oldView.classList.add('view-exit');
    requestAnimationFrame(() => oldView.classList.add('view-exit-active'));
    await new Promise((res) => {
      const timeout = setTimeout(res, 300);
      oldView.addEventListener('transitionend', () => { clearTimeout(timeout); res(); }, { once: true });
    });
  }
  // se outra navegação começou enquanto a página antiga saía, deixa a mais nova desenhar a dela
  if (token !== loadToken) return null;
  container.innerHTML = `<div class="view view-enter">${html}</div>`;
  const view = container.querySelector('.view');
  applyI18n(view);
  requestAnimationFrame(() => view.classList.add('view-enter-active'));
  await new Promise((res) => {
    const timeout = setTimeout(res, 300);
    view.addEventListener('transitionend', () => { clearTimeout(timeout); res(); }, { once: true });
  });
  view.classList.remove('view-enter', 'view-enter-active');
  return view;
}

let loadToken = 0;
// páginas que foram juntadas: o endereço antigo abre a página nova já no filtro certo
const ROUTE_ALIASES = { livros: ['livros-revistas', 'tipo', 'livros'], revistas: ['livros-revistas', 'tipo', 'revistas'] };
function applyRouteAlias() {
  const a = ROUTE_ALIASES[currentPageName()];
  if (!a) return;
  const p = hashParams();
  p.set(a[1], a[2]);
  history.replaceState(null, '', `#${a[0]}?${p}`);
}

async function loadPageFromHash(opts = {}) {
  const token = ++loadToken;
  applyRouteAlias();
  let page = currentPageName();
  document.querySelectorAll('a.nav-link').forEach((n) => n.classList.toggle('active', n.dataset.page === page));
  let view;
  try {
    view = await swapContent(await fetchHTML(`pages/${page}.html`), token);
  } catch (e) {
    console.warn('page load failed, loading home', e);
    page = 'home';
    view = await swapContent(await fetchHTML('pages/home.html'), token);
    document.querySelectorAll('a.nav-link').forEach((n) => n.classList.toggle('active', n.dataset.page === 'home'));
    history.replaceState(null, '', '#home');
  }
  if (token !== loadToken || !view) return;
  updateDocumentTitle();
  trackPageView(page, pageLabelTitle());
  const init = PAGE_INIT[page];
  if (init) {
    const root = view.firstElementChild || view;
    try {
      await init(root, hashParams());
      addVersionBadge(root, page); // selo "Dados da versão X" (game-version.js)
    } catch (e) {
      console.error('init', page, e);
    }
  }
  if (!opts.keepScroll) window.scrollTo({ top: 0, behavior: 'smooth' });
}

window.addEventListener('hashchange', () => loadPageFromHash());

document.body.addEventListener('click', (ev) => {
  if (ev.defaultPrevented) return; // outro código já cuidou do clique (ex.: resultado da busca)
  if (ev.button !== 0 || ev.ctrlKey || ev.metaKey || ev.shiftKey) return; // nova aba: segue o link normal
  const anchor = ev.target.closest('a[href^="#"], a.nav-link[data-page]');
  if (!anchor || anchor.closest('.item-modal') && !anchor.getAttribute('href')?.startsWith('#')) return;
  if (anchor.matches('.leaflet-container a:not([data-page])') && !/^#[a-z]/.test(anchor.getAttribute('href') || '') ) return;
  if (anchor.classList.contains('leaflet-popup-close-button') || anchor.closest('.leaflet-control')) return; // botões do mapa
  const href = anchor.getAttribute('href') || '';
  if (href === '#' || anchor.dataset.itemLink) return;
  ev.preventDefault();
  const target = anchor.dataset.page ? `#${anchor.dataset.page}` : href;
  if (location.hash === target) loadPageFromHash(); else location.hash = target;
});

// ------------------------------------------------------------------ home: feeds, números e notas
const stripEmoji = (s) => String(s || '').replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}]/gu, '').replace(/\s{2,}/g, ' ').trim();
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString(locale()) : '');

// o feed passa por um serviço de terceiros (rss2json): link e imagem só se forem https://
// (um "javascript:..." vindo de um serviço invadido rodaria código no site ao clicar)
const httpsOnly = (u) => (/^https:\/\/[^\s<>"']+$/i.test(String(u || '').trim()) ? String(u).trim() : '');

function createFeedItem(item) {
  item = { ...item, thumbnail: httpsOnly(item.thumbnail), url: httpsOnly(item.url) || STEAM_APP };
  const li = document.createElement('li');
  li.className = 'home-feed-item';
  const title = stripEmoji(item.title);
  li.innerHTML = `
    ${item.thumbnail
      ? `<img class="home-feed-item-thumb" src="${esc(item.thumbnail)}" alt="${esc(title)}">`
      : `<img class="home-feed-item-icon" src="${esc(item.icon)}" alt="">`}
    <div class="home-feed-item-body">
      <h3 class="home-feed-item-title">${esc(title)}</h3>
      <span class="home-feed-item-date">${esc(item.date)}</span>
    </div>
    <a class="home-feed-item-button" href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">${esc(item.buttonText)}</a>`;
  return li;
}

async function fetchRss2JsonFeed(feedUrl) {
  const res = await fetch(`https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(feedUrl)}`);
  if (!res.ok) throw new Error('rss2json failed');
  const data = await res.json();
  if (data.status !== 'ok' || !Array.isArray(data.items)) throw new Error('rss2json invalid');
  return data.items;
}

const STEAM_APP = 'https://store.steampowered.com/app/251570/';
async function fetchSteamFeed() {
  const base = { icon: 'assets/img/nav-hexagon.svg', buttonText: t('home.seeNews') };
  try {
    const items = await fetchRss2JsonFeed('https://store.steampowered.com/feeds/news/app/251570/');
    if (!items.length) throw new Error('empty');
    return items.slice(0, 3).map((item) => ({
      ...base,
      thumbnail: item.thumbnail || item.enclosure?.link || '',
      title: item.title || t('home.noTitle'),
      date: fmtDate(item.pubDate),
      url: item.link || STEAM_APP
    }));
  } catch (e) {
    console.warn('fetchSteamFeed', e);
    return [{ ...base, title: t('home.steamFail'), date: '', url: STEAM_APP, buttonText: t('home.seeSteam') }];
  }
}

const CHANNEL = 'https://www.youtube.com/@GDMFantasfor';
async function fetchYouTubeFeed() {
  const base = { icon: 'assets/img/nav-hexagon.svg', buttonText: t('home.seeVideo') };
  try {
    const items = await fetchRss2JsonFeed('https://www.youtube.com/feeds/videos.xml?channel_id=UCUNx7vQ1iTmU_YIvCsApGPw');
    if (!items.length) throw new Error('empty');
    return items.slice(0, 4).map((item) => {
      let id = '';
      try { id = new URL(item.link).searchParams.get('v') || ''; } catch (e) { /* link inválido */ }
      return { ...base, thumbnail: id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : '', title: item.title || t('home.noTitle'), date: fmtDate(item.pubDate), url: item.link || CHANNEL };
    });
  } catch (e) {
    console.warn('fetchYouTubeFeed', e);
    return [{ ...base, title: t('home.youtubeFail'), date: '', url: CHANNEL, buttonText: t('home.seeChannel') }];
  }
}

async function renderHomeFeeds(root) {
  const steam = root.querySelector('#game-feed');
  const yt = root.querySelector('#youtube-feed');
  if (!steam || !yt) return;
  steam.innerHTML = `<li class="home-feed-loading">${esc(t('home.loadingSteam'))}</li>`;
  yt.innerHTML = `<li class="home-feed-loading">${esc(t('home.loadingYoutube'))}</li>`;
  const [s, y] = await Promise.all([fetchSteamFeed(), fetchYouTubeFeed()]);
  steam.innerHTML = '';
  s.forEach((item) => steam.appendChild(createFeedItem(item)));
  yt.innerHTML = '';
  y.forEach((item) => yt.appendChild(createFeedItem(item)));
}

async function renderHomeStats(root) {
  const el = root.querySelector('#home-stats');
  if (!el) return;
  addHomeVersion(el); // versão do jogo embaixo dos números (game-version.js)
  try {
    // stats.json (tools/build_stats.py) tem só as contagens; sem ele, conta pelos arquivos completos
    const s = await loadData('stats').catch(() => null);
    if (s) { el.textContent = t('home.stats', s); return; }
    const [items, recipes, creatures, perks] = await Promise.all([loadData('items'), loadData('recipes'), loadData('creatures'), loadData('perks')]);
    el.textContent = t('home.stats', {
      items: items.length,
      recipes: recipes.length,
      zombies: creatures.filter((c) => c.kind === 'zombie').length,
      perks: perks.reduce((n, a) => n + a.skills.reduce((m, s) => m + s.perks.length, 0), 0)
    });
  } catch (e) { el.textContent = ''; }
}

// notas de atualização do site: assets/data/updates.json (pt/en), mais nova primeiro
async function renderHomeUpdates(root) {
  const list = root.querySelector('#home-updates-list');
  if (!list) return;
  try {
    const updates = await loadData('updates');
    if (!updates.length) {
      list.innerHTML = `<article class="home-update-card"><h3>${esc(t('home.notesNone'))}</h3></article>`;
      return;
    }
    const shortDate = (d) => new Date(`${d}T12:00:00`).toLocaleDateString(locale(), { day: '2-digit', month: '2-digit', year: '2-digit' });
    const version = (u) => {
      const notes = u[getLang()] || u.pt || {};
      const groups = Array.isArray(notes) ? [['', notes]] : ['added', 'changed', 'fixed'].map((k) => [k, notes[k] || []]);
      return `
          <div class="home-update-version">
            <strong class="home-update-head">[${esc(u.version)}]${u.date ? ` - ${esc(shortDate(u.date))}` : ''}</strong>
            ${groups.filter(([, l]) => l.length).map(([k, l]) => `
              ${k ? `<h4 class="home-update-kind">${esc(t(`home.notes.${k}`))}</h4>` : ''}
              <ul>${l.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>`).join('')}
          </div>`;
    };
    // só a versão mais nova à vista; as anteriores ficam em "Mostrar mais"
    const older = updates.slice(1);
    list.innerHTML = `
      <article class="home-update-card">
        <h3>${esc(t('home.notesTitle'))}</h3>
        ${version(updates[0])}
        ${older.length ? moreBlock(older.map(version).join('')) : ''}
      </article>`;
  } catch (error) {
    console.warn('renderHomeUpdates', error);
    list.innerHTML = `<article class="home-update-card"><h3>${esc(t('home.notesError'))}</h3></article>`;
  }
}

function initHome(root) {
  renderHomeStats(root);
  renderHomeUpdates(root);
  renderHomeFeeds(root);
}

// ------------------------------------------------------------------ início
async function init() {
  initSidebarCollapse({ key: '7dtd-sidebar-collapsed', t, icon: navIcon }); // botão de recolher a barra lateral
  const sidebarTarget = document.querySelector('#site-sidebar');
  if (sidebarTarget) {
    try {
      sidebarTarget.innerHTML = await fetchHTML('components/sidebar.html');
      applyI18n(sidebarTarget);
    } catch (error) {
      console.error('Failed to load sidebar', error);
    }
  }
  sortSidebar();
  renderFooter();
  initUI();
  initHelpTips(); // ícones "?" de ajuda em todas as páginas
  setupLangSwitch();
  setupSidebarSearch();
  initFavorites(); // estrela nos botões da barra lateral + categoria Favoritos
  // conta (login Google) e sincronização; recarrega a página quando chegam dados da conta
  mountAccountWidget(document.querySelector('#account-box'));
  initCloud();
  window.addEventListener('cloud-synced', () => { if (['builder-maker', 'home'].includes(currentPageName())) loadPageFromHash({ keepScroll: true }); });
  await loadPageFromHash();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
