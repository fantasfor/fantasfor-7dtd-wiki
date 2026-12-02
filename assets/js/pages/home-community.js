// Página inicial: caixas "Builds da comunidade" e "Tier lists da comunidade". Cada caixa mostra 1 card por vez e,
// a cada ~6 s, troca em ordem aleatória como um letreiro: o card atual sobe e sai por cima enquanto o próximo sobe
// de baixo. Pausa com o mouse em cima ou com foco; com "reduzir movimento" ligado no sistema, não troca sozinha.
// Carrega em segundo plano: não atrasa o resto da home.
import { t, pick, locale } from '../i18n.js';
import { esc, loadIndex, loadData } from '../data.js';
import { loadFirebase, COLL } from '../cloud.js';
import { decodeBuild, buildOpenLink } from './builds-community.js';
import { docTime } from '../social.js';
import { summarize, starsDisplay } from '../ratings.js';
import { CATEGORY_LABEL, loadTierCatalog, RANKS } from '../tier-shared.js';

const ROTATE_MS = 6000;
const ROLL_MS = 450;
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// altura igual nas caixas: mede o card mais alto (fora da tela) e usa o maior
function measure(box, items, render) {
  const probe = document.createElement('div');
  probe.className = 'home-rot-probe';
  probe.style.width = `${box.querySelector('[data-list]').clientWidth}px`;
  probe.innerHTML = items.slice(0, 40).map(render).join('');
  document.body.appendChild(probe);
  const h = Math.max(0, ...[...probe.children].map((c) => c.offsetHeight));
  probe.remove();
  box.dataset.rotH = String(h);
  const wrap = box.closest('.home-community');
  const all = [...wrap.querySelectorAll('[data-rot-h]')].map((b) => Number(b.dataset.rotH) || 0);
  wrap.style.setProperty('--rot-h', `${Math.max(...all)}px`);
}

function rotator(box, slot, items, render) {
  let i = 0;
  let paused = false;
  let busy = false;
  measure(box, items, render);
  let resizeT = null;
  const onResize = () => {
    if (!box.isConnected) { window.removeEventListener('resize', onResize); return; }
    clearTimeout(resizeT);
    resizeT = setTimeout(() => measure(box, items, render), 200);
  };
  window.addEventListener('resize', onResize);
  slot.innerHTML = `<div class="home-rot-track">${render(items[0])}</div>`;
  if (items.length < 2) return;
  const track = slot.firstElementChild;
  function next() {
    if (busy) return;
    i = (i + 1) % items.length;
    if (reducedMotion()) { track.innerHTML = render(items[i]); return; }
    busy = true;
    track.insertAdjacentHTML('beforeend', render(items[i]));
    const h = track.firstElementChild.offsetHeight;
    track.style.transition = `transform ${ROLL_MS}ms ease`;
    track.style.transform = `translateY(-${h}px)`;
    setTimeout(() => {
      track.style.transition = 'none';
      track.firstElementChild.remove();
      track.style.transform = 'translateY(0)';
      busy = false;
    }, ROLL_MS + 30);
  }
  const timer = setInterval(() => {
    if (!box.isConnected) { clearInterval(timer); return; }
    if (!paused && !document.hidden && !reducedMotion()) next();
  }, ROTATE_MS);
  box.addEventListener('mouseenter', () => { paused = true; });
  box.addEventListener('mouseleave', () => { paused = false; });
  box.addEventListener('focusin', () => { paused = true; });
  box.addEventListener('focusout', () => { paused = false; });
}

