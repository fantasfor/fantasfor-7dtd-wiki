// Builds publicadas do Builder Maker (Firestore 7dtd_builds/{uid_data}).
// O "code" é o mesmo código do link da build (#builder-maker?b=CÓDIGO), sem a observação (ela vai em "note"),
// então abrir uma build da comunidade é só ir para esse link.
// - publishBuild(): chamado pelo botão "Publicar" do Builder (salva e publica; publicar de novo a mesma build
//   salva atualiza a mesma publicação, pela ligação nome da build -> documento em 7dtd-builds-published).
// - buildPreview() / buildTipResolver(): miniatura, janela e dica decorada (Comunidade e home).
import { t, pick } from '../i18n.js';
import { loadData, loadIndex, esc } from '../data.js';
import { loadFirebase, requireUser, publicName, publicPhoto, freeSlotId, COLL } from '../cloud.js';

export const PUB_KEY = '7dtd-builds-published'; // { nomeDaBuildSalva: idDoDocumento } (acompanha a conta)
const MAX_PER_USER = 20;
const CODE_MAX = 8000;

export const encodeBuild = (b) => btoa(unescape(encodeURIComponent(JSON.stringify(b)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export function decodeBuild(code) {
  try { return JSON.parse(decodeURIComponent(escape(atob(String(code || '').trim().replace(/-/g, '+').replace(/_/g, '/'))))) || {}; } catch (e) { return {}; }
}

const readJSON = (key, fallback) => { try { const v = JSON.parse(localStorage.getItem(key) || 'null'); return v ?? fallback; } catch (e) { return fallback; } };
export const pubMap = () => { const m = readJSON(PUB_KEY, {}); return m && typeof m === 'object' && !Array.isArray(m) ? m : {}; };
function setPub(name, docId) {
  const m = pubMap();
  if (docId) m[name] = docId; else delete m[name];
  try { localStorage.setItem(PUB_KEY, JSON.stringify(m)); } catch (e) { /* ignora */ }
}

// atributo com mais pontos (para o filtro e o selo da home)
export function mainAtt(b) {
  const top = Object.entries(b?.att || {}).sort((x, y) => y[1] - x[1])[0];
  return top && top[1] > 1 ? String(top[0]).slice(0, 40) : '';
}
const isEmpty = (b) => !Object.keys(b.att || {}).length && !Object.keys(b.perk || {}).length
  && !Object.keys(b.armor || {}).length && !b.gear?.w1 && !b.gear?.w2;

// publica (ou atualiza a publicação ligada a) uma build salva; say(msg) mostra o andamento
export async function publishBuild(b, say) {
  if (!b || isEmpty(b)) { say(t('bc.emptyBuild')); return false; }
  const name = b.name || t('bm.unnamed');
  const code = encodeBuild({ ...b, desc: '', savedAt: undefined });
  if (code.length > CODE_MAX) { say(t('bc.tooBig')); return false; }
  const u = await requireUser();
  if (!u) { say(t('bc.loginNeeded')); return false; }
  const title = name.trim().slice(0, 80);
  const note = String(b.desc || '').trim().slice(0, 1000);
  const att = mainAtt(b);
  say(t('account.syncing'));
  try {
    const fb = await loadFirebase();
    const { doc, setDoc, updateDoc, getDoc, getDocs, collection, query, where, serverTimestamp } = fb.store;
    let existing = null;
    const linkedId = pubMap()[name];
    if (linkedId) {
      const snap = await getDoc(doc(fb.db, COLL.builds, linkedId)).catch(() => null);
      if (snap?.exists() && snap.data().uid === u.uid) existing = snap.id;
      else setPub(name, null);
    }
    if (existing) {
      await updateDoc(doc(fb.db, COLL.builds, existing), { title, note, att, code, author: publicName(u), updatedAt: serverTimestamp() });
      say(t('bc.republished'));
      return existing;
    }
    const mineSnap = await getDocs(query(collection(fb.db, COLL.builds), where('uid', '==', u.uid))).catch(() => null);
    if (mineSnap && mineSnap.size >= MAX_PER_USER) { say(t('bc.maxReached', { n: MAX_PER_USER })); return false; }
    // id com vaga (uid_1 a uid_20): as regras do banco limitam quantas builds cada conta publica
    const id = await freeSlotId(COLL.builds, u.uid, MAX_PER_USER);
    if (!id) { say(t('bc.maxReached', { n: MAX_PER_USER })); return false; }
    await setDoc(doc(fb.db, COLL.builds, id), {
      uid: u.uid, author: publicName(u), photo: publicPhoto(u), title, note, att, code,
      ratings: {}, createdAt: serverTimestamp(), updatedAt: serverTimestamp()
    });
    setPub(name, id);
    say(t('bc.publishedShort'));
    return id;
  } catch (e) {
    console.warn('publish build', e);
    say(t('tier.saveError'));
    return false;
  }
}

// apaga a publicação (e a ligação com a build salva)
export async function deleteBuildDoc(id) {
  const fb = await loadFirebase();
  await fb.store.deleteDoc(fb.store.doc(fb.db, COLL.builds, id));
  Object.entries(pubMap()).forEach(([n, did]) => { if (did === id) setPub(n, null); });
}

// ---------------------------------------------------------------- dados do jogo para mostrar a build
let catalog = null;
export function loadBuildCatalog() {
  if (!catalog) {
    catalog = Promise.all([loadIndex('items'), loadData('perks')])
      .then(([items, atts]) => {
        const attById = new Map(atts.map((a) => [a.id, a]));
        const perkById = new Map();
        atts.forEach((a) => a.skills.forEach((s) => s.perks.forEach((p) => perkById.set(p.id, { p, a }))));
        return { items, atts, attById, perkById };
      })
      .catch((e) => { catalog = null; throw e; });
  }
  return catalog;
}

const SLOTS = ['Head', 'Chest', 'Hands', 'Feet'];
function parts(cat, b) {
  const item = (id) => (id && cat.items.get(id)) || null;
  return {
    armor: SLOTS.map((s) => item(b.armor?.[s])).filter(Boolean),
    weapons: [b.gear?.w1, b.gear?.w2].map(item).filter(Boolean),
    foods: [...Object.values(b.food || {}), ...(Array.isArray(b.extraFood) ? b.extraFood.map((x) => x?.id) : [])].map(item).filter(Boolean),
    atts: cat.atts.map((a) => ({ a, lv: Math.min(10, Math.max(1, Number(b.att?.[a.id]) || 1)) })),
    perks: Object.entries(b.perk || {}).map(([id, r]) => ({ ...cat.perkById.get(id), r: Number(r) || 0 }))
      .filter((x) => x.p && x.r > 0).sort((x, y) => y.r - x.r)
  };
}

const img = (x) => (x?.icon ? `<img src="${esc(x.icon)}" alt="${esc(pick(x, 'name'))}" title="${esc(pick(x, 'name'))}" loading="lazy" />` : '');

// miniatura (card) ou janela completa (full)
export function buildPreview(cat, code, { full = false } = {}) {
  const b = decodeBuild(code);
  const p = parts(cat, b);
  const attChips = p.atts.filter((x) => x.lv > 1).sort((x, y) => y.lv - x.lv)
    .map((x) => `<span class="srv-chip">${esc(pick(x.a, 'name'))} ${x.lv}</span>`).join('');
  if (!full) {
    return `<span class="bc-mini">
      <span class="bc-mini-chips"><span class="srv-chip">${esc(t('bc.level', { n: b.lvl || 1 }))}</span>${attChips}</span>
      <span class="bc-mini-icons">${p.weapons.map(img).join('')}${p.armor.map(img).join('')}</span>
      <span class="bc-mini-icons bc-mini-talents">${p.perks.slice(0, 10).map((x) => img(x.p)).join('')}</span>
    </span>`;
  }
  const square = (kind, x, id, extra = '') => `<span class="bc-icon" tabindex="0" data-tip="${kind}:${esc(id)}" ${extra} aria-label="${esc(pick(x, 'name'))}">${x.icon ? `<img src="${esc(x.icon)}" alt="" loading="lazy" />` : esc(pick(x, 'name'))}</span>`;
  const block = (title, list) => (list.length ? `<h3 class="bc-full-title">${esc(title)}</h3><div class="bc-icons">${list.join('')}</div>` : '');
  return `<div class="bc-full">
    <p class="bc-full-class"><span class="srv-chip">${esc(t('bc.level', { n: b.lvl || 1 }))}</span><span class="srv-chip">${esc(t('bc.quality', { n: b.q || 6 }))}</span></p>
    ${block(t('bc.weapons'), p.weapons.map((x) => square('item', x, x.id)))}
    ${block(t('bc.armor'), p.armor.map((x) => square('item', x, x.id)))}
    ${block(t('bc.atts'), p.atts.map((x) => `${square('att', x.a, x.a.id, `data-lv="${x.lv}"`).replace('</span>', `<b class="bc-lv">${x.lv}</b></span>`)}`))}
    ${block(t('bc.perks'), p.perks.map((x) => `${square('perk', x.p, x.p.id, `data-lv="${x.r}"`).replace('</span>', `<b class="bc-lv">${x.r}</b></span>`)}`))}
    ${block(t('bc.consumables'), p.foods.map((x) => square('item', x, x.id)))}
  </div>`;
}

// caixa de dica (info-tip.js) para os quadrados da build: item:ID, att:ID, perk:ID (data-lv = nível)
export function buildTipResolver(cat) {
  return (kind, id, el) => {
    const lv = Number(el?.dataset.lv) || 0;
    if (kind === 'item') {
      const it = cat.items.get(id);
      return it ? { icon: it.icon, name: pick(it, 'name'), desc: pick(it, 'desc') } : null;
    }
    if (kind === 'att') {
      const a = cat.attById.get(id);
      if (!a) return null;
      const l = (a.levels || []).find((x) => x.lv === lv);
      return { icon: a.icon, name: pick(a, 'name'), sub: t('perks.levelOf', { a: lv, b: 10 }), desc: (lv > 1 && l && pick(l, 'desc')) || pick(a, 'desc') };
    }
    if (kind === 'perk') {
      const info = cat.perkById.get(id);
      if (!info) return null;
      const l = info.p.levels.find((x) => x.lv === Math.max(1, lv)) || info.p.levels[0];
      return { icon: info.p.icon, name: pick(info.p, 'name'), sub: `${pick(info.a, 'name')} · ${t('perks.levelOf', { a: lv, b: info.p.levels.length })}`, desc: (l && pick(l, 'desc')) || pick(info.p, 'desc') };
    }
    return null;
  };
}

// link que abre a build no editor
export const buildOpenLink = (d) => `#builder-maker?b=${encodeURIComponent(d.code || '')}`;
