// Comandos de console/admin do 7 Days to Die: busca, categorias, sintaxe da ajuda do jogo, permissão e botão de copiar.
// Dados: assets/data/commands.json (tools/build_commands.py, lido da DLL do jogo; textos PT em tools/commands_text.py).
import { t, tCount, getLang } from '../i18n.js';
import { loadData, esc, normalize, moreBlock } from '../data.js';

const PAGE = 40;
const EXAMPLES = ['giveself', 'debugmenu', 'settime', 'spawnentity', 'teleport', 'kick'];

export async function initCommandsPage(root, params) {
  const input = root.querySelector('#cmd-search');
  const exEl = root.querySelector('#cmd-examples');
  const catsEl = root.querySelector('#cmd-cats');
  const permSel = root.querySelector('#cmd-perm');
  const count = root.querySelector('#cmd-count');
  const list = root.querySelector('#cmd-list');
  let data;
  try {
    data = await loadData('commands');
  } catch (e) {
    list.innerHTML = `<div class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</div>`;
    return;
  }
  const L = () => (getLang() === 'en' ? 'en' : 'pt');
  const cmds = data.list.map((c, i) => ({ ...c, i, hay: normalize(`${c.c} ${c.alt.join(' ')} ${c.pt} ${c.en} ${c.help}`) }));
  let cat = 'all';
  let current = [];
  let shown = 0;
  if (params?.get('q')) input.value = params.get('q');
  if (params?.get('cat') && data.cats[params.get('cat')]) cat = params.get('cat');

  const moreWrap = document.createElement('div');
  moreWrap.className = 'items-more';
  moreWrap.hidden = true;
  moreWrap.innerHTML = '<button type="button" class="map-btn items-more-btn"></button><small class="items-more-info"></small>';
  list.after(moreWrap);
  const moreBtn = moreWrap.querySelector('button');
  const moreInfo = moreWrap.querySelector('small');

  function cardHtml(c) {
    const lang = L();
    const copyText = c.ex || c.alt.slice().sort((a, b) => a.length - b.length)[0] || c.c;
    return `<article class="cmd-card" id="cmd-${esc(c.c)}">
      <header>
        <code class="cmd-name">${esc(c.c)}</code>
        ${c.alt.map((a) => `<code class="cmd-alt" title="${esc(t('cmd.altTitle'))}">${esc(a)}</code>`).join('')}
        <span class="cmd-cat">${esc(data.cats[c.cat]?.[lang] || c.cat)}</span>
        <span class="cmd-perm ${c.perm >= 1000 ? 'is-all' : 'is-admin'}" title="${esc(t('cmd.permTitle', { n: c.perm }))}">${esc(t(c.perm >= 1000 ? 'cmd.permAll' : 'cmd.permAdmin'))}</span>
        ${c.client ? `<span class="cmd-client" title="${esc(t('cmd.clientTitle'))}">${esc(t('cmd.client'))}</span>` : ''}
      </header>
      <p>${esc(c[lang] || c.en)}</p>
      ${c.syntax.length ? `<div class="cmd-syntax"><span>${esc(t('cmd.syntax'))}</span>${c.syntax.map((s) => `<code>${esc(s)}</code>`).join('')}</div>` : ''}
      <footer>
        ${c.ex ? `<span class="cmd-ex-label">${esc(t('cmd.example'))}</span><code class="cmd-ex">${esc(c.ex)}</code>` : ''}
        <button type="button" class="map-btn cmd-copy" data-copy="${esc(copyText)}">${esc(t('cmd.copy'))}</button>
      </footer>
      ${c.help ? moreBlock(`<p class="cmd-help-note">${esc(t('cmd.helpNote'))}</p><pre class="cmd-help">${esc(c.help)}</pre>`) : ''}
    </article>`;
  }

  function showMore() {
    const slice = current.slice(shown, shown + PAGE);
    list.insertAdjacentHTML('beforeend', slice.map(cardHtml).join(''));
    shown += slice.length;
    const left = current.length - shown;
    moreWrap.hidden = left <= 0;
    moreBtn.textContent = t('items.showMore', { n: Math.min(PAGE, left) });
    moreInfo.textContent = t('items.shownOf', { a: shown, b: current.length });
  }
  moreBtn.addEventListener('click', showMore);

  function renderChrome() {
    const lang = L();
    const n = (k) => cmds.filter((c) => k === 'all' || c.cat === k).length;
    catsEl.innerHTML = [['all', t('cmd.all')], ...Object.entries(data.cats).map(([k, v]) => [k, v[lang]])]
      .map(([k, label]) => `<button type="button" class="guide-chip${k === cat ? ' is-active' : ''}" aria-pressed="${k === cat}" data-cat="${esc(k)}">${esc(label)} <small>${n(k)}</small></button>`).join('');
    exEl.innerHTML = `<span>${esc(t('cmd.tryThis'))}</span>${EXAMPLES.map((k) => `<button type="button" class="guide-chip cmd-example" data-example="${esc(k)}">${esc(k)}</button>`).join('')}`;
  }

  function render() {
    renderChrome();
    const q = normalize(input.value).trim();
    const words = q.split(/\s+/).filter(Boolean);
    const perm = permSel.value;
    current = cmds.filter((c) => (cat === 'all' || c.cat === cat)
      && (!perm || (perm === 'all' ? c.perm >= 1000 : c.perm < 1000))
      && words.every((w) => c.hay.includes(w)));
    // o nome exato (ou apelido) primeiro
    if (q) {
      const exact = (c) => (c.c.toLowerCase() === q || c.alt.some((a) => a.toLowerCase() === q) ? 0 : c.c.toLowerCase().startsWith(q) ? 1 : 2);
      current.sort((a, b) => exact(a) - exact(b) || a.i - b.i);
    }
    count.textContent = tCount('cmd.count', current.length);
    shown = 0;
    list.innerHTML = current.length ? '' : `<div class="items-no-results">${esc(t('cmd.none'))}</div>`;
    moreWrap.hidden = true;
    showMore();
  }

  input.addEventListener('input', render);
  permSel.addEventListener('change', render);
  catsEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-cat]');
    if (!b) return;
    cat = b.dataset.cat;
    render();
  });
  exEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-example]');
    if (!b) return;
    input.value = b.dataset.example;
    cat = 'all';
    render();
  });
  root.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-copy]');
    if (!b) return;
    let ok = true;
    try { await navigator.clipboard.writeText(b.dataset.copy); } catch (err) {
      // sem permissão da área de transferência: copia por um campo de texto escondido
      const ta = document.createElement('textarea');
      ta.value = b.dataset.copy;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
      ta.remove();
    }
    b.textContent = t(ok ? 'cmd.copied' : 'cmd.copyFail');
    setTimeout(() => { if (b.isConnected) b.textContent = t('cmd.copy'); }, 1400);
  });
  render();
}
