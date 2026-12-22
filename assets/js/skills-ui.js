// Tela de habilidades no estilo do jogo (janela "Habilidades" + painel do atributo/perk à direita).
// Usada na página Habilidades (modo consulta) e no Builder Maker (modo build: comprar/vender níveis).
//   mountSkills(el, atts, { mode: 'wiki' | 'build', state, onChange, onSelect, selected })
//   state (modo build): { att: {id: nível}, perk: {id: nível}, available: () => pontos livres }
import { t, pick, addStrings } from './i18n.js';
import { esc, escLines, normalize } from './data.js';

const UI = (n) => `assets/img/ui/${n}.webp`;

// textos do botão "Max" e dos avisos do modo build (ficam aqui para não mexer no i18n.js inteiro)
addStrings({
  pt: {
    'perks.max': 'Max',
    'perks.maxTip': 'Compra todos os níveis que der com os pontos livres',
    'perks.needAtt': 'Falta atributo: o nível {lv} pede {att} {need} (você tem {now}).',
    'perks.needPoints': 'Faltam {n} ponto(s) para o próximo nível.',
    'perks.maxed': 'Nível máximo.'
  },
  en: {
    'perks.max': 'Max',
    'perks.maxTip': 'Buys every level you can with the free points',
    'perks.needAtt': 'Missing attribute: level {lv} needs {att} {need} (you have {now}).',
    'perks.needPoints': 'You need {n} more point(s) for the next level.',
    'perks.maxed': 'Max level.'
  }
});

