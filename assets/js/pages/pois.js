// POIs: todas as construções do jogo (prefabs), com dificuldade, tamanho, missões, onde aparecem, zumbis,
// contêineres de loot e foto; para os de Navezgane, bioma, cidade, "Ver no mapa" e o que dá para desmontar
// (link para Sucatear o mapa). Dados: assets/data/pois.json (tools/build_pois.py).
// Os textos desta página ficam aqui (PT/EN) para não crescer o i18n.js.
import { t, getLang, pick } from '../i18n.js';
import { loadData, esc, normalize, fmtNum, moreBlock } from '../data.js';
import { bindInfoTip } from '../info-tip.js';
import { copyLinkButton } from '../share.js';
import { checkBox, mountChecklistBar, bindCheckboxes, passes } from '../checklist.js';

const S = {
  pt: {
    subtitle: 'Todas as construções do jogo: dificuldade, tamanho, missões, zumbis e contêineres de loot. As de Navezgane também mostram bioma, cidade e o que dá para desmontar.',
    search: 'Buscar POI, cidade ou contêiner...', anyTier: 'Qualquer dificuldade', anyKind: 'Qualquer tipo',
    anyBio: 'Qualquer lugar', inNav: 'Em Navezgane', notNav: 'Só em mapas aleatórios', bioNav: 'Navezgane: {b}',
    anyQuest: 'Com ou sem missão', anyQuestOn: 'Com missão', noQuest: 'Sem missão',
    q_clear: 'Limpar', q_fetch: 'Buscar', q_restore_power: 'Restaurar energia', q_infested: 'Infestação',
    tw_city: 'cidade', tw_town: 'vila', tw_rural: 'rural', tw_wilderness: 'natureza',
    count: '{n} POIs', count1: '1 POI', none: 'Nenhum POI encontrado.', more: 'Mostrar mais {n}',
    size: '{x} × {z} m, {y} m de altura', zombies: 'Zumbis: {a}–{b}', boss: 'com chefe',
    quests: 'Missões', appears: 'Aparece em', navN: 'Navezgane: {n}×', near: 'perto de {t}',
    onMap: 'Ver no mapa', containers: 'Contêineres de loot ({n})', salvage: 'Dá para desmontar',
    salvageAll: 'Abrir Sucatear o mapa', tierTip: 'Quanto maior o nível, mais zumbis e melhor o loot.',
  },
  en: {
    subtitle: 'Every building in the game: difficulty, size, quests, zombies and loot containers. Navezgane ones also show biome, town and what you can salvage.',
    search: 'Search POI, town or container...', anyTier: 'Any difficulty', anyKind: 'Any type',
    anyBio: 'Anywhere', inNav: 'In Navezgane', notNav: 'Random maps only', bioNav: 'Navezgane: {b}',
    anyQuest: 'With or without quests', anyQuestOn: 'Has quests', noQuest: 'No quests',
    q_clear: 'Clear', q_fetch: 'Fetch', q_restore_power: 'Restore Power', q_infested: 'Infestation',
    tw_city: 'city', tw_town: 'town', tw_rural: 'rural', tw_wilderness: 'wilderness',
    count: '{n} POIs', count1: '1 POI', none: 'No POI found.', more: 'Show {n} more',
    size: '{x} × {z} m, {y} m tall', zombies: 'Zombies: {a}–{b}', boss: 'with boss',
    quests: 'Quests', appears: 'Appears in', navN: 'Navezgane: {n}×', near: 'near {t}',
    onMap: 'Show on map', containers: 'Loot containers ({n})', salvage: 'You can salvage',
    salvageAll: 'Open Salvaging the map', tierTip: 'Higher tiers have more zombies and better loot.',
  },
};
function T(key, vars) {
  let s = (S[getLang()] || S.pt)[key] ?? S.pt[key] ?? key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
  return s;
}
const KINDS = ['residential', 'commercial', 'industrial', 'downtown', 'wild', 'trader'];
const QUESTS = ['clear', 'fetch', 'restore_power', 'infested'];
const PAGE = 24;
const TIER_COLOR = ['#8a7f6d', '#c98a4b', '#ecd760', '#39d98a', '#4aa3ff', '#b974ff'];

