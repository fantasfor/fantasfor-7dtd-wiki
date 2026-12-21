// Bancada de armas: monte uma arma com mods, seguindo as regras do jogo (item_modifiers.xml):
// - o mod precisa de uma das "installable_tags" da arma;
// - não entra se a arma (ou um mod já instalado) tiver uma das "blocked_tags" dele;
// - dois mods com o mesmo tipo ("modifier_tags": cano, ponta do cano, mira, pente...) não ficam juntos;
// - o número de espaços depende da qualidade da arma (ModSlots).
// Atributo final = (base da arma/munição + somas dos mods) × (1 + % da arma + % dos mods).
import { t, pick } from '../i18n.js';
import { loadData, loadIndex, esc, normalize, iconImg, fmtNum, L, tierBadge, openItemModal } from '../data.js';

// atributos mostrados na tabela; "low" = quanto menor, melhor
const STATS = [
  ['EntityDamage'], ['BlockDamage'], ['RoundsPerMinute'], ['AttacksPerMinute'], ['MagazineSize', 'int'],
  ['ReloadSpeedMultiplier', 'x'], ['MaxRange'], ['DamageFalloffRange'], ['WeaponHandling', 'x'],
  ['SpreadDegreesHorizontal', 'low'], ['KickDegreesVerticalMax', 'low'], ['StaminaLoss', 'low'],
  ['DegradationMax', 'int'], ['DegradationPerUse', 'low'], ['BurstRoundCount', 'int']
];
const SHOWN = new Set(STATS.map(([s]) => s));
const LAST_KEY = '7dtd-gs-last';              // última arma escolhida aqui
const DEFAULT_WEAPON = 'gunHandgunT1Pistol';  // arma que abre para quem nunca usou