export function mountSkills(el, atts, opts = {}) {
  const mode = opts.mode || 'wiki';
  const st = opts.state || { att: {}, perk: {} };
  const attById = new Map(atts.map((a) => [a.id, a]));
  const perkInfo = new Map();
  atts.forEach((a) => a.skills.forEach((s) => s.perks.forEach((p) => perkInfo.set(p.id, { p, a, s }))));
  let tab = opts.tab && attById.has(opts.tab) ? opts.tab : atts[0].id;
  let sel = opts.selected || tab;            // id do atributo ou do perk escolhido
  let shownLevel = null;                     // nível clicado na tabela da direita (mostra a descrição dele)
  let query = '';

  const attLv = (id) => (mode === 'build' ? Math.min(10, Math.max(1, st.att[id] || 1)) : 1);
  const rank = (id) => (mode === 'build' ? st.perk[id] || 0 : 0);
  const reqOf = (p, lv) => p.levels.find((l) => l.lv === lv)?.req;
  const reqOk = (p, a, lv) => { const q = reqOf(p, lv); return !q || q.att !== a.id || attLv(a.id) >= q.lv; };
  const free = () => (opts.available ? opts.available() : Infinity);

  const icon = (x, cls = 'sk-ico') => (x?.icon ? `<img class="${cls}" src="${esc(x.icon)}" alt="" />` : `<span class="${cls}"></span>`);
  const attName = (a) => pick(a, 'name');

  // ------------------------------------------------------------------ esquerda: lista
  function leftHtml() {
    const a = attById.get(tab);
    const q = normalize(query);
    const match = (p) => !q || normalize(`${p.name_pt} ${p.name_en} ${p.desc_pt || ''} ${p.desc_en || ''}`).includes(q);
    const lv = attLv(a.id);
    // modo build: o Builder mostra a dica decorada (data-tip) ao passar o mouse
    const tipAttr = (kind, id) => (mode === 'build' ? ` data-tip="${kind}:${esc(id)}"` : '');
    const rows = [`<li class="sk-row sk-att${sel === a.id ? ' is-sel' : ''}" data-sel="${esc(a.id)}"${tipAttr('att', a.id)}>
        <span class="sk-name">${icon(a)}${esc(t('perks.attPrefix'))}: ${esc(attName(a))}</span>
        <span class="sk-lv">${lv}/10</span><span class="sk-cost">${lv < 10 ? `${a.costs[lv]} ${esc(t('perks.pt'))}` : '—'}</span></li>`];
    a.skills.forEach((s) => {
      const perks = s.perks.filter(match);
      if (!perks.length) return;
      rows.push(`<li class="sk-row sk-skill"><span class="sk-name">${icon(s)}${esc(pick(s, 'name'))}</span></li>`);
      perks.forEach((p) => {
        const r = rank(p.id);
        const locked = mode === 'build' && r < p.levels.length && !reqOk(p, a, r + 1) && r === 0;
        rows.push(`<li class="sk-row sk-perk${sel === p.id ? ' is-sel' : ''}${locked ? ' is-locked' : ''}${r ? ' is-owned' : ''}" data-sel="${esc(p.id)}"${tipAttr('perk', p.id)}>
          <span class="sk-name">${icon(p)}${esc(pick(p, 'name'))}</span>
          <span class="sk-lv">${r}/${p.levels.length}</span><span class="sk-cost">1 ${esc(t('perks.pt'))}</span></li>`);
      });
    });
    return `<div class="sk-win sk-left">
      <header class="sk-bar"><span class="sk-title"><img class="sk-hat" src="${UI('skills')}" alt="" />${esc(t('perks.window'))}</span>
        <span class="sk-points">${mode === 'build' ? esc(t('perks.freePoints', { n: Math.max(0, free()) })) : ''}</span></header>
      <div class="sk-tabs" role="tablist">
        ${atts.map((x) => `<button type="button" class="sk-tab${x.id === tab ? ' is-on' : ''}" data-tab="${esc(x.id)}" title="${esc(attName(x))}" role="tab" aria-selected="${x.id === tab}">${icon(x, 'sk-tab-ico')}</button>`).join('')}
        <label class="sk-search"><img src="${UI('search')}" alt="" /><input type="search" value="${esc(query)}" aria-label="${esc(t('perks.search'))}" placeholder="${esc(t('perks.search'))}" /></label>
      </div>
      <div class="sk-head"><span>${esc(t('perks.colName'))}</span><span>${esc(t('perks.colLevel'))}</span><span>${esc(t('perks.colCost'))}</span></div>
      <ul class="sk-list">${rows.join('')}</ul>
    </div>`;
  }

  // ------------------------------------------------------------------ direita: detalhe
  function statusCell(kind, lv) {
    if (mode !== 'build') return '';
    if (kind === 'owned') return `<button type="button" class="sk-buy is-owned" data-sell="${lv}" title="${esc(t('perks.sell'))}"><img src="${UI('check')}" alt="" /></button>`;
    if (kind === 'buy') return `<button type="button" class="sk-buy is-buy" data-buy="${lv}" title="${esc(t('perks.buy'))}"><img src="${UI('shopping_cart')}" alt="" /></button>`;
    return `<span class="sk-buy is-lock"><img src="${UI('lock')}" alt="" /></span>`;
  }

  // modo build: o que impede comprar o próximo nível (atributo baixo ou pontos), ou '' se dá para comprar
  function blocker(isAtt, a, item, cur, max) {
    if (cur >= max) return t('perks.maxed');
    const lv = cur + 1;
    if (!isAtt) {
      const q = reqOf(item, lv);
      if (q && q.att === a.id && attLv(a.id) < q.lv) {
        return t('perks.needAtt', { lv, att: attName(a), need: q.lv, now: attLv(a.id) });
      }
    }
    const cost = isAtt ? a.costs[lv - 1] : 1;
    return free() < cost ? t('perks.needPoints', { n: cost - Math.max(0, free()) }) : '';
  }
  // botão "Max" + aviso, logo abaixo da descrição
  function buildActions(isAtt, a, item, cur, max) {
    if (mode !== 'build') return '';
    const why = blocker(isAtt, a, item, cur, max);
    return `<div class="sk-actions">
        <button type="button" class="map-btn map-btn-sm sk-max" data-max ${why ? 'disabled' : ''} title="${esc(t('perks.maxTip'))}">${esc(t('perks.max'))}</button>
        ${why ? `<span class="sk-warn${cur >= max ? ' is-done' : ''}" role="status">${esc(why)}</span>` : ''}
      </div>`;
  }
  // compra nível por nível até travar (pontos, requisito ou máximo); cada compra entra na ordem do Builder
  function maxOut() {
    const isAtt = attById.has(sel);
    const a = isAtt ? attById.get(sel) : perkInfo.get(sel).a;
    const item = isAtt ? a : perkInfo.get(sel).p;
    const max = isAtt ? 10 : item.levels.length;
    for (let guard = 0; guard < 12; guard++) {
      const cur = isAtt ? attLv(a.id) : rank(item.id);
      if (blocker(isAtt, a, item, cur, max)) break;
      if (isAtt) st.att[a.id] = cur + 1; else st.perk[item.id] = cur + 1;
      opts.onChange?.({ action: 'buy', kind: isAtt ? 'att' : 'perk', id: sel, lv: cur + 1 });
    }
    render();
  }

  function rightHtml() {
    const isAtt = attById.has(sel);
    const info = isAtt ? null : perkInfo.get(sel);
    const a = isAtt ? attById.get(sel) : info.a;
    const item = isAtt ? a : info.p;
    const levels = isAtt ? a.levels : info.p.levels;
    const cur = isAtt ? attLv(a.id) : rank(item.id);
    const max = isAtt ? 10 : levels.length;
    const title = isAtt ? `${t('perks.attPrefix')}: ${attName(a)}` : pick(item, 'name');
    const shown = shownLevel && levels.find((l) => l.lv === shownLevel);
    const desc = shown ? `<b>${esc(pick(shown, 'name'))}</b><br>${escLines(pick(shown, 'desc') || '')}` : escLines(pick(item, 'desc'));
    const rows = levels.map((l) => {
      let kind = 'lock';
      if (l.lv <= cur) kind = 'owned';
      else if (l.lv === cur + 1) {
        const cost = isAtt ? a.costs[l.lv - 1] : 1;
        const ok = isAtt || reqOk(item, a, l.lv);
        kind = ok && free() >= cost ? 'buy' : 'lock';
      }
      const req = !isAtt && l.req?.att ? `${pick(attById.get(l.req.att), 'name') || l.req.att} ${l.req.lv}` : '';
      const dim = mode === 'build' ? l.lv > cur + 1 || kind === 'lock' : false;
      return `<li class="sk-lrow${l.lv <= cur && mode === 'build' ? ' is-owned' : ''}${dim ? ' is-dim' : ''}${shownLevel === l.lv ? ' is-sel' : ''}" data-level="${l.lv}">
        <span class="sk-lnum">${l.lv}</span>
        <span class="sk-lname">${esc(pick(l, 'name'))}${req ? `<small>${esc(t('perks.reqShort', { req }))}</small>` : ''}</span>
        <span class="sk-lbuy">${statusCell(kind, l.lv)}</span></li>`;
    }).join('');
    return `<div class="sk-win sk-right">
      <header class="sk-bar"><span class="sk-title"><img class="sk-hat" src="${UI('skills')}" alt="" />${esc(title)}</span>
        <span class="sk-points">${esc(t('perks.levelOf', { a: mode === 'build' ? cur : (isAtt ? 1 : 0), b: max }))}</span></header>
      <div class="sk-desc">${icon(item, 'sk-big')}<p>${desc}</p></div>
      ${buildActions(isAtt, a, item, cur, max)}
      <div class="sk-head sk-head-r"><span>${esc(t('perks.colLevel'))}</span><span>${esc(t('perks.colUnlocks'))}</span><span>${mode === 'build' ? esc(t('perks.colBuy')) : ''}</span></div>
      <ul class="sk-levels">${rows}</ul>
    </div>`;
  }

  function render() {
    const scroll = el.querySelector('.sk-list')?.scrollTop || 0;
    el.innerHTML = `<div class="sk-wrap">${leftHtml()}${rightHtml()}</div>`;
    const list = el.querySelector('.sk-list');
    if (list) list.scrollTop = scroll;
  }

  // ------------------------------------------------------------------ eventos
  el.addEventListener('click', (e) => {
    const tb = e.target.closest('[data-tab]');
    if (tb) { tab = tb.dataset.tab; sel = tab; shownLevel = null; render(); opts.onSelect?.(sel); return; }
    if (mode === 'build' && e.target.closest('[data-max]')) { maxOut(); return; }
    const buy = e.target.closest('[data-buy]');
    const sell = e.target.closest('[data-sell]');
    if (mode === 'build' && (buy || sell)) {
      const lv = Number((buy || sell).dataset.buy || (buy || sell).dataset.sell);
      if (attById.has(sel)) {
        const a = attById.get(sel);
        st.att[a.id] = buy ? lv : Math.max(1, lv - 1);
        if (st.att[a.id] <= 1) delete st.att[a.id];
        // perks que ficaram sem o nível de atributo exigido baixam juntos
        a.skills.forEach((s) => s.perks.forEach((p) => {
          while ((st.perk[p.id] || 0) > 0 && !reqOk(p, a, st.perk[p.id])) st.perk[p.id] -= 1;
          if (!st.perk[p.id]) delete st.perk[p.id];
        }));
      } else {
        const id = sel;
        st.perk[id] = buy ? lv : lv - 1;
        if (!st.perk[id]) delete st.perk[id];
      }
      render();
      // o Builder guarda a ordem em que os pontos foram colocados
      opts.onChange?.({ action: buy ? 'buy' : 'sell', kind: attById.has(sel) ? 'att' : 'perk', id: sel, lv });
      return;
    }
    const lr = e.target.closest('[data-level]');
    if (lr) { shownLevel = shownLevel === Number(lr.dataset.level) ? null : Number(lr.dataset.level); render(); return; }
    const row = e.target.closest('[data-sel]');
    if (row) { sel = row.dataset.sel; shownLevel = null; render(); opts.onSelect?.(sel); }
  });
  el.addEventListener('input', (e) => {
    if (!e.target.closest('.sk-search')) return;
    query = e.target.value;
    const pos = e.target.selectionStart;
    render();
    const inp = el.querySelector('.sk-search input');
    inp.focus();
    inp.setSelectionRange(pos, pos);
  });

  render();
  return {
    render,
    setState(next) { st.att = next.att; st.perk = next.perk; render(); },
    select(id) {
      const info = perkInfo.get(id);
      if (info) { tab = info.a.id; sel = id; } else if (attById.has(id)) { tab = id; sel = id; }
      shownLevel = null;
      render();
    },
    find(text) {
      const q = normalize(text);
      for (const [id, { p }] of perkInfo) if (normalize(`${p.name_pt} ${p.name_en}`).includes(q)) return id;
      for (const a of atts) if (normalize(`${a.name_pt} ${a.name_en}`).includes(q)) return a.id;
      return null;
    }
  };
}
