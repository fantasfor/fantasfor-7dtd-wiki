// Bancada de trabalho = calculadora de fabricação (recipes.json), no formato da Bancada da Soulmask:
// à esquerda busca, quantidade, resumo (tempo e estações), materiais brutos e etapas; à direita a árvore.
// - "Tenho": para qualquer item (bruto ou intermediário) a pessoa diz quanto já tem; o que tem é usado primeiro
//   (um intermediário que você já tem não precisa ser fabricado, nem os materiais dele). Fica no navegador.
// - Tempo: "time" da receita; sem ele, o jogo soma CraftingIngredientTime x quantidade de cada ingrediente
//   (padrão 1 s; craft-times.json, gerado por tools/build_craft_times.py). Tempo base, sem bônus de perks/livros.
import { t, pick, addStrings, applyI18n } from '../i18n.js';
import { loadData, loadIndex, esc, normalize, iconImg, fmtNum, tierBadge } from '../data.js';
import { helpTip, setHelp } from '../help-tip.js';

addStrings({
  pt: {
    'wbc.subtitle': 'Calculadora de fabricação: escolha o item e a quantidade e veja a árvore, os materiais brutos, as bancadas e o tempo. Diga o que você já tem para descontar.',
    'wbc.summary': 'Resumo',
    'wbc.time': 'Tempo total',
    'wbc.timeTip': 'Tempo base do jogo, somando todas as etapas, sem bônus de perks ou livros.',
    'wbc.stations': 'Estações',
    'wbc.crafts': '{n} fabricações',
    'wbc.raw': 'Materiais brutos',
    'wbc.rawHint': 'Diga quanto você já tem: o que falta aparece em destaque.',
    'wbc.need': 'Precisa',
    'wbc.have': 'Tenho',
    'wbc.missing': 'Falta',
    'wbc.allSet': 'Você já tem todos os materiais brutos.',
    'wbc.steps': 'Etapas de fabricação',
    'wbc.stepsHint': 'Já tem algum intermediário? Coloque em "Tenho" e a árvore não fabrica esse pedaço.',
    'wbc.stepN': '{n}× · {t}',
    'wbc.clearHave': 'Zerar "tenho"',
    'wbc.fromHave': 'tenho {n}',
    'wbc.nothing': 'Você já tem tudo o que precisa para isto.'
  },
  en: {
    'wbc.subtitle': 'Crafting calculator: pick the item and the amount and see the tree, raw materials, stations and time. Tell what you already have to subtract it.',
    'wbc.summary': 'Summary',
    'wbc.time': 'Total time',
    'wbc.timeTip': 'Base game time, adding every step, without perk or book bonuses.',
    'wbc.stations': 'Stations',
    'wbc.crafts': '{n} crafts',
    'wbc.raw': 'Raw materials',
    'wbc.rawHint': 'Tell how many you already have: what is missing is highlighted.',
    'wbc.need': 'Need',
    'wbc.have': 'Have',
    'wbc.missing': 'Missing',
    'wbc.allSet': 'You already have every raw material.',
    'wbc.steps': 'Crafting steps',
    'wbc.stepsHint': 'Already have an intermediate? Put it in "Have" and the tree skips crafting it.',
    'wbc.stepN': '{n}× · {t}',
    'wbc.clearHave': 'Reset "have"',
    'wbc.fromHave': 'have {n}',
    'wbc.nothing': 'You already have everything you need for this.'
  }
});

const MAX_DEPTH = 9;
const HAVE_KEY = '7dtd-wb-have'; // { itemId: quantidade que a pessoa tem }

function fmtTime(s) {
  const v = Math.round(s);
  if (v < 60) return `${v}s`;
  const h = Math.floor(v / 3600);
  const m = Math.floor((v % 3600) / 60);
  const r = v % 60;
  return h ? `${h}h ${String(m).padStart(2, '0')}min` : `${m}min${r ? ` ${r}s` : ''}`;
}

