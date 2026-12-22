// Checklist pessoal: livros e revistas lidos, POIs visitados e comerciantes achados.
// Fica só neste navegador (localStorage '7dtd-checklist' = { tipo: [ids] }).
// Uso numa página:
//   checkBox(kind, id)         -> HTML da caixinha (o texto muda por tipo: "Já li", "Já visitei", "Já achei")
//   mountChecklistBar(el, { kind, total: () => ids, onChange }) -> barra "x de y", filtro e "Limpar"
//   passes(kind, id, filter)   -> a página usa para esconder o que já fez ou o que falta
// Os textos ficam aqui (PT/EN) para não crescer o i18n.js.
import { getLang } from './i18n.js';
import { helpTip } from './help-tip.js';

const KEY = '7dtd-checklist';
const S = {
  pt: {
    books: 'Já li', mags: 'Já li', pois: 'Já visitei', traders: 'Já achei',
    count_books: '{a} de {b} livros lidos', count_mags: '{a} de {b} revistas lidas',
    count_pois: '{a} de {b} POIs visitados', count_traders: '{a} de {b} comerciantes achados',
    all: 'Mostrar todos', todo: 'Só os que faltam', done: 'Só os que já marquei',
    clear: 'Limpar marcações', confirm: 'Apagar todas as marcações de "{what}"? Isso não pode ser desfeito.',
    what_books: 'livros e revistas', what_pois: 'POIs visitados', what_traders: 'comerciantes achados',
    help: 'Marque a caixinha de cada um que você já fez. Fica salvo só neste navegador (não vai para a sua conta) e você pode limpar quando quiser.',
    filter: 'Filtro da checklist',
  },
  en: {
    books: 'Read', mags: 'Read', pois: 'Visited', traders: 'Found',
    count_books: '{a} of {b} books read', count_mags: '{a} of {b} magazines read',
    count_pois: '{a} of {b} POIs visited', count_traders: '{a} of {b} traders found',
    all: 'Show all', todo: 'Only missing ones', done: 'Only checked ones',
    clear: 'Clear checks', confirm: 'Delete every check in "{what}"? This cannot be undone.',
    what_books: 'books and magazines', what_pois: 'visited POIs', what_traders: 'found traders',
    help: 'Tick the box of everything you have already done. It is saved only in this browser (not in your account) and you can clear it anytime.',
    filter: 'Checklist filter',
  },
};
export function T(key, vars) {
  let s = (S[getLang()] || S.pt)[key] ?? S.pt[key] ?? key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
  return s;
}
const escAttr = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function read() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '{}');
    return v && typeof v === 'object' ? v : {};
  } catch (e) { return {}; }
}
function write(v) {
  try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { /* armazenamento cheio ou bloqueado */ }
}
function setOf(kind) { return new Set(read()[kind] || []); }

export function isDone(kind, id) { return setOf(kind).has(String(id)); }

export function setDone(kind, id, on) {
  const all = read();
  const s = new Set(all[kind] || []);
  if (on) s.add(String(id)); else s.delete(String(id));
  all[kind] = [...s];
  write(all);
}

export function clearKinds(kinds) {
  const all = read();
  kinds.forEach((k) => delete all[k]);
  write(all);
}

export function countDone(kind, ids) {
  const s = setOf(kind);
  return ids.reduce((n, id) => n + (s.has(String(id)) ? 1 : 0), 0);
}

// filtro: 'all' | 'todo' | 'done'
export function passes(kind, id, filter) {
  if (!filter || filter === 'all') return true;
  return isDone(kind, id) === (filter === 'done');
}

export function checkBox(kind, id, { label = '' } = {}) {
  const on = isDone(kind, id);
  return `<label class="ck-box${on ? ' is-on' : ''}"><input type="checkbox" data-ck-kind="${escAttr(kind)}" data-ck-id="${escAttr(id)}"${on ? ' checked' : ''} /><span>${escAttr(label || T(kind))}</span></label>`;
}

// barra com contador(es), filtro e botão Limpar. groups: [{ kind, ids: () => [...] }]
// what: nome do que vai ser apagado (chave what_*). onChange(filter) é chamado ao marcar, filtrar ou limpar.
export function mountChecklistBar(el, { groups, what, onChange }) {
  if (!el) return { filter: () => 'all', refresh() {} };
  let filter = 'all';
  el.classList.add('ck-bar');
  el.innerHTML = `
    <div class="ck-counts" aria-live="polite"></div>
    <select class="items-filter-select ck-filter" aria-label="${escAttr(T('filter'))}">
      ${['all', 'todo', 'done'].map((f) => `<option value="${f}">${escAttr(T(f))}</option>`).join('')}
    </select>
    <button type="button" class="map-btn map-btn-sm ck-clear">${escAttr(T('clear'))}</button>
    ${helpTip(T('help'))}`;
  const counts = el.querySelector('.ck-counts');
  function refresh() {
    counts.innerHTML = groups.map((g) => {
      const ids = g.ids();
      const a = countDone(g.kind, ids);
      const pct = ids.length ? Math.round((a / ids.length) * 100) : 0;
      return `<span class="ck-count"><strong>${escAttr(T(`count_${g.kind}`, { a, b: ids.length }))}</strong><span class="ck-meter" aria-hidden="true"><i style="width:${pct}%"></i></span></span>`;
    }).join('');
  }
  el.querySelector('.ck-filter').addEventListener('change', (e) => { filter = e.target.value; onChange?.(filter); });
  el.querySelector('.ck-clear').addEventListener('click', () => {
    if (!window.confirm(T('confirm', { what: T(`what_${what}`) }))) return;
    clearKinds(groups.map((g) => g.kind));
    refresh();
    onChange?.(filter);
  });
  refresh();
  return { filter: () => filter, refresh };
}

// marca/desmarca pelas caixinhas dentro de container (delegado: serve para cartões desenhados depois)
export function bindCheckboxes(container, onToggle) {
  container.addEventListener('change', (e) => {
    const box = e.target.closest('input[data-ck-kind]');
    if (!box) return;
    setDone(box.dataset.ckKind, box.dataset.ckId, box.checked);
    box.closest('.ck-box')?.classList.toggle('is-on', box.checked);
    onToggle?.(box);
  });
}
