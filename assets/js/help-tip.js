// Ícone "?" de ajuda: as instruções de uso da página ficam escondidas num balão.
// Uso no HTML (texto da chave i18n, PT/EN):
//   <button type="button" class="help-tip" data-i18n-help="wb.pickHint">?</button>
//   várias chaves viram parágrafos: data-i18n-help="cmd.how1|cmd.how2"; chaves com HTML: data-i18n-help-html="..."
// Uso no JS: helpTip(t('chave')) devolve o HTML do botão; setHelp(el, texto) troca o texto de um botão existente.
// O balão aparece ao passar o mouse e no foco do teclado; tocar/clicar abre e fecha (celular). Nunca sai da tela.
// O atributo é data-help (e não data-tip) porque data-tip já é usado pelas dicas de itens deste site.
import { t } from './i18n.js';

const escAttr = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escText = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// HTML do botão "?" com o texto da ajuda (texto simples; "\n" separa parágrafos). html: true só para textos do próprio site.
export function helpTip(text, { html = false, cls = '' } = {}) {
  if (!text) return '';
  return `<button type="button" class="help-tip${cls ? ` ${cls}` : ''}" aria-label="${escAttr(t('site.help'))}" ${html ? 'data-help-html' : 'data-help'}="${escAttr(text)}">?</button>`;
}

// troca o texto de um "?" que já está na página (ex.: muda conforme o estado)
export function setHelp(el, text) {
  if (!el) return;
  el.dataset.help = text || '';
  el.hidden = !text;
  if (pop && openFor === el) render(el);
}

let pop = null;
let openFor = null;
let pinned = false;
let ready = false;

function box() {
  if (!pop || !pop.isConnected) {
    pop = document.createElement('div');
    pop.className = 'help-tip-pop';
    pop.id = 'help-tip-pop';
    pop.setAttribute('role', 'tooltip');
    pop.hidden = true;
    document.body.appendChild(pop);
  }
  return pop;
}

function render(btn) {
  const html = btn.dataset.helpHtml;
  const parts = String(html ?? btn.dataset.help ?? '').split('\n').filter((s) => s.trim());
  box().innerHTML = parts.map((p) => `<p>${html != null ? p : escText(p)}</p>`).join('');
}

function place(btn) {
  const r = btn.getBoundingClientRect();
  const pad = 8;
  pop.style.left = '0px';
  pop.style.top = '0px';
  const w = pop.offsetWidth;
  const h = pop.offsetHeight;
  const vw = document.documentElement.clientWidth || window.innerWidth;
  const vh = window.innerHeight;
  let top = r.bottom + 6;
  if (top + h > vh - pad && r.top - h - 6 >= pad) top = r.top - h - 6;
  top = Math.max(pad, Math.min(top, vh - h - pad));
  const left = Math.max(pad, Math.min(r.left + r.width / 2 - w / 2, vw - w - pad));
  pop.style.left = `${Math.round(left)}px`;
  pop.style.top = `${Math.round(top)}px`;
}

function show(btn, pin = false) {
  if (!btn.isConnected || (!btn.dataset.help && btn.dataset.helpHtml == null)) return;
  if (openFor && openFor !== btn) hide();
  render(btn);
  pop.hidden = false;
  openFor = btn;
  pinned = pin || pinned;
  btn.classList.add('is-open');
  btn.setAttribute('aria-describedby', 'help-tip-pop');
  place(btn);
}

export function hideHelp() {
  if (openFor) {
    openFor.classList.remove('is-open');
    openFor.removeAttribute('aria-describedby');
  }
  openFor = null;
  pinned = false;
  if (pop) pop.hidden = true;
}
const hide = hideHelp;

export function initHelpTips() {
  if (ready) return;
  ready = true;
  box();
  const tipOf = (e) => e.target.closest?.('.help-tip');
  document.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'touch') return;
    const b = tipOf(e);
    if (b && b !== openFor) show(b);
  });
  document.addEventListener('pointerout', (e) => {
    const b = tipOf(e);
    if (b && b === openFor && !pinned && !b.contains(e.relatedTarget)) hide();
  });
  document.addEventListener('focusin', (e) => {
    const b = tipOf(e);
    if (b && b !== openFor && b.matches(':focus-visible')) show(b);
  });
  document.addEventListener('focusout', (e) => {
    const b = tipOf(e);
    if (b && b === openFor && !pinned) hide();
  });
  document.addEventListener('click', (e) => {
    const b = tipOf(e);
    if (b) {
      e.preventDefault();
      e.stopPropagation();
      if (b === openFor && pinned) hide(); else show(b, true);
      return;
    }
    if (openFor && !pop.contains(e.target)) hide();
  }, true);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && openFor) { const b = openFor; hide(); b.focus(); }
  });
  const replace = () => { if (openFor) { if (openFor.isConnected) place(openFor); else hide(); } };
  window.addEventListener('scroll', replace, true);
  window.addEventListener('resize', replace);
  window.addEventListener('hashchange', hide);
}