export async function initWorkbenchPage(root, params) {
  // os textos "wbc.*" só existem depois que este arquivo carrega; a página já foi traduzida antes,
  // então traduz de novo aqui (senão o subtítulo aparece como a chave crua "wbc.subtitle")
  applyI18n(root);
  const search = root.querySelector('#wb-search');
  const suggest = root.querySelector('#wb-suggest');
  const qtyEl = root.querySelector('#wb-qty');
  const out = root.querySelector('#wb-result');
  const treeArea = root.querySelector('#wb-tree-area');
  const main = root.querySelector('#wb-main');
  const titleEl = root.querySelector('#wb-tree-title');
  const hintEl = root.querySelector('#wb-hint');

  // no PC as duas colunas ocupam a altura que sobra na tela; no celular empilham (CSS)
  function fitHeight() {
    if (!main.isConnected) { window.removeEventListener('resize', fitHeight); return; }
    const top = main.getBoundingClientRect().top + window.scrollY;
    main.style.setProperty('--wb-h', `${Math.max(460, window.innerHeight - top - 16)}px`);
  }
  window.addEventListener('resize', fitHeight);
  fitHeight();

  let items; let recipes; let benches; let times;
  try {
    [items, recipes, benches, times] = await Promise.all([
      loadIndex('items'), loadData('recipes'), loadData('benches'), loadData('craft-times').catch(() => ({ default: 1, ing: {} }))
    ]);
  } catch (e) {
    out.innerHTML = `<div class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</div>`;
    return;
  }
  const recipesOf = new Map();
  recipes.forEach((r) => { if (!recipesOf.has(r.item)) recipesOf.set(r.item, []); recipesOf.get(r.item).push(r); });
  const craftable = [...recipesOf.keys()].map((id) => items.get(id)).filter(Boolean)
    .map((it) => ({ it, hay: normalize(`${it.name_pt} ${it.name_en}`) }));
  const choice = {};      // item -> índice da receita escolhida
  const groupPick = {};   // "item#grupo" -> material escolhido no "Escolha um"
  let have = {};
  try { have = JSON.parse(localStorage.getItem(HAVE_KEY) || '{}') || {}; } catch (e) { have = {}; }
  const saveHave = () => { try { localStorage.setItem(HAVE_KEY, JSON.stringify(have)); } catch (e) { /* ignora */ } };
  let current = null;

  // árvore recolhida: a caixa "Árvore recolhida" fica salva no navegador; abrir/fechar ramos (+/−) fica na
  // memória enquanto o item não muda (trocar receita, opção, quantidade ou "tenho" não reabre o que a pessoa fechou)
  const collapseBox = root.querySelector('#wb-collapsed');
  const foldAllBtn = root.querySelector('#wb-fold-all');
  let collapsedPref = false;
  try { collapsedPref = localStorage.getItem('7dtd-wb-collapsed') === '1'; } catch (e) { /* modo privado */ }
  if (collapseBox) collapseBox.checked = collapsedPref;
  const openState = new Map();     // caminho do ramo ("item>item>item") -> true aberto / false fechado
  let allOpen = !collapsedPref;    // como fica o ramo que a pessoa não mexeu (o item final sempre abre)
  let foldStats = { toggles: 0, closed: 0 };
  const isOpen = (key, depth) => (openState.has(key) ? openState.get(key) : (allOpen || depth === 0));
  // botão +/− embaixo do item e, se o ramo estiver aberto, os materiais dele (as listas são somadas de qualquer jeito)
  function fold(id, depth, path, html) {
    const key = [...path, id].join('>');
    const open = isOpen(key, depth);
    foldStats.toggles += 1;
    if (!open) foldStats.closed += 1;
    const label = esc(t(open ? 'wb.foldClose' : 'wb.foldOpen'));
    return `<button type="button" class="wb-toggle${open ? '' : ' is-closed'}" data-toggle="${esc(key)}" data-open="${open ? 1 : 0}" aria-expanded="${open}" aria-label="${label}" title="${label}">${open ? '&minus;' : '+'}</button>${open ? html : ''}`;
  }

  const name = (id) => pick(items.get(id), 'name') || id;
  const benchId = (r) => (r.benches || [])[0] || 'backpack';
  const benchName = (id) => (benches[id] ? pick(benches[id], 'name') : t('wb.byHand'));
  const benchHtml = (id) => {
    const b = benches[id];
    return `${b?.icon ? `<img src="${esc(b.icon)}" alt="" loading="lazy" width="64" height="64" />` : ''}<span>${esc(benchName(id))}</span>`;
  };
  const recipeOf = (id) => {
    const rs = recipesOf.get(id) || [];
    const ri = Math.min(choice[id] || 0, rs.length - 1);
    return { rs, ri, r: rs[ri] };
  };
  const ingTime = (id) => times.ing?.[id] ?? times.default ?? 1;
  // segundos de UMA fabricação da receita (com o material escolhido em cada "Escolha um")
  const recipeTime = (id, r) => (r.time != null ? r.time
    : r.ing.reduce((s, g, gi) => s + g.n * ingTime(g.ids[Math.min(groupPick[`${id}#${gi}`] || 0, g.ids.length - 1)]), 0));

  // ---------------------------------------------------------------- cálculo (árvore + listas)
  let raw; let steps; let pool; let usedHave;
  function expand(id, qty, depth, path) {
    // o que a pessoa já tem deste item é usado primeiro
    const take = Math.min(qty, pool.get(id) || 0);
    if (take) { pool.set(id, pool.get(id) - take); usedHave.set(id, (usedHave.get(id) || 0) + take); }
    const need = qty - take;
    const { r } = recipeOf(id);
    if (!r || depth >= MAX_DEPTH || path.has(id)) {
      raw.set(id, (raw.get(id) || 0) + qty); // bruto: o "tenho" entra na lista da esquerda
      if (take) { pool.set(id, pool.get(id) + take); usedHave.set(id, usedHave.get(id) - take); }
      return { html: '', need: qty, take: 0 };
    }
    if (!need) return { html: '', need: 0, take };
    const crafts = Math.ceil(need / (r.count || 1));
    const st = steps.get(id) || { crafts: 0, secs: 0, bench: benchId(r), tool: r.tool };
    st.crafts += crafts;
    st.secs += crafts * recipeTime(id, r);
    steps.set(id, st);
    const next = new Set(path); next.add(id);
    const kids = r.ing.map((g, gi) => {
      const n = crafts * g.n;
      if (g.ids.length < 2) return `<li class="wb-node">${itemNode(g.ids[0], n, depth + 1, next)}</li>`;
      const key = `${id}#${gi}`;
      const sel = Math.min(groupPick[key] || 0, g.ids.length - 1);
      return `<li class="wb-node"><div class="wb-choose">
          <div class="wb-choose-head">&#9670; ${esc(t('wb.chooseOne'))}</div>
          ${g.ids.map((oid, oi) => `<button type="button" class="wb-opt${oi === sel ? ' is-on' : ''}" data-group="${esc(key)}" data-idx="${oi}">
            ${iconImg(items.get(oid), 'wb-opt-icon')}<span class="wb-opt-name">${esc(name(oid))}</span><span class="wb-opt-n">×${esc(fmtNum(n, 0))}</span></button>`).join('')}
        </div>${itemNode(g.ids[sel], n, depth + 1, next, true)}</li>`;
    }).join('');
    return { html: fold(id, depth, path, `<ul class="wb-branch">${kids}</ul>`), need, take };
  }

  function itemNode(id, qty, depth, path, inline = false) {
    const { rs, ri, r } = recipeOf(id);
    const sub = expand(id, qty, depth, path);
    const card = `<div class="wb-card${sub.take && !sub.need ? ' wb-card-have' : ''}">
        <button type="button" class="wb-frame${r ? '' : ' wb-frame-leaf'}" data-item-link="${esc(id)}" title="${esc(name(id))}">${iconImg(items.get(id), 'wb-icon')}</button>
        <span class="wb-name">${tierBadge(items.get(id))}${esc(name(id))}</span>
        <span class="wb-n">×${esc(fmtNum(qty, 0))}</span>
        ${sub.take ? `<span class="wb-have-tag">${esc(t('wbc.fromHave', { n: fmtNum(sub.take, 0) }))}</span>` : ''}
        ${r && sub.need ? `<span class="wb-bench">${benchHtml(benchId(r))}</span>${r.tool && benches[`tool:${r.tool}`] ? `<span class="wb-bench">${benchHtml(`tool:${r.tool}`)}</span>` : ''}
          <span class="wb-time" title="${esc(t('wbc.timeTip'))}">${esc(fmtTime(Math.ceil(sub.need / (r.count || 1)) * recipeTime(id, r)))}</span>` : ''}
        ${rs.length > 1 ? `<select class="wb-alt" data-alt="${esc(id)}" aria-label="${esc(t('wb.otherRecipe'))}">${rs.map((x, i) => `<option value="${i}" ${i === ri ? 'selected' : ''}>${esc(t('wb.recipeN', { n: i + 1 }))}</option>`).join('')}</select>` : ''}
      </div>`;
    return inline ? `${card}${sub.html}` : `${card}${sub.html}`;
  }

  const haveInput = (id) => `<input type="number" class="items-search-input wb-have" min="0" max="999999" inputmode="numeric" value="${have[id] ? esc(have[id]) : ''}" placeholder="0" data-have="${esc(id)}" aria-label="${esc(t('wbc.have'))}: ${esc(name(id))}" />`;

  // a árvore segue o item que a pessoa mexeu: depois de redesenhar, esse controle volta ao mesmo lugar da tela
  // (guardado no próprio treeArea para não depender da ordem em que o código roda)
  function setAnchor(el) {
    treeArea.wbAnchor = null;
    if (!el || !treeArea.contains(el)) return;
    let sel;
    if (el.dataset.alt != null) sel = `[data-alt="${CSS.escape(el.dataset.alt)}"]`;
    else if (el.dataset.toggle != null) sel = `[data-toggle="${CSS.escape(el.dataset.toggle)}"]`;
    else sel = `[data-group="${CSS.escape(el.dataset.group)}"][data-idx="${el.dataset.idx}"]`;
    const r = el.getBoundingClientRect();
    treeArea.wbAnchor = { sel, i: [...treeArea.querySelectorAll(sel)].indexOf(el), x: r.left, y: r.top };
  }
  function followAnchor(sc) {
    const a = treeArea.wbAnchor;
    treeArea.wbAnchor = null;
    if (!a || !sc) return;
    const list = treeArea.querySelectorAll(a.sel);
    const el = list[Math.min(Math.max(a.i, 0), list.length - 1)];
    if (!el) return;
    let r = el.getBoundingClientRect();
    sc.scrollLeft += r.left - a.x;
    sc.scrollTop += r.top - a.y;
    r = el.getBoundingClientRect();
    if (Math.abs(r.top - a.y) > 1) window.scrollBy(0, r.top - a.y);   // árvore ficou baixa: a página acompanha
  }
  function render() {
    if (!current) return;
    raw = new Map(); steps = new Map(); usedHave = new Map();
    foldStats = { toggles: 0, closed: 0 };
    pool = new Map(Object.entries(have).filter(([id, n]) => id !== current && n > 0));
    const qty = Math.max(1, Math.min(999, Number(qtyEl.value) || 1));
    const tree = `<ul class="wb-branch wb-root"><li class="wb-node">${itemNode(current, qty, 0, new Set())}</li></ul>`;
    // "Expandir árvore" quando algum ramo está fechado; "Recolher árvore" quando tudo está aberto
    if (foldAllBtn) {
      foldAllBtn.hidden = foldStats.toggles < 2;
      foldAllBtn.textContent = t(foldStats.closed ? 'wb.expandAll' : 'wb.collapseAll');
      foldAllBtn.dataset.mode = foldStats.closed ? 'open' : 'close';
    }
    titleEl.textContent = `${name(current)} ×${qty}`;
    setHelp(hintEl, t('wb.treeHint'));
    const sc0 = treeArea.querySelector('.wb-tree-scroll');
    const keep = sc0 ? { l: sc0.scrollLeft, t: sc0.scrollTop, y: window.scrollY } : null;
    treeArea.innerHTML = `<div class="wb-tree-scroll"><div class="wb-tree">${tree}</div></div>`;
    const sc = treeArea.querySelector('.wb-tree-scroll');
    applyTreeZoom(sc);
    if (keep) { sc.scrollLeft = keep.l; sc.scrollTop = keep.t; window.scrollTo(window.scrollX, keep.y); } else { sc.scrollLeft = (sc.scrollWidth - sc.clientWidth) / 2; const rt = sc.querySelector('.wb-root'); if (rt) sc.scrollTop += rt.getBoundingClientRect().top - sc.getBoundingClientRect().top - 16;   // começa no topo da árvore, não na margem
    }
    followAnchor(sc);

    // resumo: tempo total e estações usadas
    const secs = [...steps.values()].reduce((s, x) => s + x.secs, 0);
    const stations = new Map();
    steps.forEach((x) => {
      stations.set(x.bench, (stations.get(x.bench) || 0) + x.crafts);
      if (x.tool && benches[`tool:${x.tool}`]) stations.set(`tool:${x.tool}`, (stations.get(`tool:${x.tool}`) || 0) + x.crafts);
    });
    const rawList = [...raw.entries()].map(([id, n]) => ({ id, n, h: Math.max(0, Number(have[id]) || 0) }))
      .sort((a, b) => name(a.id).localeCompare(name(b.id)));
    const missingAny = rawList.some((x) => x.n > x.h);
    const stepList = [...steps.entries()].filter(([id]) => id !== current).sort((a, b) => name(a[0]).localeCompare(name(b[0])));
    // intermediários que a pessoa já tem (e por isso não aparecem como etapa)
    const haveOnly = [...usedHave.entries()].filter(([id, n]) => n > 0 && !steps.has(id) && !raw.has(id));
    out.innerHTML = `
      <section class="wb-sum">
        <h3 class="wb-base-title">${esc(t('wbc.summary'))}</h3>
        ${steps.size ? `<p class="wb-sum-line" title="${esc(t('wbc.timeTip'))}"><strong>${esc(t('wbc.time'))}:</strong> ${esc(fmtTime(secs))}</p>
        <div class="wb-stations">${[...stations.entries()].map(([b, n]) => `<span class="wb-bench wb-station">${benchHtml(b)}<em>${esc(t('wbc.crafts', { n }))}</em></span>`).join('')}</div>`
          : `<p class="wb-sum-line">${esc(t('wbc.nothing'))}</p>`}
      </section>
      <section>
        <div class="wb-sec-head"><h3 class="wb-base-title">${esc(t('wbc.raw'))}${missingAny ? helpTip(t('wbc.rawHint')) : ''}</h3>
          ${Object.keys(have).length ? `<button type="button" class="tier-btn wb-clear" data-clear-have>${esc(t('wbc.clearHave'))}</button>` : ''}</div>
        ${missingAny ? '' : `<p class="wb-side-hint">${esc(t('wbc.allSet'))}</p>`}
        <div class="wb-raw">
          <div class="wb-raw-head"><span></span><span>${esc(t('wbc.need'))}</span><span>${esc(t('wbc.have'))}</span><span>${esc(t('wbc.missing'))}</span></div>
          ${rawList.map((x) => `<div class="wb-raw-row${x.n > x.h ? ' is-missing' : ' is-ok'}">
            <button type="button" class="wb-item" data-item-link="${esc(x.id)}">${iconImg(items.get(x.id), 'wb-icon')}<span class="wb-name">${esc(name(x.id))}</span></button>
            <span class="wb-n">${esc(fmtNum(x.n, 0))}</span>
            ${haveInput(x.id)}
            <span class="wb-miss">${x.n > x.h ? esc(fmtNum(x.n - x.h, 0)) : '✓'}</span>
          </div>`).join('')}
        </div>
      </section>
      ${stepList.length || haveOnly.length ? `<section>
        <div class="wb-sec-head"><h3 class="wb-base-title">${esc(t('wbc.steps'))}${helpTip(t('wbc.stepsHint'))}</h3></div>
        <div class="wb-raw wb-steps">
          ${stepList.map(([id, x]) => `<div class="wb-raw-row wb-step-row">
            <button type="button" class="wb-item" data-item-link="${esc(id)}">${iconImg(items.get(id), 'wb-icon')}<span class="wb-name">${esc(name(id))}<small>${esc(benchName(x.bench))} · ${esc(t('wbc.stepN', { n: x.crafts, t: fmtTime(x.secs) }))}</small></span></button>
            ${haveInput(id)}
          </div>`).join('')}
          ${haveOnly.map(([id, n]) => `<div class="wb-raw-row wb-step-row is-ok">
            <button type="button" class="wb-item" data-item-link="${esc(id)}">${iconImg(items.get(id), 'wb-icon')}<span class="wb-name">${esc(name(id))}<small>${esc(t('wbc.fromHave', { n: fmtNum(n, 0) }))}</small></span></button>
            ${haveInput(id)}
          </div>`).join('')}
        </div>
      </section>` : ''}`;
  }

  function pickItem(id) {
    if (!recipesOf.has(id)) return;
    if (id !== current) { openState.clear(); allOpen = !collapsedPref; }   // item novo: volta ao padrão da caixa
    current = id;
    search.value = name(id);
    suggest.hidden = true;
    history.replaceState(null, '', `#bancada?item=${encodeURIComponent(id)}${Number(qtyEl.value) > 1 ? `&qtd=${Number(qtyEl.value)}` : ''}`);
    try { localStorage.setItem('7dtd-wb-last', id); } catch (e) { /* modo privado */ }   // abre nele na próxima visita
    treeArea.innerHTML = '';
    render();
    fitHeight();
  }

  search.addEventListener('input', () => {
    const q = normalize(search.value.trim());
    if (q.length < 2) { suggest.hidden = true; return; }
    const list = craftable.filter((x) => x.hay.includes(q))
      .sort((a, b) => (a.hay.startsWith(q) ? 0 : 1) - (b.hay.startsWith(q) ? 0 : 1) || pick(a.it, 'name').localeCompare(pick(b.it, 'name')))
      .slice(0, 12);
    suggest.innerHTML = list.length ? list.map(({ it }) => `<li><button type="button" data-pick="${esc(it.id)}">${iconImg(it, 'wb-icon')}<span>${tierBadge(it)}${esc(pick(it, 'name'))}</span></button></li>`).join('')
      : `<li class="wb-suggest-none">${esc(t('wb.noMatch'))}</li>`;
    suggest.hidden = false;
  });
  search.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { const first = suggest.querySelector('[data-pick]'); if (first) pickItem(first.dataset.pick); }
    if (e.key === 'Escape') suggest.hidden = true;
  });
  suggest.addEventListener('click', (e) => { const b = e.target.closest('[data-pick]'); if (b) pickItem(b.dataset.pick); });
  document.addEventListener('click', (e) => { if (root.isConnected && !e.target.closest('.wb-pick')) suggest.hidden = true; });
  qtyEl.addEventListener('input', () => {
    render();
    if (current) history.replaceState(null, '', `#bancada?item=${encodeURIComponent(current)}${Number(qtyEl.value) > 1 ? `&qtd=${Number(qtyEl.value)}` : ''}`);
  });

  // "Tenho": redesenha mantendo o cursor na mesma caixa
  out.addEventListener('input', (e) => {
    const inp = e.target.closest('[data-have]');
    if (!inp) return;
    const id = inp.dataset.have;
    const v = Math.max(0, Math.min(999999, Math.floor(Number(inp.value) || 0)));
    if (v) have[id] = v; else delete have[id];
    saveHave();
    const pos = inp.selectionStart;
    render();
    const again = out.querySelector(`[data-have="${CSS.escape(id)}"]`);
    if (again) { again.focus(); try { again.setSelectionRange(pos, pos); } catch (err) { /* number */ } }
  });
  out.addEventListener('click', (e) => {
    if (e.target.closest('[data-clear-have]')) { have = {}; saveHave(); render(); return; }
    const link = e.target.closest('[data-item-link]');
    if (link && window.openItemModal) { e.preventDefault(); window.openItemModal(link.dataset.itemLink); }
  });
  main.addEventListener('change', (e) => {
    const s = e.target.closest('[data-alt]');
    if (s) { setAnchor(s); choice[s.dataset.alt] = Number(s.value); render(); }
  });

  // arrastar a árvore com o mouse, como num mapa (no celular o dedo já rola a área sozinho)
  let drag = null;
  let justDragged = false;
  treeArea.addEventListener('pointerdown', (e) => {
    const sc = e.target.closest('.wb-tree-scroll');
    if (!sc || e.pointerType !== 'mouse' || e.button !== 0 || e.target.closest('select, input, textarea')) return;
    drag = { sc, id: e.pointerId, x: e.clientX, y: e.clientY, left: sc.scrollLeft, top: sc.scrollTop, moving: false };
  });
  treeArea.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (!drag.moving) {
      if (Math.abs(dx) < 5 && Math.abs(dy) < 5) return;
      drag.moving = true;
      drag.sc.classList.add('is-dragging');
      try { drag.sc.setPointerCapture(e.pointerId); } catch (err) { /* ignora */ }
    }
    e.preventDefault();
    drag.sc.scrollLeft = drag.left - dx;
    drag.sc.scrollTop = drag.top - dy;
  });
  const endDrag = (e) => {
    if (!drag || (e && e.pointerId !== drag.id)) return;
    if (drag.moving) {
      justDragged = true;
      setTimeout(() => { justDragged = false; }, 0);
      drag.sc.classList.remove('is-dragging');
    }
    drag = null;
  };
  treeArea.addEventListener('pointerup', endDrag);
  treeArea.addEventListener('pointercancel', endDrag);
  treeArea.addEventListener('lostpointercapture', endDrag);
  treeArea.addEventListener('click', (e) => {
    if (justDragged) { e.preventDefault(); e.stopPropagation(); justDragged = false; }
  }, true);
  // roda do mouse sobre a árvore = zoom (aproxima/afasta no ponto do cursor), como no mapa
  // (o nível fica guardado no próprio treeArea, para valer também ao trocar de item)
  function applyTreeZoom(sc) {
    const tr = sc && sc.querySelector('.wb-tree');
    if (tr) tr.style.zoom = Number(treeArea.dataset.zoom) || 1;
  }
  treeArea.addEventListener('wheel', (e) => {
    const sc = e.target.closest('.wb-tree-scroll');
    if (!sc || e.ctrlKey) return;
    e.preventDefault();
    const old = Number(treeArea.dataset.zoom) || 1;
    const z = Math.min(1.5, Math.max(0.3, Math.round(old * (e.deltaY < 0 ? 1.1 : 1 / 1.1) * 1000) / 1000));
    if (z === old) return;
    treeArea.dataset.zoom = z;
    const r = sc.getBoundingClientRect();
    const mx = e.clientX - r.left;
    const my = e.clientY - r.top;
    const k = z / old;
    applyTreeZoom(sc);
    sc.scrollLeft = (sc.scrollLeft + mx) * k - mx;
    sc.scrollTop = (sc.scrollTop + my) * k - my;
  }, { passive: false });

  treeArea.addEventListener('dragstart', (e) => { if (e.target.closest('.wb-tree-scroll')) e.preventDefault(); });
  treeArea.addEventListener('click', (e) => {
    const opt = e.target.closest('[data-group]');
    if (opt) { setAnchor(opt); groupPick[opt.dataset.group] = Number(opt.dataset.idx); render(); return; }
    const tog = e.target.closest('[data-toggle]');
    if (tog) { setAnchor(tog); openState.set(tog.dataset.toggle, tog.dataset.open !== '1'); render(); return; }
    const link = e.target.closest('[data-item-link]');
    if (link && window.openItemModal) { e.preventDefault(); window.openItemModal(link.dataset.itemLink); }
  });

  // abrir/fechar tudo de uma vez, ou mudar a caixa: a árvore volta ao topo (centrada no item final)
  const refold = (open) => { openState.clear(); allOpen = open; treeArea.innerHTML = ''; render(); };
  collapseBox?.addEventListener('change', () => {
    collapsedPref = collapseBox.checked;
    try { localStorage.setItem('7dtd-wb-collapsed', collapsedPref ? '1' : '0'); } catch (e) { /* modo privado */ }
    refold(!collapsedPref);
  });
  foldAllBtn?.addEventListener('click', () => refold(foldAllBtn.dataset.mode === 'open'));

  if (params.get('qtd')) qtyEl.value = Math.max(1, Math.min(999, Number(params.get('qtd')) || 1));
  // item da URL > último item visto (salvo no navegador)
  let lastItem = null;
  try { lastItem = localStorage.getItem('7dtd-wb-last'); } catch (e) { /* modo privado */ }
  // item da URL > último item pesquisado (só se tiver receita) > a própria Bancada de trabalho (padrão para quem
  // nunca usou) > qualquer item fabricável: a página nunca abre vazia
  const startItem = [params.get('item'), lastItem, 'workbench', craftable[0]?.it.id].find((x) => x && recipesOf.has(x));
  if (startItem) pickItem(startItem);
}
