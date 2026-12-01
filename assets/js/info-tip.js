// Dica decorada (mesma caixa .talent-tip do Builder Maker) para qualquer ícone com data-tip="tipo:id".
// Aparece rápido ao passar o mouse; no celular, ao tocar (some ao tocar fora ou rolar a página).
// Uso: bindInfoTip(container, (tipo, id, el) => ({ icon, name, sub, desc, note }) | null)
import { esc, escLines } from './data.js';
import { pick } from './i18n.js';

let tip = null;
let tipFor = null;
let timer = null;
let listening = false;

function box() {
  if (!tip || !tip.isConnected) {
    tip = document.createElement('div');
    tip.className = 'talent-tip info-tip';
    tip.setAttribute('role', 'tooltip');
    tip.hidden = true;
    document.body.appendChild(tip);
  }
  if (!listening) {
    listening = true;
    window.addEventListener('scroll', () => hideInfoTip(), true);
    window.addEventListener('hashchange', () => hideInfoTip());
  }
  return tip;
}

export function hideInfoTip() {
  clearTimeout(timer);
  tipFor = null;
  if (tip) tip.hidden = true;
}

function place(target) {
  const r = target.getBoundingClientRect();
  const pad = 8;
  tip.style.left = '0px';
  tip.style.top = '0px';
  const w = tip.offsetWidth;
  const h = tip.offsetHeight;
  let top = r.bottom + pad;
  if (top + h > window.innerHeight - pad) top = r.top - h - pad;
  top = Math.max(pad, Math.min(top, window.innerHeight - h - pad));
  const left = Math.max(pad, Math.min(r.left + r.width / 2 - w / 2, window.innerWidth - w - pad));
  tip.style.left = `${Math.round(left)}px`;
  tip.style.top = `${Math.round(top)}px`;
}

const short = (s, n = 420) => (s.length > n ? `${s.slice(0, n).replace(/\s+\S*$/, '')}…` : s);

function show(target, resolve) {
  if (!target.isConnected) return;
  const [kind, id] = (target.dataset.tip || '').split(/:(.*)/s);
  const d = resolve(kind, id, target);
  if (!d) { hideInfoTip(); return; }
  box();
  tip.innerHTML = `<div class="talent-tip-head">${d.icon ? `<img src="${esc(d.icon)}" alt="" />` : ''}<div><strong>${esc(d.name || '')}</strong>${d.sub ? `<span>${esc(d.sub)}</span>` : ''}</div></div>
    ${d.desc ? `<p>${escLines(short(d.desc))}</p>` : ''}${d.note ? `<p class="talent-tip-excl">${esc(d.note)}</p>` : ''}`;
  tip.hidden = false;
  tipFor = target;
  place(target);
}

export function bindInfoTip(root, resolve) {
  box();
  root.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'touch') return;
    const target = e.target.closest('[data-tip]');
    if (!target || target === tipFor) return;
    clearTimeout(timer);
    timer = setTimeout(() => show(target, resolve), 60);
  });
  root.addEventListener('pointerout', (e) => {
    const target = e.target.closest('[data-tip]');
    if (target && !target.contains(e.relatedTarget)) hideInfoTip();
  });
  root.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return;
    const target = e.target.closest('[data-tip]');
    if (target) show(target, resolve); else hideInfoTip();
  });
  root.addEventListener('click', (e) => { if (e.pointerType !== 'touch') hideInfoTip(); });
}

// resolvedor padrão para itens do jogo (items.json)
export const itemTip = (items, extra = () => ({})) => (kind, id, el) => {
  if (kind !== 'item') return null;
  const it = items.get(id);
  if (!it) return null;
  return { icon: it.icon, name: pick(it, 'name'), desc: pick(it, 'desc'), ...extra(it, el) };
};
