import { initUI } from './ui.js';
import { t, tCount, pick, getLang, setLang, applyI18n, locale } from './i18n.js';
import { loadData, esc, normalize, moreBlock } from './data.js';
import { trackPageView } from './analytics.js';
import { initItemsPage } from './pages/items.js';
import { initWorkbenchPage } from './pages/workbench.js';
import { initWeaponsPage } from './pages/weapons.js';
import { initArmorsPage } from './pages/armors.js';
import { initFoodsPage } from './pages/foods.js';
import { initCreaturesPage } from './pages/creatures.js';
import { initPerksPage } from './pages/perks.js';
import { initMagazinesPage } from './pages/magazines.js';
import { initBooksPage } from './pages/books.js';
import { initMapPage } from './pages/map.js';
import { initGunsmithPage } from './pages/gunsmith.js';
import { initSupportPage } from './pages/support.js';
import { initBuilderPage } from './pages/builder.js';
import { initReportPage } from './pages/report.js';
import { initConstructionPage } from './pages/construction.js';
import { initCookingPage } from './pages/cooking.js';
import { initTradersPage } from './pages/traders.js';
import { initResourcesPage } from './pages/resources.js';
import { initSalvagePage } from './pages/salvage.js';
import { initPoisPage } from './pages/pois.js';
import { initCommandsPage } from './pages/commands.js';
import { initHordePage } from './pages/horde.js';
import { initFavorites, initHomeFavGrid } from './favorites.js';
// conta (login Google), Comunidade, Tier List e Servidores (coleções 7dtd_* no Firebase)
import { initCloud, mountAccountWidget } from './cloud.js';
import { initTierListPage } from './pages/tierlist.js';
import { initCommunityPage } from './pages/community.js';
import { initServersPage } from './pages/servers.js';
import { initHomeCommunity } from './pages/home-community.js';

const SITE_NAME = '7 Days to Die Fantasfor Wiki';

