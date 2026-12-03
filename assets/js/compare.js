// Modo comparar (Armas, Mods, Comidas): botão "Comparar" nos cards, barra fixa embaixo com os escolhidos e
// uma janela com a tabela lado a lado. Em cada linha o melhor valor fica verde e o pior vermelho
// (dir 1 = maior é melhor, -1 = menor é melhor, 0 = sem destaque). Mesmo visual da comparação de Armaduras.
import { getLang } from './i18n.js';
import { esc, fmtNum } from './data.js';

const TX = {
  pt: {
    add: 'Comparar', added: 'Comparando', compare: 'Comparar ({n})', clear: 'Limpar', close: 'Fechar',
    remove: 'Tirar {name} da comparação', pickMore: 'Escolha pelo menos 2 para comparar.', max: 'Até {n} de cada vez.',
    quality: 'Qualidade', stat: 'Atributo', title: 'Comparação', legend: 'Verde = melhor valor da linha, vermelho = pior. Traço = não tem esse atributo.',
    bar: 'Comparação',
  },
  en: {
    add: 'Compare', added: 'Comparing', compare: 'Compare ({n})', clear: 'Clear', close: 'Close',
    remove: 'Remove {name} from comparison', pickMore: 'Pick at least 2 to compare.', max: 'Up to {n} at a time.',
    quality: 'Quality', stat: 'Stat', title: 'Comparison', legend: 'Green = best value in the row, red = worst. Dash = does not have this stat.',
    bar: 'Comparison',
  },
};
const tx = (k, vars = {}) => (TX[getLang()] || TX.pt)[k].replace(/\{(\w+)\}/g, (_, v) => vars[v] ?? '');

/**
 * @param {object} o
 * @param {HTMLElement} o.root       página (a barra some quando a página sai da tela)
 * @param {HTMLElement} o.container  onde ficam os cards (recebe o clique do botão)
 * @param {(id:string)=>{name:string, icon?:string}} o.info
 * @param {(ids:string[], q:number)=>Array<{label:string, vals:(number|null)[], fmt?:(v:number)=>string, dir?:number}>} o.rows
 * @param {boolean} [o.quality]      mostra os botões Q1..Q6
 * @param {number} [o.max]
 */
