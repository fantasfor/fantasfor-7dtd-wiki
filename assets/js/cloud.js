// Conta do site (login com Google via Firebase) e sincronização das configurações do usuário
// (builds salvas, tier lists, favoritos) entre computadores. Mesmo projeto Firebase da Soulmask Fantasfor Wiki,
// mas com coleções próprias (prefixo 7dtd_), para os dados dos dois sites não se misturarem.
// Regras de acesso do banco: GDMbot/servidor/firestore.rules (bloco "wiki do 7 Days to Die").
import './i18n-community.js';
import { t } from './i18n.js';
import { esc } from './data.js';
import { FIREBASE_CONFIG } from './firebase.js';

const FIREBASE_VERSION = '10.14.1';
const SDK = (name) => `https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-${name}.js`;

// coleções do 7 Days no Firestore
export const COLL = {
  users: '7dtd_users',
  builds: '7dtd_builds',
  tierlists: '7dtd_tierlists',
  servers: '7dtd_servers',
  serverMedia: '7dtd_serverMedia'
};

// chaves do localStorage que acompanham a conta
const SYNC_KEYS = {
  '7dtd-builds': 'byName', // builds salvas do Builder Maker (builder.js): junta por nome, a mais nova vence
  '7dtd-builds-published': 'replace', // nome da build salva -> publicação na Comunidade
  '7dtd-tier-v1': 'replace', // tier lists (tierlist.js)
  '7dtd-favorites': 'replace' // favoritos da barra lateral (favorites.js)
};
const META_KEY = '7dtd_cloud_sync_meta';

let fbPromise = null;
let user = null;
let ready = false;
const listeners = new Set();
let suppress = false;
let uploadTimer = null;
let status = '';

export function loadFirebase() {
  if (!fbPromise) {
    fbPromise = Promise.all([import(SDK('app')), import(SDK('auth')), import(SDK('firestore'))])
      .then(([appMod, authMod, store]) => {
        const app = appMod.getApps().length ? appMod.getApp() : appMod.initializeApp(FIREBASE_CONFIG);
        return { auth: authMod.getAuth(app), authMod, db: store.getFirestore(app), store };
      })
      .catch((e) => { fbPromise = null; throw e; });
  }
  return fbPromise;
}

export const getUser = () => user;
export const isReady = () => ready;

// cb(user) agora e a cada login/logout
export function onUser(cb) {
  listeners.add(cb);
  if (ready) cb(user);
  return () => listeners.delete(cb);
}

function emit() {
  listeners.forEach((cb) => { try { cb(user); } catch (e) { console.error(e); } });
  renderWidgets();
}

export async function login() {
  const fb = await loadFirebase();
  const provider = new fb.authMod.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    const r = await fb.authMod.signInWithPopup(fb.auth, provider);
    return r.user;
  } catch (e) {
    const code = e?.code || '';
    if (code.includes('popup-closed') || code.includes('cancelled-popup')) return null;
    alert(code.includes('popup-blocked') ? t('account.popupBlocked') : t('account.loginError'));
    return null;
  }
}

export async function logout() {
  const fb = await loadFirebase();
  await fb.authMod.signOut(fb.auth);
}

// nome público curto (usado nas publicações e avaliações)
// As regras do banco conferem: tem de ser o nome do login (ou o começo do e-mail), até 60 letras.
export function publicName(u = user) {
  return (u?.displayName || (u?.email || '').split('@')[0] || t('account.anonymous')).slice(0, 60);
}

// foto pública: só a do login Google (as regras conferem); se for longa demais, vai sem foto
export function publicPhoto(u = user) {
  const p = u?.photoURL || '';
  return p.length <= 500 && /^https:\/\/[a-z0-9.-]+\.googleusercontent\.com\//.test(p) ? p : '';
}

// Próximo id livre "uid_<vaga>" (as regras limitam as vagas: builds 1-20, servidores 1-5).
// Devolve '' se todas as vagas estiverem ocupadas.
export async function freeSlotId(coll, uid, max) {
  const fb = await loadFirebase();
  const { collection, query, where, getDocs } = fb.store;
  const snap = await getDocs(query(collection(fb.db, coll), where('uid', '==', uid)));
  const used = new Set(snap.docs.map((d) => d.id));
  for (let i = 1; i <= max; i += 1) if (!used.has(`${uid}_${i}`)) return `${uid}_${i}`;
  return '';
}

// ------------------------------------------------------------------ sincronização
function readMeta() {
  try { return JSON.parse(localStorage.getItem(META_KEY) || '{}') || {}; } catch (e) { return {}; }
}
function writeMeta(m) {
  try { Storage.prototype.setItem.call(localStorage, META_KEY, JSON.stringify(m)); } catch (e) { /* ignora */ }
}

// marca a hora da alteração local e agenda o envio para a conta
function patchStorage() {
  const original = Storage.prototype.setItem;
  if (original._cloud7Patched) return;
  const patched = function setItem(key, value) {
    original.call(this, key, value);
    if (this === localStorage && SYNC_KEYS[key] && !suppress) {
      const m = readMeta();
      m[key] = Date.now();
      writeMeta(m);
      scheduleUpload();
    }
  };
  patched._cloud7Patched = true;
  Storage.prototype.setItem = patched;
}