// página -> função de inicialização (recebe o elemento raiz e os parâmetros da URL)
const PAGE_INIT = {
  itens: initItemsPage,
  mods: (root, params) => initItemsPage(root, params, { fixedCat: 'mod' }),
  bancada: initWorkbenchPage,
  armas: initWeaponsPage,
  armaduras: initArmorsPage,
  alimentos: initFoodsPage,
  zumbis: (root, params) => initCreaturesPage(root, params, 'zombie'),
  animais: (root, params) => initCreaturesPage(root, params, 'animal'),
  habilidades: initPerksPage,
  revistas: initMagazinesPage,
  livros: initBooksPage,
  mapa: initMapPage,
  'bancada-armas': initGunsmithPage,
  apoie: initSupportPage,
  'builder-maker': initBuilderPage,
  reportar: initReportPage,
  construcao: initConstructionPage,
  cozinha: initCookingPage,
  comerciantes: initTradersPage,
  recursos: initResourcesPage,
  sucatear: initSalvagePage,
  pois: initPoisPage,
  comandos: initCommandsPage,
  horda: initHordePage,
  'tier-list': initTierListPage,
  comunidade: initCommunityPage,
  servidores: initServersPage,
  home: (root) => { initHomeFavGrid(); initHomeCommunity(root); return initHome(root); } // favoritas primeiro na grade + builds/tier lists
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
const SEARCH_SOURCES = [
  { file: 'items', kind: 'search.kind.item', page: 'itens', param: 'item' },
  { file: 'creatures', kind: 'search.kind.zombie', page: 'zumbis', param: 'q', filter: (x) => x.kind === 'zombie' && x.variant === 'normal' },
  { file: 'creatures', kind: 'search.kind.animal', page: 'animais', param: 'q', filter: (x) => x.kind === 'animal' },
  { file: 'perks', kind: 'search.kind.perk', page: 'habilidades', param: 'q', flatten: (atts) => atts.flatMap((a) => a.skills.flatMap((s) => s.perks)) },
  // um resultado por nome de POI (o mesmo prédio aparece várias vezes no mapa)
  { file: 'map-pois', kind: 'search.kind.place', page: 'mapa', param: 'q', flatten: (d) => [...new Map((d.pois || []).map((p) => [p.name_en, p])).values()] }
];
let searchCatalog = null;

async function buildSearchCatalog() {
  const lists = await Promise.all(SEARCH_SOURCES.map((s) => loadData(s.file).catch(() => [])));
  searchCatalog = lists.flatMap((raw, i) => {
    const src = SEARCH_SOURCES[i];
    let list = src.flatten ? src.flatten(raw) : raw;
    if (src.filter) list = list.filter(src.filter);
    return list.map((x) => ({ src, item: x, hay: normalize(`${x.name_pt || ''} ${x.name_en || ''}`) }));
  });
}

function setupSidebarSearch() {
  const input = document.querySelector('.sidebar-search');
  const wrapper = document.querySelector('.sidebar-search-wrapper');
  if (!input || !wrapper || wrapper.dataset.searchReady === 'true') return;
  wrapper.dataset.searchReady = 'true';
  const results = document.createElement('div');
  results.className = 'sidebar-search-results';
  results.hidden = true;
  wrapper.appendChild(results);

  const clear = () => { results.innerHTML = ''; results.hidden = true; };
  async function render() {
    const q = normalize(input.value.trim());
    if (q.length < 2) { clear(); return; }
    if (!searchCatalog) await buildSearchCatalog();
    const starts = []; const contains = [];
    for (const e of searchCatalog) {
      const i = e.hay.indexOf(q);
      if (i === 0) starts.push(e); else if (i > 0) contains.push(e);
      if (starts.length >= 10) break;
    }
    const matches = starts.concat(contains).slice(0, 10);
    results.innerHTML = matches.length
      ? matches.map((m) => {
        const value = m.src.param === 'q' ? pick(m.item, 'name') : m.item.id;
        return `<button type="button" class="sidebar-search-result" data-page="${esc(m.src.page)}" data-param="${esc(m.src.param)}" data-value="${esc(value)}">
          ${m.item.icon ? `<img src="${esc(m.item.icon)}" alt="" loading="lazy" />` : ''}
          <strong>${esc(pick(m.item, 'name'))}</strong><span>${esc(t(m.src.kind))}</span></button>`;
      }).join('')
      : `<div class="sidebar-search-empty">${esc(t('site.noResults'))}</div>`;
    results.hidden = false;
  }
  input.addEventListener('input', render);
  input.addEventListener('keydown', (e) => { if (e.key === 'Escape') { input.value = ''; clear(); } });
  results.addEventListener('click', (e) => {
    const r = e.target.closest('.sidebar-search-result');
    if (!r) return;
    input.value = '';
    clear();
    const target = `#${r.dataset.page}?${r.dataset.param}=${encodeURIComponent(r.dataset.value)}`;
    if (location.hash === target) loadPageFromHash(); else location.hash = target;
  });
  document.addEventListener('click', (e) => { if (!wrapper.contains(e.target)) clear(); });
}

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
async function swapContent(html) {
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
async function loadPageFromHash(opts = {}) {
  const token = ++loadToken;
  let page = currentPageName();
  document.querySelectorAll('a.nav-link').forEach((n) => n.classList.toggle('active', n.dataset.page === page));
  let view;
  try {
    view = await swapContent(await fetchHTML(`pages/${page}.html`));
  } catch (e) {
    console.warn('page load failed, loading home', e);
    page = 'home';
    view = await swapContent(await fetchHTML('pages/home.html'));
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
    } catch (e) {
      console.error('init', page, e);
    }
  }
  if (!opts.keepScroll) window.scrollTo({ top: 0, behavior: 'smooth' });
}

window.addEventListener('hashchange', () => loadPageFromHash());

document.body.addEventListener('click', (ev) => {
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

function createFeedItem(item) {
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
  try {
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