export async function initGunsmithPage(root, params) {
  const search = root.querySelector('#gs-search');
  const suggest = root.querySelector('#gs-suggest');
  const weaponEl = root.querySelector('#gs-weapon');
  const qEl = root.querySelector('#gs-q');
  const mqEl = root.querySelector('#gs-mq');
  const ammoBox = root.querySelector('#gs-ammo-box');
  const ammoSel = root.querySelector('#gs-ammo');
  const slotsEl = root.querySelector('#gs-slots');
  const slotsTitle = root.querySelector('#gs-slots-title');
  const modsEl = root.querySelector('#gs-mods');
  const statsEl = root.querySelector('#gs-stats');
  const otherEl = root.querySelector('#gs-other');
  const msgEl = root.querySelector('#gs-msg');

  let weapons; let mods; let items; let meta;
  try {
    [weapons, mods, items, meta] = await Promise.all([loadData('weapons'), loadData('mods'), loadIndex('items'), loadData('meta')]);
  } catch (e) {
    weaponEl.innerHTML = `<div class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</div>`;
    return;
  }
  const modById = new Map(mods.filter((m) => !m.cosmetic).map((m) => [m.id, m]));
  const ITEM_TAGS = new Set([...weapons.flatMap((w) => w.tags || []), ...[...items.values()].flatMap((it) => it.tags || [])]);
  const wById = new Map(weapons.map((w) => [w.id, w]));
  const name = (id) => pick(items.get(id), 'name') || id;
  const state = { w: null, q: 6, mq: 6, ammo: 0, mods: [] };

  // ------------------------------------------------------------ regras
  const wTags = () => new Set([...(state.w?.tags || []), state.w?.id]);
  function check(mod, installed = state.mods) {
    if (installed.includes(mod.id)) return { ok: false, why: t('gs.whyInstalled') };
    const tags = wTags();
    if (!mod.installs.some((x) => tags.has(x))) return { ok: false, why: t('gs.whyWeapon') };
    const blockW = mod.blocked.find((b) => tags.has(b));
    if (blockW) return { ok: false, why: t('gs.whyBlocked') };
    for (const id of installed) {
      const o = modById.get(id);
      if (!o) continue;
      const same = mod.mtags.find((x) => x && o.mtags.includes(x));
      if (same) return { ok: false, why: t('gs.whySame', { mod: name(o.id) }), with: o.id };
      if (mod.blocked.some((b) => o.mtags.includes(b)) || o.blocked.some((b) => mod.mtags.includes(b))) {
        return { ok: false, why: t('gs.whyConflict', { mod: name(o.id) }), with: o.id };
      }
    }
    return { ok: true };
  }
  const slots = () => Math.max(0, Math.round(state.w?.parts?.ModSlots?.[0]?.[state.q - 1] ?? state.w?.stats?.ModSlots?.[state.q - 1] ?? 0));

  // ------------------------------------------------------------ atributos
  function effApplies(e) {
    const tags = wTags();
    if (e.need && !e.need.some((x) => tags.has(x))) return false;
    if ((e.not || []).some((x) => tags.has(x))) return false;          // "exceto" (ex.: não vale em arcos)
    const itemTags = (e.tags || []).filter((x) => ITEM_TAGS.has(x));    // primary/secondary não são tags de arma
    if (itemTags.length && !itemTags.some((x) => tags.has(x))) return false;
    return true;
  }
  function calc(stat, withMods) {
    const w = state.w;
    const qi = state.q - 1;
    const part = w.parts?.[stat];
    const ammo = w.ammo?.[state.ammo];
    let base = part ? part[0][qi] : null;
    let perc = part ? part[1][qi] : 0;
    if (stat === 'EntityDamage' && ammo) base = (base || 0) + ammo.base;
    if (stat === 'BlockDamage' && ammo) base = (base || 0) + ammo.bbase;
    let touched = base != null;
    if (withMods) {
      state.mods.forEach((id) => {
        const m = modById.get(id);
        const mi = m.quality ? state.mq - 1 : 0;
        m.eff.filter((e) => e.s === stat && effApplies(e)).forEach((e) => {
          touched = true;
          if (e.op === 'set') base = e.v[mi];
          else if (e.op === 'add') base = (base || 0) + e.v[mi];
          else perc += e.v[mi];
        });
      });
    }
    if (!touched || base == null) return null;
    return base * (1 + perc);
  }
  const fmt = (v, kind) => (v == null ? '—' : kind === 'int' ? fmtNum(Math.round(v), 0) : kind === 'x' ? `×${fmtNum(v, 2)}` : fmtNum(v, 1));

  function statsHtml() {
    const rows = STATS.map(([s, kind]) => {
      const a = calc(s, false);
      const b = calc(s, true);
      if (a == null && b == null) return '';
      if (!a && !b) return '';
      const diff = (b ?? 0) - (a ?? 0);
      const better = kind === 'low' ? diff < -1e-6 : diff > 1e-6;
      const worse = kind === 'low' ? diff > 1e-6 : diff < -1e-6;
      const pct = a ? ` (${diff > 0 ? '+' : ''}${fmtNum((diff / a) * 100, 0)}%)` : '';
      return `<tr><th scope="row">${esc(t(`stat.${s}`))}</th><td>${esc(fmt(a, kind))}</td>
        <td class="${better ? 'gs-up' : worse ? 'gs-down' : ''}">${esc(fmt(b, kind))}${Math.abs(diff) > 1e-6 ? `<small>${esc(pct)}</small>` : ''}</td></tr>`;
    }).join('');
    return `<thead><tr><th></th><th>${esc(t('gs.base'))}</th><th>${esc(t('gs.withMods'))}</th></tr></thead><tbody>${rows}</tbody>`;
  }
  // efeitos dos mods que não estão na tabela (ex.: chance de sangramento, ruído, alcance de mira)
  function otherHtml() {
    const lines = [];
    state.mods.forEach((id) => {
      const m = modById.get(id);
      const mi = m.quality ? state.mq - 1 : 0;
      m.eff.filter((e) => !SHOWN.has(e.s) && effApplies(e)).forEach((e) => {
        const v = e.v[mi];
        const val = e.op === 'perc' ? `${v > 0 ? '+' : ''}${fmtNum(v * 100, 0)}%` : `${e.op === 'set' ? '= ' : v > 0 ? '+' : ''}${fmtNum(v, 2)}`;
        lines.push(`<li><span>${esc(statLabel(e.s))}</span><b>${esc(val)}</b><small>${esc(name(id))}</small></li>`);
      });
    });
    // chances de causar efeito no alvo (atordoar, sangrar...), pela qualidade do mod
    state.mods.forEach((id) => {
      const m = modById.get(id);
      (m?.procs || []).forEach((pr) => {
        const c = pr.chance[m.quality ? state.mq - 1 : 0];
        const label = t('bm.procChance', { name: pick(pr, 'name') }) + (pr.atk === 2 ? ` (${t('bm.powerAttack')})` : '');
        if (c) lines.push(`<li><span>${esc(label)}</span><b>${esc(fmtNum(c, 0))}%</b><small>${esc(name(id))}</small></li>`);
      });
      // efeito sem número no status (ex.: pontas de metal reduzem a armadura do alvo)
      if (m && pick(m, 'note')) {
        const v = m.note_v ? `${fmtNum(m.note_v[m.quality ? state.mq - 1 : 0], 0)}%` : '';
        lines.push(`<li><span>${esc(pick(m, 'note'))}</span><b>${esc(v)}</b><small>${esc(name(id))}</small></li>`);
      }
    });
    return lines.length ? `<h3 class="gs-other-title">${esc(t('gs.other'))}</h3><ul class="gs-other">${lines.join('')}</ul>` : '';
  }
  function statLabel(s) {
    const k = `stat.${s}`;
    const v = t(k);
    return v !== k ? v : s.replace(/([a-z])([A-Z])/g, '$1 $2');
  }

  // ------------------------------------------------------------ desenho
  function render() {
    if (!state.w) {
      weaponEl.innerHTML = `<p class="map-hint">${esc(t('gs.pickFirst'))}</p>`;
      [slotsEl, modsEl, statsEl, otherEl].forEach((el) => { el.innerHTML = ''; });
      return;
    }
    const w = state.w;
    const it = items.get(w.id);
    weaponEl.innerHTML = `<button type="button" class="gs-weapon-card" data-item-id="${esc(w.id)}">${iconImg(it, 'item-card-icon')}
      <span><strong>${tierBadge(it)}${esc(name(w.id))}</strong><small>${esc(L(meta.weaponTypes?.[w.type]))}</small></span></button>`;
    qEl.innerHTML = [1, 2, 3, 4, 5, 6].map((q) => `<button type="button" class="gs-qbtn q${q}" data-q="${q}" aria-pressed="${q === state.q}">${q}</button>`).join('');
    mqEl.innerHTML = [1, 2, 3, 4, 5, 6].map((q) => `<button type="button" class="gs-qbtn q${q}" data-mq="${q}" aria-pressed="${q === state.mq}">${q}</button>`).join('');
    ammoBox.hidden = !w.ammo?.length;
    if (w.ammo?.length) {
      ammoSel.innerHTML = w.ammo.map((a, i) => `<option value="${i}" ${i === state.ammo ? 'selected' : ''}>${esc(name(a.id))}</option>`).join('');
    }
    // se a qualidade caiu e sobrou mod a mais, os últimos saem
    const n = slots();
    if (state.mods.length > n) state.mods = state.mods.slice(0, n);
    slotsTitle.textContent = t('gs.slotsN', { a: state.mods.length, b: n });
    slotsEl.innerHTML = Array.from({ length: n }, (_, i) => {
      const id = state.mods[i];
      return id ? `<div class="gs-slot is-full"><button type="button" class="gs-slot-mod" data-item-id="${esc(id)}" title="${esc(name(id))}">${iconImg(items.get(id), 'gs-slot-icon')}<span>${esc(name(id))}</span></button>
          <button type="button" class="gs-slot-del" data-remove="${esc(id)}" aria-label="${esc(t('gs.remove'))}" title="${esc(t('gs.remove'))}">&times;</button></div>`
        : `<div class="gs-slot"><span>${esc(t('gs.empty'))}</span></div>`;
    }).join('') || `<p class="map-hint">${esc(t('gs.noSlots'))}</p>`;
    const full = state.mods.length >= n;
    const list = mods.filter((m) => !m.cosmetic && m.weapons.includes(w.id))
      .map((m) => ({ m, c: check(m) }))
      .sort((a, b) => (b.c.ok - a.c.ok) || name(a.m.id).localeCompare(name(b.m.id)));
    modsEl.innerHTML = list.length ? list.map(({ m, c }) => {
      const on = state.mods.includes(m.id);
      const can = c.ok && !full;
      return `<div class="gs-mod${on ? ' is-on' : ''}${!c.ok && !on ? ' is-off' : ''}">
        <button type="button" class="gs-mod-info" data-item-id="${esc(m.id)}" title="${esc(name(m.id))}">${iconImg(items.get(m.id), 'ing-icon')}</button>
        <div class="gs-mod-text"><strong>${esc(name(m.id))}</strong>
          <small>${on ? esc(t('gs.installed')) : !c.ok ? esc(c.why) : full ? esc(t('gs.whyFull')) : esc(m.mtags.filter(Boolean).join(', '))}</small></div>
        ${on ? `<button type="button" class="map-btn map-btn-sm" data-remove="${esc(m.id)}">${esc(t('gs.remove'))}</button>`
          : `<button type="button" class="map-btn map-btn-sm primary" data-add="${esc(m.id)}" ${can ? '' : 'disabled'}>${esc(t('gs.install'))}</button>`}
      </div>`;
    }).join('') : `<p class="map-hint">${esc(t('gs.noMods'))}</p>`;
    statsEl.innerHTML = statsHtml();
    otherEl.innerHTML = otherHtml();
    history.replaceState(null, '', `#bancada-armas?${shareParams()}`);
  }
  const shareParams = () => new URLSearchParams({
    w: state.w.id, q: state.q, mq: state.mq, ...(state.w.ammo?.length ? { a: state.ammo } : {}), ...(state.mods.length ? { m: state.mods.join(',') } : {})
  }).toString();

  function setWeapon(id, keepMods = false) {
    const w = wById.get(id);
    if (!w) return;
    state.w = w;
    state.ammo = 0;
    if (!keepMods) state.mods = [];
    search.value = name(id);
    suggest.hidden = true;
    msgEl.textContent = '';
    try { localStorage.setItem(LAST_KEY, id); } catch (e) { /* modo privado */ }   // abre nela na próxima visita
    render();
  }
  function addMod(id) {
    const m = modById.get(id);
    if (!m) return false;
    const c = check(m);
    if (!c.ok) { msgEl.textContent = c.why; return false; }
    if (state.mods.length >= slots()) { msgEl.textContent = t('gs.whyFull'); return false; }
    state.mods.push(id);
    msgEl.textContent = '';
    return true;
  }

  // ------------------------------------------------------------ eventos
  const pool = weapons.map((w) => ({ w, it: items.get(w.id), hay: normalize(`${items.get(w.id)?.name_pt} ${items.get(w.id)?.name_en}`) })).filter((x) => x.it);
  search.addEventListener('input', () => {
    const q = normalize(search.value.trim());
    const list = (q ? pool.filter((x) => x.hay.includes(q)) : pool).slice(0, 40);
    suggest.innerHTML = list.map(({ w, it }) => `<li><button type="button" data-pick="${esc(w.id)}">${iconImg(it, 'wb-icon')}<span>${tierBadge(it)}${esc(pick(it, 'name'))}</span></button></li>`).join('')
      || `<li class="wb-suggest-none">${esc(t('site.noResults'))}</li>`;
    suggest.hidden = false;
  });
  search.addEventListener('focus', () => search.dispatchEvent(new Event('input')));
  search.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { const f = suggest.querySelector('[data-pick]'); if (f) setWeapon(f.dataset.pick); }
    if (e.key === 'Escape') suggest.hidden = true;
  });
  suggest.addEventListener('click', (e) => { const b = e.target.closest('[data-pick]'); if (b) setWeapon(b.dataset.pick); });
  document.addEventListener('click', (e) => { if (root.isConnected && !e.target.closest('.gs-pick')) suggest.hidden = true; });
  qEl.addEventListener('click', (e) => { const b = e.target.closest('[data-q]'); if (b) { state.q = Number(b.dataset.q); render(); } });
  mqEl.addEventListener('click', (e) => { const b = e.target.closest('[data-mq]'); if (b) { state.mq = Number(b.dataset.mq); render(); } });
  ammoSel.addEventListener('change', () => { state.ammo = Number(ammoSel.value); render(); });
  root.querySelector('#gs-clear').addEventListener('click', () => { state.mods = []; msgEl.textContent = ''; if (state.w) render(); });
  root.querySelector('#gs-share').addEventListener('click', async () => {
    if (!state.w) return;
    const url = `${location.origin}${location.pathname}#bancada-armas?${shareParams()}`;
    try { await navigator.clipboard.writeText(url); msgEl.textContent = t('gs.copied'); } catch (e) { msgEl.textContent = url; }
  });
  root.addEventListener('click', (e) => {
    const add = e.target.closest('[data-add]');
    if (add) { addMod(add.dataset.add); render(); return; }
    const rem = e.target.closest('[data-remove]');
    if (rem) { state.mods = state.mods.filter((x) => x !== rem.dataset.remove); msgEl.textContent = ''; render(); return; }
    const info = e.target.closest('[data-item-id]');
    if (info) openItemModal(info.dataset.itemId);
  });

  // ------------------------------------------------------------ link: #bancada-armas?w=...&q=6&mq=6&a=0&m=mod1,mod2
  if (params.get('w') && wById.has(params.get('w'))) {
    state.q = Math.min(6, Math.max(1, Number(params.get('q')) || 6));
    state.mq = Math.min(6, Math.max(1, Number(params.get('mq')) || 6));
    setWeapon(params.get('w'));
    state.ammo = Math.min(Number(params.get('a')) || 0, (state.w.ammo?.length || 1) - 1);
    (params.get('m') || '').split(',').filter(Boolean).forEach(addMod);
    render();
    return;
  }
  // sem link: nunca abre vazia. Última arma vista aqui > último item da Bancada de trabalho, se for uma arma
  // desta bancada > Pistola (padrão para quem nunca usou)
  const last = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const start = [last(LAST_KEY), last('7dtd-wb-last'), DEFAULT_WEAPON, weapons[0]?.id].find((x) => x && wById.has(x));
  if (start) setWeapon(start); else render();
}
