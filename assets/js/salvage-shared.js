// Partes comuns de Recursos e Sucatear o mapa (dados de tools/build_salvage.py).
// how = como o drop sai: salvage (ferramenta de desmontar), salvageEnd (ao terminar de desmontar),
//       any (qualquer ferramenta ou arma), mine (picareta/machado; armas comuns tiram 25%), destroy (ao quebrar),
//       perk:<tag> (só com o perk/livro indicado em meta.perks).
import { t, pick, getLang } from './i18n.js';
import { esc, fmtNum } from './data.js';

export const HOW_ORDER = ['salvage', 'salvageEnd', 'any', 'mine', 'destroy', 'perk'];
export const howKey = (how) => (how.startsWith('perk:') ? 'perk' : how);

export function howLabel(how, meta) {
  if (how.startsWith('perk:')) {
    const p = meta?.perks?.[how.slice(5)];
    return t('salv.how.perk', { name: p ? p[getLang()] || p.pt : '?' });
  }
  return t(`salv.how.${how}`);
}

export const amount = (n) => (n[0] === n[1] ? fmtNum(n[0], 0) : `${fmtNum(n[0], 0)}–${fmtNum(n[1], 0)}`);

// ícone do item com quantidade e chance; abre a janela do item e mostra a dica decorada
export function dropChip(items, d) {
  const it = items.get(d.id);
  const name = it ? pick(it, 'name') : d.id;
  return `<a href="#" class="ing-chip salv-drop" data-item-link="${esc(d.id)}" data-tip="item:${esc(d.id)}" aria-label="${esc(name)}">
    ${it?.icon ? `<img class="ing-icon" src="${esc(it.icon)}" alt="" loading="lazy" />` : ''}<span class="ing-name">${esc(name)}</span>
    <span class="ing-n">×${esc(amount(d.n))}${d.p ? ` <small>(${esc(fmtNum(d.p * 100, d.p < 0.01 ? 1 : 0))}%)</small>` : ''}</span></a>`;
}

// drops agrupados por forma de coleta
export function dropsByHow(items, drops, meta) {
  const groups = new Map();
  drops.forEach((d) => {
    const k = d.how;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(d);
  });
  return [...groups.entries()]
    .sort((a, b) => HOW_ORDER.indexOf(howKey(a[0])) - HOW_ORDER.indexOf(howKey(b[0])))
    .map(([how, list]) => `<div class="salv-how salv-how-${esc(howKey(how))}">
      <span class="salv-how-label">${esc(howLabel(how, meta))}${list.some((d) => d.jm) ? ` <small>${esc(t('salv.junkMiner'))}</small>` : ''}</span>
      <div class="salv-how-drops">${list.map((d) => dropChip(items, d)).join('')}</div></div>`).join('');
}