async function latest(coll, n = 100) {
  const fb = await loadFirebase();
  const { collection, query, orderBy, limit, getDocs } = fb.store;
  const snap = await getDocs(query(collection(fb.db, coll), orderBy('updatedAt', 'desc'), limit(n)));
  return shuffle(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
}

const ratingLine = (d) => {
  const r = summarize(d.ratings);
  return r.count
    ? `${starsDisplay(r.avg, r.count, { compact: true })}<span class="home-build-votes">(${r.count})</span>`
    : `<span class="home-build-norate">${esc(t('home.builds.noRatings'))}</span>`;
};
const dateChip = (d) => { const w = docTime(d, 'createdAt'); return w ? `<span class="srv-chip">${esc(new Date(w).toLocaleDateString(locale()))}</span>` : ''; };

// ---------------------------------------------------------------- builds
async function loadBuilds() {
  const list = await latest(COLL.builds);
  if (!list.length) return [];
  const [items, atts] = await Promise.all([loadIndex('items').catch(() => new Map()), loadData('perks').catch(() => [])]);
  const attById = new Map(atts.map((a) => [a.id, a]));
  return list.map((d) => {
    const b = decodeBuild(d.code);
    const weapon = [b.gear?.w1, b.gear?.w2].map((id) => id && items.get(id)).find(Boolean) || null;
    return { d, att: attById.get(d.att) || null, weapon, lvl: b.lvl };
  });
}

function buildCard({ d, att, weapon, lvl }) {
  return `<a class="home-srv-card home-build-card" href="${esc(buildOpenLink(d))}">
    ${weapon?.icon ? `<img class="home-srv-icon" src="${esc(weapon.icon)}" alt="" loading="lazy" />` : '<span class="home-srv-icon"></span>'}
    <span class="home-srv-body">
      <strong class="home-srv-name">${esc(d.title)}</strong>
      <span class="home-srv-meta">${esc(t('home.builds.by', { n: d.author || t('account.anonymous') }))}<span class="home-build-rating">${ratingLine(d)}</span></span>
      <span class="home-srv-tags">
        ${att ? `<span class="srv-chip home-chip-att">${esc(pick(att, 'name'))}</span>` : ''}
        ${lvl ? `<span class="srv-chip">${esc(t('bc.level', { n: lvl }))}</span>` : ''}
        ${weapon ? `<span class="srv-chip home-chip-weapon">${esc(pick(weapon, 'name'))}</span>` : ''}
        ${dateChip(d)}
      </span>
    </span>
  </a>`;
}

// ---------------------------------------------------------------- tier lists
async function loadTiers() {
  const list = await latest(COLL.tierlists);
  if (!list.length) return [];
  const tc = await loadTierCatalog();
  return list.map((d) => {
    const top = RANKS.map((r) => tc.idsOf(d.category, d.ranks?.[r.name])[0]).find(Boolean);
    return { d, icon: top ? tc.catalogIdx[d.category].get(top)?.icon : '' };
  });
}

function tierCard({ d, icon }) {
  return `<a class="home-srv-card home-build-card" href="#tier-list?lista=${encodeURIComponent(d.id)}">
    ${icon ? `<img class="home-srv-icon" src="${esc(icon)}" alt="" loading="lazy" />` : '<span class="home-srv-icon"></span>'}
    <span class="home-srv-body">
      <strong class="home-srv-name">${esc(d.title)}</strong>
      <span class="home-srv-meta">${esc(t('home.builds.by', { n: d.author || t('account.anonymous') }))}<span class="home-build-rating">${ratingLine(d)}</span></span>
      <span class="home-srv-tags">
        <span class="srv-chip home-chip-weapon">${esc(t(CATEGORY_LABEL[d.category] || 'tier.title'))}</span>
        ${dateChip(d)}
      </span>
    </span>
  </a>`;
}

function fill(box, load, render, emptyKey, label) {
  const slot = box.querySelector('[data-list]');
  slot.innerHTML = `<p class="tier-muted">${esc(t('site.loading'))}</p>`;
  load().then((items) => {
    if (!box.isConnected) return;
    if (!items.length) { slot.innerHTML = `<p class="tier-muted">${esc(t(emptyKey))}</p>`; return; }
    rotator(box, slot, items, render);
  }).catch((e) => {
    console.warn(label, e);
    slot.innerHTML = `<p class="tier-muted">${esc(t(emptyKey))}</p>`;
  });
}

export function initHomeCommunity(root) {
  const view = root.closest('.view') || document;
  const wrap = view.querySelector('#home-community');
  if (!wrap) return;
  wrap.hidden = false;
  fill(wrap.querySelector('#home-builds'), loadBuilds, buildCard, 'home.builds.empty', 'home builds');
  fill(wrap.querySelector('#home-tiers'), loadTiers, tierCard, 'home.tiers.empty', 'home tiers');
}