export function setupCompare({ root, container, info, rows, quality = false, max = 4 }) {
  let chosen = [];
  let q = 6;
  const bar = document.createElement('div');
  bar.className = 'cmp-bar';
  bar.hidden = true;
  bar.setAttribute('role', 'region');
  const modal = document.createElement('div');
  modal.className = 'cmp-modal';
  modal.hidden = true;
  document.body.append(bar, modal);

  const place = () => {
    const main = document.querySelector('main') || root;
    const r = main.getBoundingClientRect();
    bar.style.left = `${Math.max(8, r.left + 8)}px`;
    bar.style.right = `${Math.max(8, window.innerWidth - r.right + 8)}px`;
  };
  // a barra e a janela ficam no <body>; somem quando a página sai da tela (troca de página no site)
  const watcher = new MutationObserver(() => cleanup());
  const cleanup = () => {
    if (root.isConnected) return;
    watcher.disconnect();
    bar.remove(); modal.remove();
    document.body.classList.remove('cmp-open');
    window.removeEventListener('resize', place);
    document.removeEventListener('keydown', onKey);
  };
  const onKey = (e) => { if (e.key === 'Escape' && !modal.hidden) close(); };
  watcher.observe(document.querySelector('main') || document.body, { childList: true, subtree: true });
  window.addEventListener('resize', place);
  document.addEventListener('keydown', onKey);

  const button = (id) => {
    const on = chosen.includes(id);
    return `<button type="button" class="cmp-add-btn${on ? ' is-active' : ''}" data-cmp-id="${esc(id)}" aria-pressed="${on}">${esc(on ? tx('added') : tx('add'))}</button>`;
  };

  function syncButtons() {
    container.querySelectorAll('[data-cmp-id]').forEach((b) => {
      const on = chosen.includes(b.dataset.cmpId);
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', String(on));
      b.textContent = on ? tx('added') : tx('add');
    });
  }

  function renderBar(msg = '') {
    bar.hidden = !chosen.length;
    bar.setAttribute('aria-label', tx('bar'));
    if (!chosen.length) return;
    place();
    bar.innerHTML = `<div class="cmp-bar-items">${chosen.map((id) => {
      const x = info(id);
      return `<button type="button" class="cmp-chip" data-cmp-remove="${esc(id)}" title="${esc(tx('remove', { name: x.name }))}" aria-label="${esc(tx('remove', { name: x.name }))}">
        ${x.icon ? `<img src="${esc(x.icon)}" alt="" width="36" height="36" />` : ''}<span>${esc(x.name)}</span><b aria-hidden="true">×</b></button>`;
    }).join('')}</div>
      <div class="cmp-bar-actions">
        ${msg ? `<small class="cmp-bar-msg">${esc(msg)}</small>` : chosen.length < 2 ? `<small class="cmp-bar-msg">${esc(tx('pickMore'))}</small>` : ''}
        <button type="button" class="build-action-btn cmp-go" data-cmp-open ${chosen.length < 2 ? 'disabled' : ''}>${esc(tx('compare', { n: chosen.length }))}</button>
        <button type="button" class="tier-btn cmp-clear" data-cmp-clear>${esc(tx('clear'))}</button>
      </div>`;
  }

  function table() {
    const list = rows(chosen, q).filter((r) => r.vals.some((v) => v != null));
    const head = chosen.map((id) => {
      const x = info(id);
      return `<th scope="col">${x.icon ? `<img src="${esc(x.icon)}" alt="" width="40" height="40" />` : ''}<span>${esc(x.name)}</span></th>`;
    }).join('');
    const body = list.map((r) => {
      const nums = r.vals.filter((v) => v != null);
      const hi = Math.max(...nums); const lo = Math.min(...nums);
      const dir = r.dir ?? 1;
      const diff = dir && nums.length >= 2 && hi !== lo;
      const fmt = r.fmt || ((v) => fmtNum(v, 2));
      return `<tr><th scope="row">${esc(r.label)}</th>${r.vals.map((v) => {
        let cls = '';
        if (diff && v != null) {
          const best = dir > 0 ? hi : lo; const worst = dir > 0 ? lo : hi;
          cls = v === best ? 'cmp-best' : v === worst ? 'cmp-worst' : '';
        }
        return `<td class="${cls}">${v == null ? '—' : esc(fmt(v))}</td>`;
      }).join('')}</tr>`;
    }).join('');
    return `<div class="guide-table-wrap"><table class="guide-table cmp-table"><thead><tr><th scope="col">${esc(tx('stat'))}</th>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
  }

  function renderModal() {
    modal.innerHTML = `<div class="cmp-panel" role="dialog" aria-modal="true" aria-labelledby="cmpTitle">
      <header class="cmp-head"><h2 id="cmpTitle">${esc(tx('title'))}</h2>
        <button type="button" class="tier-btn cmp-close" data-cmp-close aria-label="${esc(tx('close'))}">${esc(tx('close'))}</button></header>
      ${quality ? `<div class="cmp-q"><span>${esc(tx('quality'))}</span>${[1, 2, 3, 4, 5, 6].map((n) => `<button type="button" class="guide-chip${n === q ? ' is-active' : ''}" data-cmp-q="${n}" aria-pressed="${n === q}">Q${n}</button>`).join('')}</div>` : ''}
      ${table()}
      <p class="cmp-legend">${esc(tx('legend'))}</p>
    </div>`;
  }

  function open() {
    if (chosen.length < 2) return;
    renderModal();
    modal.hidden = false;
    document.body.classList.add('cmp-open');
    modal.querySelector('[data-cmp-close]')?.focus();
  }
  function close() {
    modal.hidden = true;
    document.body.classList.remove('cmp-open');
    bar.querySelector('[data-cmp-open]')?.focus();
  }

  function toggle(id) {
    let msg = '';
    if (chosen.includes(id)) chosen = chosen.filter((x) => x !== id);
    else if (chosen.length >= max) msg = tx('max', { n: max });
    else chosen.push(id);
    syncButtons();
    renderBar(msg);
  }

  container.addEventListener('click', (e) => {
    const b = e.target.closest('[data-cmp-id]');
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();
    toggle(b.dataset.cmpId);
  });
  bar.addEventListener('click', (e) => {
    const rm = e.target.closest('[data-cmp-remove]');
    if (rm) { toggle(rm.dataset.cmpRemove); return; }
    if (e.target.closest('[data-cmp-open]')) open();
    if (e.target.closest('[data-cmp-clear]')) { chosen = []; syncButtons(); renderBar(); }
  });
  modal.addEventListener('click', (e) => {
    if (e.target === modal || e.target.closest('[data-cmp-close]')) { close(); return; }
    const qb = e.target.closest('[data-cmp-q]');
    if (qb) { q = Number(qb.dataset.cmpQ); renderModal(); modal.querySelector(`[data-cmp-q="${q}"]`)?.focus(); }
  });

  return { button, sync: syncButtons };
}