function setLocal(key, value) {
  suppress = true;
  try { localStorage.setItem(key, value); } catch (e) { /* ignora */ } finally { suppress = false; }
}

function parse(v, fallback) {
  try { const x = JSON.parse(v); return x ?? fallback; } catch (e) { return fallback; }
}

// builds salvas: uma por nome; fica a gravada por último (savedAt)
function mergeByName(a, b) {
  const map = new Map();
  [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])].forEach((x) => {
    if (!x || typeof x !== 'object') return;
    const k = String(x.name || '');
    const cur = map.get(k);
    if (!cur || (Number(x.savedAt) || 0) > (Number(cur.savedAt) || 0)) map.set(k, x);
  });
  return [...map.values()].sort((x, y) => (Number(y.savedAt) || 0) - (Number(x.savedAt) || 0)).slice(0, 50);
}

async function syncDown() {
  if (!user) return;
  const fb = await loadFirebase();
  setStatus('syncing');
  try {
    const snap = await fb.store.getDoc(fb.store.doc(fb.db, COLL.users, user.uid));
    const remote = (snap.exists() && snap.data().sync) || {};
    const meta = readMeta();
    let changed = false;
    Object.entries(SYNC_KEYS).forEach(([key, mode]) => {
      const local = localStorage.getItem(key);
      const r = remote[key];
      if (!r || typeof r.v !== 'string') return;
      let next = null;
      if (mode === 'byName') next = JSON.stringify(mergeByName(parse(local, []), parse(r.v, [])));
      else if (!local || (r.t || 0) > (meta[key] || 0)) next = r.v;
      if (next !== null && next !== local) {
        setLocal(key, next);
        meta[key] = Math.max(meta[key] || 0, r.t || 0);
        changed = true;
      }
    });
    writeMeta(meta);
    await upload();
    if (changed) window.dispatchEvent(new CustomEvent('cloud-synced'));
  } catch (e) {
    console.warn('sync', e);
    setStatus('error');
  }
}

function scheduleUpload() {
  if (!user) return;
  clearTimeout(uploadTimer);
  setStatus('pending');
  uploadTimer = setTimeout(upload, 1500);
}

async function upload() {
  if (!user) return;
  const fb = await loadFirebase();
  const meta = readMeta();
  const sync = {};
  Object.keys(SYNC_KEYS).forEach((key) => {
    const v = localStorage.getItem(key);
    if (v !== null) sync[key] = { v, t: meta[key] || Date.now() };
  });
  try {
    await fb.store.setDoc(fb.store.doc(fb.db, COLL.users, user.uid), { sync, updatedAt: fb.store.serverTimestamp() }, { merge: true });
    setStatus('ok');
  } catch (e) {
    console.warn('upload', e);
    setStatus('error');
  }
}

// ------------------------------------------------------------------ widget da conta (barra lateral)
const widgets = new Set();

function setStatus(s) {
  status = s;
  renderWidgets();
}

function renderWidgets() {
  widgets.forEach((w) => {
    if (!w.isConnected) { widgets.delete(w); return; }
    if (!ready) { w.innerHTML = ''; return; }
    if (!user) {
      w.innerHTML = `<button type="button" class="account-login" data-account="login" title="${esc(t('account.loginHint'))}"><span class="account-g">G</span> ${esc(t('account.login'))}</button>`;
      return;
    }
    const st = { syncing: t('account.syncing'), pending: t('account.syncing'), ok: t('account.synced'), error: t('account.syncError') }[status] || '';
    w.innerHTML = `
      <div class="account-user">
        ${user.photoURL ? `<img src="${esc(user.photoURL)}" alt="" referrerpolicy="no-referrer" />` : '<span class="account-avatar"></span>'}
        <div class="account-text">
          <strong>${esc(publicName())}</strong>
          <span class="account-status account-status-${esc(status)}">${esc(st)}</span>
        </div>
        <button type="button" class="account-logout" data-account="logout">${esc(t('account.logout'))}</button>
      </div>`;
  });
}

export function mountAccountWidget(container) {
  if (!container || widgets.has(container)) return;
  widgets.add(container);
  container.addEventListener('click', (e) => {
    const a = e.target.closest('[data-account]')?.dataset.account;
    if (a === 'login') login();
    if (a === 'logout') logout();
  });
  renderWidgets();
}

window.addEventListener('langchange', renderWidgets);

export function initCloud() {
  patchStorage();
  loadFirebase().then((fb) => {
    fb.authMod.onAuthStateChanged(fb.auth, (u) => {
      const changed = (u?.uid || null) !== (user?.uid || null);
      user = u;
      ready = true;
      status = '';
      emit();
      if (u && changed) syncDown();
    });
  }).catch((e) => {
    console.warn('Firebase indisponível', e);
    ready = true;
    emit();
  });
}

// pede login quando a ação precisa de conta; retorna o usuário ou null
export async function requireUser() {
  if (user) return user;
  return (await login()) || user;
}

// link para copiar (pede a área de transferência; se não der, mostra o endereço)
export async function copyText(text, btn) {
  try { await navigator.clipboard.writeText(text); } catch (e) { window.prompt('URL', text); }
  if (btn) {
    const old = btn.textContent;
    btn.textContent = t('social.copied');
    setTimeout(() => { if (btn.isConnected) btn.textContent = old; }, 1600);
  }
}
