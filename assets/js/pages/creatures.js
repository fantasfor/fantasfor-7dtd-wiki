// Zumbis e animais (entityclasses.xml). Zumbis: um cartão por tipo, com uma linha por versão
// (normal, feroz, radiado, carregado, infernal). Animais: vida, XP e o que dão ao esquartejar.
import { t, tCount, pick } from '../i18n.js';
import { loadData, loadIndex, esc, normalize, fmtNum, ingredientChip, openItemModal } from '../data.js';
import { copyLinkButton } from '../share.js';

const VARIANTS = ['normal', 'feral', 'radiated', 'charged', 'infernal'];

export async function initCreaturesPage(root, params, kind) {
  const search = root.querySelector('#db-search');
  const count = root.querySelector('#db-count');
  const container = root.querySelector('#db-container');
  let all = [];
  let items = new Map();
  try {
    [all, items] = await Promise.all([loadData('creatures'), loadIndex('items')]);
  } catch (e) {
    container.innerHTML = `<div class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</div>`;
    return;
  }
  if (params.get('q')) search.value = params.get('q');
  // link próprio (#zumbis?c=id ou #animais?c=id): filtra por ele e destaca o cartão
  const target = all.find((c) => c.id === params.get('c'));
  if (target) search.value = pick(target, 'name');
  const page = kind === 'zombie' ? 'zumbis' : 'animais';

  // agrupa as versões pelo zumbi base
  const groups = new Map();
  all.filter((c) => c.kind === kind).forEach((c) => {
    const key = kind === 'zombie' ? c.base : c.id;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(c);
  });
  const list = [...groups.values()].map((vs) => {
    vs.sort((a, b) => VARIANTS.indexOf(a.variant) - VARIANTS.indexOf(b.variant));
    return { main: vs.find((v) => v.variant === 'normal') || vs[0], vs };
  });

  const harvest = (c) => (c.harvest?.length ? `<div class="creature-drops"><span class="creature-drops-title">${esc(t('creatures.harvest'))}</span>
    <div class="creature-drops-list">${c.harvest.map((h) => ingredientChip(items, h.id, h.n)).join('')}</div></div>` : '');

  // ícone do jogo num círculo; nos zumbis, um anel por versão (feroz, radiado...)
  const portrait = (c, vs = [c]) => (c.icon ? `<span class="creature-ico${c.hostile ? ' is-hostile' : ''}">
      <img src="${esc(c.icon)}" alt="" loading="lazy" />
      ${vs.length > 1 ? `<span class="creature-rings">${vs.map((v) => `<i class="variant-${esc(v.variant)}"></i>`).join('')}</span>` : ''}</span>` : '');
  // foto do modelo 3D do jogo em cima; o ícone do jogo fica ao lado do nome
  const head = (c, vs, sub = '') => `${c.photo ? `<div class="creature-photo-box"><img class="creature-3d" src="${esc(c.photo)}" alt="${esc(pick(c, 'name'))}" loading="lazy" width="256" height="256" /></div>` : ''}
    <div class="creature-head">${portrait(c, vs)}<div><h3 class="item-card-title">${esc(pick(c, 'name'))}</h3>${sub}</div></div>`;

  function zombieCard({ main, vs }) {
    return `
      <article class="item-card creature-card${target && vs.includes(target) ? ' is-target' : ''}">
        ${head(main, vs)}
        <div class="q-table-wrap"><table class="q-table">
          <thead><tr><th></th><th>${esc(t('creatures.hp'))}</th><th>${esc(t('creatures.xp'))}</th><th>${esc(t('creatures.speed'))}</th></tr></thead>
          <tbody>${vs.map((v) => `<tr class="variant-${esc(v.variant)}"><th scope="row"><span class="variant-dot"></span>${esc(t(`creatures.v.${v.variant}`))}</th>
            <td>${v.hp ? esc(fmtNum(v.hp, 0)) : '—'}</td><td>${v.xp ? esc(fmtNum(v.xp, 0)) : '—'}</td><td>${v.speed ? esc(fmtNum(v.speed, 2)) : '—'}</td></tr>`).join('')}</tbody>
        </table></div>
        ${harvest(main)}
        ${copyLinkButton(`#${page}?c=${encodeURIComponent(main.id)}`, 'creature-link')}
      </article>`;
  }

  function animalCard({ main }) {
    return `
      <article class="item-card creature-card${target === main ? ' is-target' : ''}">
        ${head(main, [main], `<span class="item-card-category">${esc(t(main.hostile ? 'creatures.hostile' : 'creatures.passive'))}</span>`)}
        <dl class="creature-facts">
          ${main.hp ? `<div><dt>${esc(t('creatures.hp'))}</dt><dd>${esc(fmtNum(main.hp, 0))}</dd></div>` : ''}
          ${main.xp ? `<div><dt>${esc(t('creatures.xp'))}</dt><dd>${esc(fmtNum(main.xp, 0))}</dd></div>` : ''}
          ${main.speed ? `<div><dt>${esc(t('creatures.speed'))}</dt><dd>${esc(fmtNum(main.speed, 2))}</dd></div>` : ''}
        </dl>
        ${harvest(main)}
        ${copyLinkButton(`#${page}?c=${encodeURIComponent(main.id)}`, 'creature-link')}
      </article>`;
  }

  function render() {
    const q = normalize(search.value);
    const shown = list.filter((g) => !q || g.vs.some((v) => normalize(`${v.name_pt} ${v.name_en}`).includes(q)))
      .sort((a, b) => pick(a.main, 'name').localeCompare(pick(b.main, 'name')));
    count.textContent = tCount('creatures.count', shown.length);
    container.innerHTML = shown.length ? shown.map(kind === 'zombie' ? zombieCard : animalCard).join('')
      : `<div class="items-no-results">${esc(t('creatures.none'))}</div>`;
  }
  search.addEventListener('input', render);
  container.addEventListener('click', (e) => {
    const link = e.target.closest('[data-item-link]');
    if (!link) return;
    e.preventDefault();
    openItemModal(link.dataset.itemLink);
  });
  render();
}
