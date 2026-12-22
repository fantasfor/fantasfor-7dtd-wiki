// Horda / Lua de Sangue: quando acontece, opções do jogo, calculadora de gamestage, o tamanho e os zumbis da horda
// em cada estágio, os zumbis especiais e dicas de base. Dados: assets/data/horde.json (tools/build_horde.py).
import { t, pick, getLang } from '../i18n.js';
import { loadData, esc, escLines, fmtNum, moreBlock } from '../data.js';
import { bindInfoTip } from '../info-tip.js';

const VARIANT_ORDER = ['normal', 'feral', 'radiated', 'charged', 'infernal'];

export async function initHordePage(root, params) {
  const el = (id) => root.querySelector(id);
  let data;
  try {
    data = await loadData('horde');
  } catch (e) {
    el('#hd-when').innerHTML = `<div class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</div>`;
    return;
  }
  const { defaults, time, config, loc, stages, groups, entities } = data;
  const L = (k) => (loc[k] ? loc[k][getLang()] || loc[k].pt : '');
  const ent = (i) => entities[Array.isArray(i) ? i[0] : i];
  const hh = (h) => `${String(h).padStart(2, '0')}:00`;
  const zLink = (e) => `#${e.kind === 'animal' ? 'animais' : 'zumbis'}?q=${encodeURIComponent(pick(e, 'name'))}`;
  const vLabel = (v) => t(`hd.v.${v}`);

  // ---------------------------------------------------------------- quando acontece
  el('#hd-when').innerHTML = `
    <div class="hd-facts">
      <div class="hd-fact"><strong>${esc(t('hd.everyN', { n: defaults.BloodMoonFrequency }))}</strong><span>${esc(t('hd.everyNote'))}</span></div>
      <div class="hd-fact"><strong>${esc(hh(time.dusk))} → ${esc(hh(time.dawn))}</strong><span>${esc(t('hd.timeNote', { d: time.daylight }))}</span></div>
      <div class="hd-fact"><strong>${esc(t('hd.aliveN', { n: defaults.BloodMoonEnemyCount }))}</strong><span>${esc(t('hd.aliveNote'))}</span></div>
      <div class="hd-fact"><strong>${esc(L(defaults.BloodMoonWarning))}</strong><span>${esc(t('hd.warnNote'))}</span></div>
    </div>`;

  // opções do jogo (textos oficiais do Localization.csv), padrão vindo da DLL
  const OPTS = [
    ['goBloodMoonFrequency', t('hd.daysN', { n: defaults.BloodMoonFrequency })],
    ['goBloodMoonRange', t('hd.daysN', { n: defaults.BloodMoonRange })],
    ['goBloodMoonWarning', L(defaults.BloodMoonWarning)],
    ['goBloodMoonEnemyCount', String(defaults.BloodMoonEnemyCount)],
    ['goZombieBMMove', ''],
    ['goBlockDamageAIBM', ''],
    ['goGlobalGSModifier', ''],
    ['goBiomeGSModifier', '']
  ].filter(([k]) => loc[k]);
  el('#hd-options').innerHTML = moreBlock(`<ul class="hd-opts">${OPTS.map(([k, def]) => `<li>
      <strong>${esc(L(k))}</strong>${def ? `<span class="hd-def">${esc(t('hd.default'))}: ${esc(def)}</span>` : ''}
      <p>${escLines(L(`${k}Desc`))}</p></li>`).join('')}</ul>`);

  // ---------------------------------------------------------------- calculadora de gamestage
  const lvl = el('#hd-level'); const days = el('#hd-days'); const deaths = el('#hd-deaths'); const others = el('#hd-others'); const gsIn = el('#hd-gs');
  el('#hd-formula').textContent = data.gsFormula;

  function playerGs() {
    const level = Math.max(1, Number(lvl.value) || 1);
    const alive = Math.min(level, Math.max(0, (Number(days.value) || 0) - (Number(deaths.value) || 0) * config.daysAliveChangeWhenKilled));
    return { level, alive, gs: Math.floor((level + alive) * config.difficultyBonus) };
  }
  function partyGs(mine) {
    const list = [mine, ...String(others.value).split(/[;,\s]+/).map(Number).filter((n) => n > 0)].sort((a, b) => b - a);
    let w = config.startingWeight;
    let sum = 0;
    list.forEach((g) => { sum += g * w; w *= config.diminishingReturns; });
    return { n: list.length, gs: Math.floor(sum) };
  }

  function stageFor(gs) {
    let s = stages[0];
    stages.forEach((x) => { if (x.gs <= gs) s = x; });
    return s;
  }

  // zumbis esperados no estágio: cada onda sorteia do seu grupo pelo peso
  function composition(st) {
    const m = new Map();
    st.waves.forEach(([g, n]) => {
      if (n >= 999) return;
      const list = groups[g] || [];
      const tot = list.reduce((a, x) => a + (Array.isArray(x) ? x[1] : 1), 0) || 1;
      list.forEach((x) => {
        const e = ent(x);
        const p = Array.isArray(x) ? x[1] : 1;
        m.set(e, (m.get(e) || 0) + (n * p) / tot);
      });
    });
    const total = [...m.values()].reduce((a, b) => a + b, 0) || 1;
    return [...m.entries()].map(([e, n]) => ({ e, n, pct: (n / total) * 100 })).sort((a, b) => b.n - a.n);
  }

  function zChip(e, extra = '') {
    return `<a class="ing-chip hd-z hd-v-${esc(e.variant)}" href="${esc(zLink(e))}" data-tip="z:${entities.indexOf(e)}">
      ${e.icon ? `<img class="ing-icon" src="${esc(e.icon)}" alt="" loading="lazy" />` : ''}<span class="ing-name">${esc(pick(e, 'name'))}</span>${extra}</a>`;
  }

  function renderStage() {
    const me = playerGs();
    const party = partyGs(me.gs);
    const typed = Number(gsIn.value);
    const gs = typed > 0 ? typed : party.gs;
    const st = stageFor(gs);
    el('#hd-gs-out').innerHTML = `
      <div class="hd-facts">
        <div class="hd-fact"><strong>${esc(fmtNum(me.gs, 0))}</strong><span>${esc(t('hd.yourGs', { l: me.level, d: me.alive }))}</span></div>
        ${party.n > 1 ? `<div class="hd-fact"><strong>${esc(fmtNum(party.gs, 0))}</strong><span>${esc(t('hd.partyGs', { n: party.n }))}</span></div>` : ''}
        <div class="hd-fact is-key"><strong>${esc(t('hd.stageN', { n: st.gs }))}</strong><span>${esc(t('hd.stageUsed', { gs }))}</span></div>
      </div>
      <a class="map-btn map-btn-sm hd-plan-link" href="#construcao?tab=horda&gs=${encodeURIComponent(gs)}">${esc(getLang() === 'en' ? 'Plan a base for this gamestage' : 'Planejar a base para este gamestage')}</a>`;
    const comp = composition(st);
    const top = comp.slice(0, 12);
    const rest = comp.slice(12);
    const row = (c) => zChip(c.e, `<span class="ing-n">${esc(fmtNum(c.pct, c.pct < 10 ? 1 : 0))}%</span>`);
    el('#hd-stage').innerHTML = `
      <div class="hd-facts">
        <div class="hd-fact"><strong>${esc(fmtNum(st.total, 0))}</strong><span>${esc(t('hd.total'))}</span></div>
        <div class="hd-fact"><strong>${esc(fmtNum(st.maxAlive, 0))}</strong><span>${esc(t('hd.maxAliveXml', { n: defaults.BloodMoonEnemyCount }))}</span></div>
        <div class="hd-fact"><strong>${esc(t(st.endless ? 'hd.yes' : 'hd.no'))}</strong><span>${esc(t('hd.endless'))}</span></div>
      </div>
      <h3 class="hd-h3">${esc(t('hd.who'))}</h3>
      <div class="used-in hd-comp">${top.map(row).join('')}</div>
      ${rest.length ? moreBlock(`<div class="used-in hd-comp">${rest.map(row).join('')}</div>`) : ''}
      <p class="q-note">${esc(t('hd.whoNote'))}</p>
      ${moreBlock(`<h3 class="hd-h3">${esc(t('hd.waves'))}</h3><div class="guide-table-wrap"><table class="guide-table hd-table">
        <thead><tr><th>#</th><th>${esc(t('hd.wGroup'))}</th><th>${esc(t('hd.wNum'))}</th><th>${esc(t('hd.wAlive'))}</th></tr></thead>
        <tbody>${st.waves.map((w, i) => `<tr><td>${i + 1}</td><td><code>${esc(w[0])}</code></td><td>${w[1] >= 999 ? esc(t('hd.untilDawn')) : esc(w[1])}</td><td>${esc(w[2])}</td></tr>`).join('')}</tbody>
      </table></div>`)}`;
  }
  [lvl, days, deaths, others, gsIn].forEach((x) => x.addEventListener('input', renderStage));

  // tabela de todos os estágios (Mostrar mais)
  el('#hd-all').innerHTML = moreBlock(`<div class="guide-table-wrap"><table class="guide-table hd-table">
    <thead><tr><th>${esc(t('hd.colGs'))}</th><th>${esc(t('hd.total'))}</th><th>${esc(t('hd.colAlive'))}</th></tr></thead>
    <tbody>${stages.map((s) => `<tr><td>${esc(s.gs)}</td><td>${esc(fmtNum(s.total, 0))}</td><td>${esc(s.maxAlive)}</td></tr>`).join('')}</tbody>
  </table></div>`);

  // ---------------------------------------------------------------- zumbis especiais: quando cada tipo entra na horda
  const special = entities.filter((e) => e.first > 2);
  const byVar = VARIANT_ORDER.map((v) => [v, special.filter((e) => e.variant === v)]).filter(([, l]) => l.length);
  el('#hd-special').innerHTML = byVar.map(([v, list], i) => {
    const body = `<div class="used-in hd-comp">${list.map((e) => zChip(e, `<span class="ing-n">GS ${esc(e.first)}</span>`)).join('')}</div>`;
    return `<h3 class="hd-h3">${esc(vLabel(v))} <small>${list.length}</small></h3>${i === 0 ? body : moreBlock(body)}`;
  }).join('');

  bindInfoTip(root, (kind, id) => {
    if (kind !== 'z') return null;
    const e = entities[Number(id)];
    if (!e) return null;
    return { icon: e.icon, name: pick(e, 'name'), sub: vLabel(e.variant), desc: [e.hp ? `${t('hd.hp')}: ${fmtNum(e.hp, 0)}` : '', t('hd.firstGs', { n: e.first })].filter(Boolean).join('\n') };
  });

  if (params.get('gs')) gsIn.value = params.get('gs');
  renderStage();
  // calculadora de loot stage e da próxima Lua de Sangue (assets/js/pages/horde-loot.js)
  import('./horde-loot.js?v=7d-28').then((m) => m.initLootCalc(el('#hd-loot'), data)).catch((e) => console.warn('loot calc', e));
}