export async function initPoisPage(root, params) {
  const $ = (s) => root.querySelector(s);
  const search = $('#poi-search');
  const tierSel = $('#poi-tier');
  const kindSel = $('#poi-kind');
  const bioSel = $('#poi-bio');
  const questSel = $('#poi-quest');
  const count = $('#poi-count');
  const container = $('#poi-container');
  $('#poi-subtitle').textContent = T('subtitle');
  search.placeholder = T('search');
  search.setAttribute('aria-label', T('search'));
  let data;
  try {
    data = await loadData('pois');
  } catch (e) {
    container.innerHTML = `<div class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</div>`;
    return;
  }
  const L = (o) => (o ? o[getLang()] || o.pt : '');
  const pois = data.pois;
  const opt = (v, label) => `<option value="${esc(v)}">${esc(label)}</option>`;
  tierSel.innerHTML = opt('', T('anyTier')) + [0, 1, 2, 3, 4, 5].map((n) => opt(String(n), n ? t('map.tierN', { n }) : t('map.tier0'))).join('');
  kindSel.innerHTML = opt('', T('anyKind')) + KINDS.map((k) => opt(k, t(`map.kind.${k}`))).join('');
  bioSel.innerHTML = opt('', T('anyBio')) + opt('nav', T('inNav')) + Object.keys(data.biomes).map((b) => opt(b, T('bioNav', { b: L(data.biomes[b]) }))).join('') + opt('rwg', T('notNav'));
  questSel.innerHTML = opt('', T('anyQuest')) + opt('any', T('anyQuestOn')) + QUESTS.map((q) => opt(q, T(`q_${q}`))).join('') + opt('none', T('noQuest'));
  [[tierSel, 'anyTier'], [kindSel, 'anyKind'], [bioSel, 'anyBio'], [questSel, 'anyQuest']].forEach(([s, k]) => s.setAttribute('aria-label', T(k)));
  if (params.get('q')) search.value = params.get('q');
  if (params.get('tier')) tierSel.value = params.get('tier');
  if (params.get('kind')) kindSel.value = params.get('kind');
  if (params.get('bio')) bioSel.value = params.get('bio');

  // texto de busca de cada POI (nome PT/EN, id, cidades e contêineres)
  const hayOf = (p) => normalize(`${p.name_pt} ${p.name_en} ${p.id} ${(p.town || []).join(' ')} ${(p.c || []).map((c) => `${c[0]} ${c[1]}`).join(' ')}`);
  const hay = new Map(pois.map((p) => [p, hayOf(p)]));
  // o resto dos contêineres e o que dá para desmontar ficam em pois-more.json (tools/split_data.py):
  // baixa só quando a pessoa abre um "Mostrar mais" ou usa a busca
  let moreP = null;
  function loadMore() {
    if (moreP || !pois.some((p) => p.more)) return moreP || Promise.resolve();
    moreP = loadData('pois-more').catch(() => ({})).then((m) => {
      pois.forEach((p) => {
        const x = m[p.id];
        if (x?.c) p.c = (p.c || []).concat(x.c);
        if (x?.sv) p.sv = x.sv;
        delete p.more;
        hay.set(p, hayOf(p));
      });
      container.querySelectorAll('[data-more-slot]').forEach((el) => { el.outerHTML = extraHtml(byId.get(el.dataset.moreSlot)); });
      if (search.value.trim()) render();
    });
    return moreP;
  }
  function extraHtml(p) {
    const cont = (p.c || []).slice(4).map(([pt, en, n]) => `<li><span>${esc(getLang() === 'en' ? en : pt)}</span><b>×${n}</b></li>`);
    const salv = (p.sv || []).map(([pt, en, n]) => {
      const nm = getLang() === 'en' ? en : pt;
      return `<li><a href="#sucatear?q=${encodeURIComponent(nm)}">${esc(nm)}</a><b>×${n}</b></li>`;
    });
    return [
      cont.length ? `<ul class="poi-list">${cont.join('')}</ul>` : '',
      salv.length ? `<h4>${esc(T('salvage'))}</h4><ul class="poi-list">${salv.join('')}</ul><a class="poi-link" href="#sucatear">${esc(T('salvageAll'))} ›</a>` : '',
    ].join('');
  }
  const tierBadge = (n) => `<span class="poi-tier" style="--tone:${TIER_COLOR[n] || '#8a7f6d'}" title="${esc(T('tierTip'))}">${esc(n ? t('map.tierN', { n }) : t('map.tier0'))}</span>`;

  function card(p) {
    const name = pick(p, 'name');
    const where = [];
    if (p.nav) {
      where.push(T('navN', { n: p.nav }));
      if (p.bio) where.push(p.bio.map((b) => L(data.biomes[b])).join(', '));
      if (p.town) where.push(T('near', { t: p.town.join(', ') }));
    }
    const cont = (p.c || []).map(([pt, en, n]) => `<li><span>${esc(getLang() === 'en' ? en : pt)}</span><b>×${n}</b></li>`);
    const extra = p.more ? `<div data-more-slot="${esc(p.id)}"><p class="poi-where">${esc(t('site.loading'))}</p></div>` : extraHtml(p);
    return `<article class="item-card poi-card">
      ${p.img ? `<img class="poi-img" src="${esc(p.img)}" alt="" loading="lazy" width="360" height="203" data-tip="poi:${esc(p.id)}" />` : ''}
      <div class="poi-body">
        <div class="poi-head"><h3 class="item-card-title">${esc(name)}</h3>${tierBadge(p.t)}</div>
        ${checkBox('pois', p.id)}
        <span class="item-card-category">${esc(t(`map.kind.${p.k}`))}</span>
        <p class="poi-facts">${esc(T('size', { x: p.size[0], z: p.size[2], y: p.size[1] }))}${p.zmb ? ` · ${esc(T('zombies', { a: p.zmb[0], b: p.zmb[1] }))}` : ''}${p.boss ? ` <span class="poi-boss">${esc(T('boss'))}</span>` : ''}</p>
        ${p.q ? `<div class="poi-quests"><small>${esc(T('quests'))}:</small>${p.q.map((q) => `<span class="poi-q poi-q-${q}">${esc(T(`q_${q}`))}</span>`).join('')}</div>` : ''}
        ${p.tw ? `<p class="poi-where"><small>${esc(T('appears'))}:</small> ${esc(p.tw.map((w) => T(`tw_${w}`)).join(', '))}</p>` : ''}
        ${where.length ? `<p class="poi-where poi-nav">${esc(where.join(' · '))}</p>` : ''}
        ${p.nav ? `<a class="map-btn map-btn-sm poi-map" href="#mapa?q=${encodeURIComponent(name)}">${esc(T('onMap'))}</a>` : ''}
        ${cont.length ? `<h4>${esc(T('containers', { n: fmtNum(p.cn || 0, 0) }))}</h4><ul class="poi-list">${cont.slice(0, 4).join('')}</ul>` : ''}
        ${moreBlock(extra)}
        ${copyLinkButton(`#pois?poi=${encodeURIComponent(p.id)}`, 'poi-copy')}
      </div>
    </article>`;
  }

  let list = [];
  let listAll = [];
  let shown = 0;
  const moreBtn = document.createElement('button');
  moreBtn.type = 'button';
  moreBtn.className = 'map-btn poi-more';
  moreBtn.addEventListener('click', () => showMore());
  function showMore() {
    const next = list.slice(shown, shown + PAGE);
    moreBtn.remove();
    container.insertAdjacentHTML('beforeend', next.map(card).join(''));
    shown += next.length;
    const left = list.length - shown;
    if (left > 0) {
      moreBtn.textContent = T('more', { n: Math.min(PAGE, left) });
      container.after(moreBtn);
    }
  }
  function render() {
    const q = normalize(search.value.trim());
    const tier = tierSel.value;
    const kind = kindSel.value;
    const bio = bioSel.value;
    const quest = questSel.value;
    // link próprio (#pois?poi=id): só esse POI, até a pessoa mexer na busca ou nos filtros
    if (focus) { list = pois.filter((p) => p.id === focus); search.value = list[0] ? pick(list[0], 'name') : search.value; }
    else list = pois.filter((p) => (!q || hay.get(p).includes(q))
      && (tier === '' || String(p.t) === tier)
      && (!kind || p.k === kind)
      && (!bio || (bio === 'nav' ? p.nav : bio === 'rwg' ? !p.nav : (p.bio || []).includes(bio)))
      && (!quest || (quest === 'any' ? p.q : quest === 'none' ? !p.q : (p.q || []).includes(quest))))
      .sort((a, b) => (b.nav ? 1 : 0) - (a.nav ? 1 : 0) || b.t - a.t || pick(a, 'name').localeCompare(pick(b, 'name')));
    listAll = list;
    list = list.filter((p) => passes('pois', p.id, ck.filter()));
    count.textContent = list.length === 1 ? T('count1') : T('count', { n: fmtNum(list.length, 0) });
    container.innerHTML = list.length ? '' : `<div class="items-no-results">${esc(T('none'))}</div>`;
    shown = 0;
    moreBtn.remove();
    showMore();
    ck?.refresh();
  }
  // checklist: POIs visitados (conta sobre a lista filtrada atual)
  const ck = mountChecklistBar($('#poi-check'), { groups: [{ kind: 'pois', ids: () => listAll.map((p) => p.id) }], what: 'pois', onChange: () => render() });
  bindCheckboxes(container, () => { ck.refresh(); });
  let focus = params.get('poi') || '';
  [search, tierSel, kindSel, bioSel, questSel].forEach((el) => el.addEventListener(el === search ? 'input' : 'change', () => { focus = ''; render(); }));
  search.addEventListener('input', loadMore, { once: true });
  container.addEventListener('toggle', (e) => { if (e.target.open) loadMore(); }, true);
  const byId = new Map(pois.map((p) => [p.id, p]));
  bindInfoTip(container, (k, id) => {
    const p = k === 'poi' && byId.get(id);
    if (!p) return null;
    return { icon: p.img, name: pick(p, 'name'), sub: `${p.t ? t('map.tierN', { n: p.t }) : t('map.tier0')} · ${t(`map.kind.${p.k}`)}`, desc: T('size', { x: p.size[0], z: p.size[2], y: p.size[1] }) + (p.zmb ? ` · ${T('zombies', { a: p.zmb[0], b: p.zmb[1] })}` : '') };
  });
  render();
  if (search.value.trim()) loadMore();
}
