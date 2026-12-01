// Sucatear o mapa: o que cai ao desmontar ou quebrar objetos do mapa (ar-condicionado, carros, geladeiras, pias,
// armários, canos...), com cada ferramenta, e em quais POIs de Navezgane eles aparecem.
// Busca por objeto e filtro por recurso ("onde consigo canos?"), forma de coleta e tipo de construção.
// Dados: assets/data/salvage.json (tools/build_salvage.py) + map-pois.json (nomes dos POIs).
import { t, tCount, pick, getLang } from '../i18n.js';
import { loadData, loadIndex, esc, normalize, fmtNum, moreBlock, openItemModal, ingredientChip } from '../data.js';
import { bindInfoTip, itemTip } from '../info-tip.js';
import { dropsByHow, howLabel, howKey, amount } from '../salvage-shared.js';

const PAGE = 36;
const KINDS = ['residential', 'commercial', 'industrial', 'downtown', 'wild', 'trader'];
const TOOLS = ['meleeToolSalvageT1Wrench', 'meleeToolSalvageT2Ratchet', 'meleeToolSalvageT3ImpactDriver', 'meleeToolPickT1IronPickaxe', 'meleeToolAxeT1IronFireaxe'];

export async function initSalvagePage(root, params) {
  const search = root.querySelector('#salv-search');
  const resSel = root.querySelector('#salv-res');
  const howSel = root.querySelector('#salv-how');
  const kindSel = root.querySelector('#salv-kind');
  const count = root.querySelector('#salv-count');
  const container = root.querySelector('#salv-container');
  const tools = root.querySelector('#salv-tools');
  let data; let items; let pois;
  try {
    [data, items, pois] = await Promise.all([loadData('salvage'), loadIndex('items'), loadData('map-pois').catch(() => ({ pois: [] }))]);
  } catch (e) {
    container.innerHTML = `<div class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</div>`;
    return;
  }
  const { meta, objects } = data;
  const poiName = new Map();
  (pois.pois || []).forEach((p) => { if (!poiName.has(p.id)) poiName.set(p.id, p); });
  const bName = (b) => { const x = meta.biomes[b]; return x ? x[getLang()] || x.pt : b; };

  tools.innerHTML = TOOLS.filter((id) => items.has(id)).map((id) => ingredientChip(items, id, 0).replace('class="ing-chip"', `class="ing-chip" data-tip="item:${esc(id)}"`)).join('');

  // recursos que aparecem em algum objeto, com quantos objetos dão cada um
  const resCount = new Map();
  objects.forEach((o) => new Set(o.drops.map((d) => d.id)).forEach((id) => resCount.set(id, (resCount.get(id) || 0) + 1)));
  [...resCount.entries()].filter(([id]) => items.has(id))
    .sort((a, b) => pick(items.get(a[0]), 'name').localeCompare(pick(items.get(b[0]), 'name')))
    .forEach(([id, n]) => resSel.insertAdjacentHTML('beforeend', `<option value="${esc(id)}">${esc(pick(items.get(id), 'name'))} (${n})</option>`));
  KINDS.forEach((k) => kindSel.insertAdjacentHTML('beforeend', `<option value="${k}">${esc(t(`map.kind.${k}`))}</option>`));

  const howOk = (d, how) => !how || (how === 'tool' ? ['salvage', 'salvageEnd'].includes(d.how) : how === 'free' ? ['any', 'mine', 'destroy'].includes(d.how) : true);
  // quantidade esperada de um recurso por objeto (média × chance), para ordenar
  const expected = (o, id, how) => o.drops.filter((d) => d.id === id && howOk(d, how)).reduce((s, d) => s + ((d.n[0] + d.n[1]) / 2) * (d.p || 1), 0);

  function card(o, i) {
    const res = resSel.value;
    const how = howSel.value;
    const drops = o.drops.filter((d) => howOk(d, how));
    const top = o.top.map(([pid, n]) => {
      const p = poiName.get(pid);
      const name = p ? pick(p, 'name') : pid;
      return `<li><a class="salv-poi" href="#mapa?q=${encodeURIComponent(name)}">${esc(name)}</a> <small>×${esc(n)}</small></li>`;
    });
    return `
      <article class="item-card salv-card">
        <div class="item-card-header salv-head">
          <span class="salv-ico" data-tip="obj:${i}">${o.icon ? `<img class="item-card-icon" src="${esc(o.icon)}" alt="" loading="lazy" />` : ''}</span>
          <div class="item-card-title-section">
            <h3 class="item-card-title">${esc(pick(o, 'name'))}</h3>
            <span class="item-card-category">${o.pois ? esc(tCount('salv.inPois', o.pois)) : esc(t('salv.onlyWild'))}</span>
          </div>
        </div>
        <div class="salv-kinds">${KINDS.filter((k) => o.kinds[k]).map((k) => `<span class="res-biome salv-kind">${esc(t(`map.kind.${k}`))} ${esc(o.kinds[k])}</span>`).join('')}
          ${(o.wild || []).map((b) => `<span class="res-biome res-biome-${esc(b)}">${esc(bName(b))}</span>`).join('')}</div>
        <div class="salv-drops${res ? ' has-res' : ''}">${dropsByHow(items, drops, meta).replaceAll(`data-item-link="${res}"`, `data-item-link="${res}" data-hit="1"`)}</div>
        ${top.length ? `<h4 class="res-h">${esc(t('salv.whereMost'))}</h4><ul class="salv-pois">${top.slice(0, 3).join('')}</ul>
          ${top.length > 3 ? moreBlock(`<ul class="salv-pois">${top.slice(3).join('')}</ul>`) : ''}
          <a class="map-btn salv-map-btn" href="#mapa?obj=${encodeURIComponent(o.id)}">${esc(tCount('salv.showOnMap', o.pois))}</a>` : ''}
      </article>`;
  }

  const hay = objects.map((o) => normalize(`${o.name_pt} ${o.name_en}`));
  let current = [];
  let shown = 0;
  const moreWrap = document.createElement('div');
  moreWrap.className = 'items-more';
  moreWrap.hidden = true;
  moreWrap.innerHTML = '<button type="button" class="map-btn items-more-btn"></button><small class="items-more-info"></small>';
  container.after(moreWrap);
  const moreBtn = moreWrap.querySelector('button');
  const moreInfo = moreWrap.querySelector('small');
  function showMore() {
    const slice = current.slice(shown, shown + PAGE);
    if (slice.length) container.insertAdjacentHTML('beforeend', slice.map((i) => card(objects[i], i)).join(''));
    shown += slice.length;
    const left = current.length - shown;
    moreWrap.hidden = left <= 0;
    moreBtn.textContent = t('items.showMore', { n: Math.min(PAGE, left) });
    moreInfo.textContent = t('items.shownOf', { a: shown, b: current.length });
  }
  moreBtn.addEventListener('click', showMore);

  function render() {
    const q = normalize(search.value);
    const res = resSel.value;
    const how = howSel.value;
    const kind = kindSel.value;
    current = objects.map((o, i) => i).filter((i) => {
      const o = objects[i];
      if (q && !hay[i].includes(q)) return false;
      if (kind && !o.kinds[kind]) return false;
      if (res) return o.drops.some((d) => d.id === res && howOk(d, how));
      return !how || o.drops.some((d) => howOk(d, how));
    });
    // com recurso escolhido: quem dá mais primeiro (e mais comum no mapa como desempate)
    if (res) current.sort((a, b) => expected(objects[b], res, how) - expected(objects[a], res, how) || objects[b].pois - objects[a].pois);
    count.textContent = tCount('salv.count', current.length);
    shown = 0;
    container.innerHTML = current.length ? '' : `<div class="items-no-results">${esc(t('items.none'))}</div>`;
    moreWrap.hidden = true;
    showMore();
  }

  bindInfoTip(root, (kind, id, el) => {
    if (kind === 'obj') {
      const o = objects[Number(id)];
      if (!o) return null;
      const lines = o.drops.map((d) => `${pick(items.get(d.id) || {}, 'name') || d.id} ×${amount(d.n)}${d.p ? ` (${fmtNum(d.p * 100, 0)}%)` : ''} — ${howLabel(d.how, meta)}`);
      return { icon: o.icon, name: pick(o, 'name'), sub: o.pois ? tCount('salv.inPois', o.pois) : t('salv.onlyWild'), desc: lines.join('\n') };
    }
    return itemTip(items)(kind, id, el);
  });
  [search].forEach((x) => x.addEventListener('input', render));
  [resSel, howSel, kindSel].forEach((x) => x.addEventListener('change', render));
  root.addEventListener('click', (e) => {
    const c = e.target.closest('[data-item-link]');
    if (c && root.contains(c)) { e.preventDefault(); openItemModal(c.dataset.itemLink); }
  });
  if (params.get('q')) search.value = params.get('q');
  if (params.get('r') && resCount.has(params.get('r'))) resSel.value = params.get('r');
  if (params.get('kind')) kindSel.value = params.get('kind');
  render();
}
