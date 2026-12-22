// Builder Maker no mesmo formato do Builder Maker da Soulmask Fantasfor Wiki:
// - à esquerda: personagem (tools/build_outfits.py) com armadura, equipamento e consumíveis; os slots abrem
//   o seletor no próprio lugar (busca + grade de ícones + "×" para tirar);
// - embaixo: a tela de habilidades (skills-ui.js, modo build) direto na página e a ORDEM em que os pontos
//   foram colocados (cada compra entra na sequência; vender tira da sequência);
// - à direita: informações da build (salvar, nova, link, exportar/importar .json) e o resumo.
// Regras (progression.xml): 1 ponto por nível + pontos extras; atributo começa no 1 e custa 1/2/3 por nível;
// perk custa 1 por nível e exige nível do atributo.
import { t, pick } from '../i18n.js';
import { loadData, loadIndex, esc, escLines, fmtNum, normalize, openItemModal, buffBlock } from '../data.js';
import { mountSkills } from '../skills-ui.js?v=7d-28';
import { getUser, publicName, loadFirebase, COLL } from '../cloud.js';
import { publishBuild, pubMap } from './builds-community.js';
import { shareButton } from '../social.js';
import { helpTip } from '../help-tip.js';

const STORAGE = '7dtd-builds';
const SLOTS = ['Head', 'Chest', 'Hands', 'Feet'];
// consumíveis fixos + extras (remédios e drogas a mais)
const FIXED_FOOD = [['food', 'food'], ['drink', 'drink'], ['med', 'medical'], ['drug', 'medical']];
const empty = () => ({ v: 2, name: '', desc: '', lvl: 50, extra: 0, q: 6, att: {}, perk: {}, seq: [], armor: {}, gear: { w1: '', w2: '' }, food: {}, extraFood: [], mods: {} });

const readSaved = () => { try { const v = JSON.parse(localStorage.getItem(STORAGE) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } };
const writeSaved = (v) => { try { localStorage.setItem(STORAGE, JSON.stringify(v)); } catch (e) { /* ignora */ } };
const encode = (b) => btoa(unescape(encodeURIComponent(JSON.stringify(b)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const decode = (s) => { try { return JSON.parse(decodeURIComponent(escape(atob(s.trim().replace(/-/g, '+').replace(/_/g, '/'))))); } catch (e) { return null; } };

// build antiga (v1) -> formato atual
function upgrade(x) {
  const b = { ...empty(), ...(x || {}) };
  if (!b.gear || typeof b.gear !== 'object') b.gear = { w1: '', w2: '' };
  if (x && (x.w1 || x.w2)) b.gear = { w1: x.w1 || '', w2: x.w2 || '' };
  if (x && x.w && !b.gear.w1) b.gear.w1 = x.w;
  if (x && x.aq && !x.q) b.q = x.aq;
  if (!Array.isArray(b.seq)) b.seq = [];
  if (!Array.isArray(b.extraFood)) b.extraFood = [];
  if (!b.mods || typeof b.mods !== 'object') b.mods = {};
  // a build pode vir de um link (#builder-maker?b=...): números viram números de verdade e listas ficam no formato
  // esperado, para nada do link entrar cru no HTML (segurança: um "q" com aspas quebrava o link da bancada)
  const int = (v, min, max, def) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def; };
  b.q = int(b.q, 1, 6, 6);
  b.lvl = int(b.lvl, 1, 300, 50);
  b.extra = int(b.extra, 0, 300, 0);
  b.name = String(b.name || '').slice(0, 80);
  b.desc = String(b.desc || '').slice(0, 2000);
  ['att', 'perk', 'armor', 'food'].forEach((k) => { if (!b[k] || typeof b[k] !== 'object' || Array.isArray(b[k])) b[k] = {}; });
  Object.keys(b.att).forEach((k) => { b.att[k] = int(b.att[k], 1, 10, 1); });
  Object.keys(b.perk).forEach((k) => { b.perk[k] = int(b.perk[k], 0, 5, 0); });
  b.seq = b.seq.filter((s) => Array.isArray(s) && (s[0] === 'a' || s[0] === 'p') && typeof s[1] === 'string')
    .map(([k, id, lv]) => [k, id, int(lv, 1, 10, 1)]);
  b.extraFood = b.extraFood.filter((x) => x && typeof x === 'object')
    .map((x) => ({ id: String(x.id || ''), kind: String(x.kind || 'medical').replace(/[^a-z]/gi, '') }));
  Object.keys(b.mods).forEach((k) => { b.mods[k] = Array.isArray(b.mods[k]) ? b.mods[k].map(String) : []; });
  return b;
}

export async function initBuilderPage(root, params) {
  const $ = (s) => root.querySelector(s);
  let atts; let items; let sets; let weapons; let foods; let meta; let mods;
  try {
    [atts, items, sets, weapons, foods, meta, mods] = await Promise.all([loadData('perks'), loadIndex('items'), loadData('armor-sets'),
      loadData('weapons'), loadData('foods'), loadData('meta'), loadData('mods')]);
  } catch (e) {
    $('#buildTotals').innerHTML = `<div class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</div>`;
    return;
  }
  const attById = new Map(atts.map((a) => [a.id, a]));
  const perkById = new Map();
  atts.forEach((a) => a.skills.forEach((s) => s.perks.forEach((p) => perkById.set(p.id, { p, a }))));
  const pieceById = new Map();
  sets.forEach((s) => s.pieces.forEach((p) => pieceById.set(p.id, { piece: p, set: s })));
  const wById = new Map(weapons.map((w) => [w.id, w]));
  const foodById = new Map(foods.map((f) => [f.id, f]));
  const name = (id) => pick(items.get(id), 'name') || id;
  const icon = (id) => items.get(id)?.icon || '';
  const modById = new Map(mods.filter((m) => !m.cosmetic).map((m) => [m.id, m]));
  const GEAR_ICON = 'assets/img/ui/twitch_settings_2.webp';

  // ------------------------------------------------------------ mods (mesmas regras da Bancada de armas)
  const slotItem = (key) => { const [k, s] = key.split(':'); return k === 'armor' ? b.armor[s] : b.gear[s]; };
  const modSlots = (id) => {
    const w = wById.get(id);
    if (w) return Math.round(w.parts?.ModSlots?.[0]?.[b.q - 1] ?? w.stats?.ModSlots?.[b.q - 1] ?? 0);
    const pc = pieceById.get(id);
    return Math.round(pc?.piece.stats.ModSlots?.[b.q - 1] || 0);
  };
  const itemTags = (id) => new Set([...(wById.get(id)?.tags || items.get(id)?.tags || []), id]);
  const modsFor = (id) => mods.filter((m) => !m.cosmetic && m.weapons.includes(id));
  function modCheck(m, id, installed) {
    if (installed.includes(m.id)) return { ok: false, why: t('gs.whyInstalled') };
    const tags = itemTags(id);
    if (!m.installs.some((x) => tags.has(x))) return { ok: false, why: t('gs.whyWeapon') };
    if (m.blocked.some((x) => tags.has(x))) return { ok: false, why: t('gs.whyBlocked') };
    for (const oid of installed) {
      const o = modById.get(oid);
      if (!o) continue;
      if (m.mtags.some((x) => x && o.mtags.includes(x))) return { ok: false, why: t('gs.whySame', { mod: name(o.id) }) };
      if (m.blocked.some((x) => o.mtags.includes(x)) || o.blocked.some((x) => m.mtags.includes(x))) return { ok: false, why: t('gs.whyConflict', { mod: name(o.id) }) };
    }
    if (installed.length >= modSlots(id)) return { ok: false, why: t('gs.whyFull') };
    return { ok: true };
  }
  // tira mods que não cabem mais (peça trocada, qualidade menor)
  function pruneMods() {
    Object.keys(b.mods).forEach((key) => {
      const id = slotItem(key);
      if (!id) { delete b.mods[key]; return; }
      b.mods[key] = b.mods[key].filter((mid) => modById.get(mid)?.weapons.includes(id)).slice(0, modSlots(id));
      if (!b.mods[key].length) delete b.mods[key];
    });
  }

  let b = upgrade(params.get('b') ? decode(params.get('b')) : null);

  // ------------------------------------------------------------ pontos e ordem
  const attLv = (id) => Math.min(10, Math.max(1, b.att[id] || 1));
  const attCost = (a, lv) => a.costs.slice(1, lv).reduce((n, c) => n + c, 0);
  const spent = () => atts.reduce((n, a) => n + attCost(a, attLv(a.id)), 0) + Object.values(b.perk).reduce((n, r) => n + r, 0);
  const available = () => Math.max(0, (Number(b.lvl) || 1) - 1) + (Number(b.extra) || 0);
  const costOf = ([k, id, lv]) => (k === 'a' ? attById.get(id)?.costs[lv - 1] || 0 : 1);
  // deixa a sequência coerente com os níveis atuais (tira o que foi vendido, acrescenta o que faltar no fim)
  function normalizeSeq() {
    b.seq = b.seq.filter(([k, id, lv]) => (k === 'a' ? attLv(id) >= lv && lv > 1 : (b.perk[id] || 0) >= lv));
    const has = new Set(b.seq.map((s) => s.join('|')));
    atts.forEach((a) => { for (let lv = 2; lv <= attLv(a.id); lv++) if (!has.has(`a|${a.id}|${lv}`)) b.seq.push(['a', a.id, lv]); });
    Object.entries(b.perk).forEach(([id, r]) => { for (let lv = 1; lv <= r; lv++) if (!has.has(`p|${id}|${lv}`)) b.seq.push(['p', id, lv]); });
  }

  // ------------------------------------------------------------ slots (mesmo HTML do Soulmask)
  const gearBtn = (id, data) => {
    if (!id || !/^(armor|gear):/.test(data) || !modSlots(id) || !modsFor(id).length) return '';
    const n = (b.mods[data] || []).length;
    return `<button type="button" class="slot-gear${n ? ' has-mods' : ''}" data-mods="${esc(data)}" title="${esc(t('bm.modsOf', { item: name(id), a: n, b: modSlots(id) }))}" aria-label="${esc(t('bm.mods'))}"><img src="${GEAR_ICON}" alt="" />${n ? `<span>${n}</span>` : ''}</button>`;
  };
  const slotCell = (id, label, data, extra = '') => `<div class="slot-cell${extra ? ' slot-extra' : ''}">
      ${extra}${gearBtn(id, data)}
      <button type="button" class="armor-slot${id ? ' selected' : ' empty'}" data-slot="${esc(data)}" ${id ? `data-tip="item:${esc(id)}" aria-label="${esc(name(id))}"` : `title="${esc(label)}"`}>${id && icon(id) ? `<img src="${esc(icon(id))}" alt="" />` : ''}</button>
      <span class="slot-cell-label">${esc(id ? name(id) : label)}</span></div>`;

  function renderSlots() {
    $('#armorSlots').innerHTML = SLOTS.map((s) => slotCell(b.armor[s], t(`armors.slot.${s}`), `armor:${s}`)).join('');
    $('#gearRow').innerHTML = [['w1', t('bm.weapon1')], ['w2', t('bm.weapon2')]].map(([k, label]) => slotCell(b.gear[k], label, `gear:${k}`)).join('');
    $('#foodSlots').innerHTML = FIXED_FOOD.map(([k]) => slotCell(b.food[k], t(`bm.slot.${k}`), `food:${k}`)).join('')
      + b.extraFood.map((x, i) => slotCell(x.id, t(`bm.slot.${x.kind}`), `extra:${i}`, `<button type="button" class="slot-remove" data-extra-del="${i}" aria-label="${esc(t('bm.remove'))}" title="${esc(t('bm.remove'))}">&times;</button>`)).join('')
      + `<div class="slot-cell"><button type="button" class="armor-slot slot-add" data-extra-add title="${esc(t('bm.addConsumable'))}">+</button><span class="slot-cell-label">${esc(t('bm.addConsumable'))}</span></div>`;
    // personagem vestindo o conjunto do peito (ou da primeira peça)
    const chosen = SLOTS.map((s) => pieceById.get(b.armor[s])).filter(Boolean);
    const main = pieceById.get(b.armor.Chest) || chosen[0];
    const img = $('#builderProfileImage');
    const src = main ? `assets/img/outfits/${main.set.id}.webp` : 'assets/img/outfits/none.webp';
    if (img.getAttribute('src') !== src) { img.onerror = () => { img.onerror = null; img.src = 'assets/img/outfits/none.webp'; }; img.src = src; }
    const full = chosen.length === 4 && chosen.every((c) => c.set.id === chosen[0].set.id);
    $('#outfitToggle').hidden = !main;
    $('#outfitCaption').textContent = main ? `${pick(main.set, 'name')} (${chosen.filter((c) => c.set.id === main.set.id).length}/4)` : '';
    $('#completeSet').disabled = !main || full;
    // linha de atributos (no lugar das maestrias de arma do Soulmask)
    $('#attRow').innerHTML = atts.map((a) => `<button type="button" class="class-weapon-item${attLv(a.id) > 1 ? ' learned' : ''}" data-att-tab="${esc(a.id)}" data-tip="att:${esc(a.id)}" aria-label="${esc(pick(a, 'name'))}">
        ${a.icon ? `<img class="class-weapon-icon" src="${esc(a.icon)}" alt="" />` : ''}<span class="class-weapon-level">${attLv(a.id)}</span></button>`).join('');
  }

  // ------------------------------------------------------------ seletor no lugar (armadura, arma, consumível)
  let open = null;   // { el, kind, key }
  function optionsFor(kind, key) {
    if (kind === 'armor') return sets.map((s) => s.pieces.find((p) => p.slot === key)?.id).filter(Boolean);
    if (kind === 'gear') return weapons.map((w) => w.id);
    const cat = kind === 'extra' ? 'medical' : FIXED_FOOD.find(([k]) => k === key)[1];
    return foods.filter((f) => f.cat === cat).map((f) => f.id);
  }
  function currentOf(kind, key) {
    if (kind === 'armor') return b.armor[key];
    if (kind === 'gear') return b.gear[key];
    if (kind === 'extra') return b.extraFood[key]?.id;
    return b.food[key];
  }
  function setChoice(kind, key, id) {
    if (kind === 'armor') { if (id) b.armor[key] = id; else delete b.armor[key]; }
    if (kind === 'gear') b.gear[key] = id || '';
    if (kind === 'food') { if (id) b.food[key] = id; else delete b.food[key]; }
    if (kind === 'extra') { if (id) b.extraFood[key].id = id; else b.extraFood.splice(key, 1); }
  }
  function pickerHtml(kind, key, q = '') {
    const qq = normalize(q);
    const ids = optionsFor(kind, key).filter((id) => !qq || normalize(`${items.get(id)?.name_pt} ${items.get(id)?.name_en}`).includes(qq));
    return `<input type="search" class="picker-search" placeholder="${esc(t('site.search'))}" value="${esc(q)}" aria-label="${esc(t('site.search'))}" />
      <div class="picker-results" style="display:contents">
        <button type="button" class="armor-picker-option" data-pick="" title="${esc(t('bm.remove'))}" aria-label="${esc(t('bm.remove'))}">&times;</button>
        ${ids.map((id) => `<button type="button" class="armor-picker-option${id === currentOf(kind, key) ? ' is-current' : ''}" data-pick="${esc(id)}" data-tip="item:${esc(id)}" aria-label="${esc(name(id))}">${icon(id) ? `<img src="${esc(icon(id))}" alt="" />` : esc(name(id).slice(0, 3))}</button>`).join('')}
      </div>`;
  }
  function modPickerHtml(key) {
    const id = slotItem(key);
    const installed = b.mods[key] || [];
    const list = modsFor(id).map((m) => ({ m, c: modCheck(m, id, installed), on: installed.includes(m.id) }))
      .sort((x, y) => (y.on - x.on) || (y.c.ok - x.c.ok) || name(x.m.id).localeCompare(name(y.m.id)));
    return `<div class="mod-pick-head"><img src="${GEAR_ICON}" alt="" /><strong>${esc(name(id))}</strong><small>${esc(t('bm.modSlots', { a: installed.length, b: modSlots(id) }))}</small>${helpTip(t('bm.modHint'))}</div>
      <div class="picker-results" style="display:contents">
        ${list.map(({ m, c, on }) => `<button type="button" class="armor-picker-option${on ? ' is-current' : ''}${!on && !c.ok ? ' is-off' : ''}" data-mod="${esc(m.id)}"
          data-tip="item:${esc(m.id)}" data-tip-note="${esc(on ? t('bm.modRemove') : c.ok ? '' : c.why)}" aria-label="${esc(name(m.id))}">${icon(m.id) ? `<img src="${esc(icon(m.id))}" alt="" />` : esc(name(m.id).slice(0, 3))}</button>`).join('')}
      </div>`;
  }
  function closePicker() { if (open) { open.el.hidden = true; open = null; } }
  function openPicker(kind, key, anchor) {
    const side = kind === 'mods' ? key.split(':')[0] : kind;
    const el = side === 'armor' ? $('#armorPicker') : side === 'gear' ? $('#gearPicker') : $('#foodPicker');
    if (open && open.el === el && open.kind === kind && String(open.key) === String(key)) { closePicker(); return; }
    closePicker();
    open = { el, kind, key: kind === 'extra' ? Number(key) : key };
    el.innerHTML = kind === 'mods' ? modPickerHtml(open.key) : pickerHtml(kind, open.key);
    // acompanha a altura do slot clicado (como no Soulmask)
    const area = root.querySelector('.builder-character-area').getBoundingClientRect();
    if (side !== 'gear') el.style.top = `${Math.max(10, anchor.getBoundingClientRect().top - area.top - 6)}px`;
    el.hidden = false;
    el.querySelector('.picker-search')?.focus();
  }
  root.querySelectorAll('.builder-picker').forEach((el) => {
    el.addEventListener('input', (e) => {
      if (!open || !e.target.classList.contains('picker-search')) return;
      const q = e.target.value;
      el.innerHTML = pickerHtml(open.kind, open.key, q);
      const inp = el.querySelector('.picker-search');
      inp.focus();
      inp.setSelectionRange(q.length, q.length);
    });
    el.addEventListener('click', (e) => {
      const md = e.target.closest('[data-mod]');
      if (md && open?.kind === 'mods') {
        const key = open.key;
        const id = slotItem(key);
        const cur = b.mods[key] || [];
        if (cur.includes(md.dataset.mod)) b.mods[key] = cur.filter((x) => x !== md.dataset.mod);
        else if (modCheck(modById.get(md.dataset.mod), id, cur).ok) b.mods[key] = [...cur, md.dataset.mod];
        if (!b.mods[key]?.length) delete b.mods[key];
        update();
        el.innerHTML = modPickerHtml(key);   // continua aberto para escolher mais
        return;
      }
      const o = e.target.closest('[data-pick]');
      if (!o || !open) return;
      setChoice(open.kind, open.key, o.dataset.pick);
      if (open.kind === 'armor' || open.kind === 'gear') delete b.mods[`${open.kind}:${open.key}`];
      closePicker();
      update();
    });
  });
  document.addEventListener('click', (e) => {
    if (!root.isConnected || !open) return;
    if (!e.target.isConnected) return;   // botão recriado ao redesenhar o seletor: não é clique fora
    if (!e.target.closest('.builder-picker') && !e.target.closest('[data-slot]') && !e.target.closest('[data-extra-add]') && !e.target.closest('[data-mods]')) closePicker();
  });

  // ------------------------------------------------------------ habilidades (na página)
  const skillsUi = mountSkills($('#skillsUi'), atts, {
    mode: 'build',
    state: { att: b.att, perk: b.perk },
    available: () => available() - spent(),
    onChange: (ev) => {
      if (ev?.action === 'buy') b.seq.push([ev.kind === 'att' ? 'a' : 'p', ev.id, ev.lv]);
      normalizeSeq();
      update();
    }
  });

  function renderSeq() {
    let total = 0;
    const extra = Number(b.extra) || 0;
    $('#seqList').innerHTML = b.seq.length ? b.seq.map(([k, id, lv]) => {
      total += costOf([k, id, lv]);
      const charLv = Math.max(1, total - extra + 1);
      const label = k === 'a' ? `${pick(attById.get(id), 'name')} ${lv}` : `${pick(perkById.get(id)?.p, 'name')} ${lv}/${perkById.get(id)?.p.levels.length}`;
      const ic = k === 'a' ? attById.get(id)?.icon : perkById.get(id)?.p.icon;
      return `<li class="${k === 'a' ? 'is-att' : ''}" data-tip="${k === 'a' ? 'att' : 'perk'}:${esc(id)}" data-tip-lv="${lv}"><span class="bm-seq-lv" title="${esc(t('bm.charLevel'))}">${esc(t('bm.lvShort', { n: charLv }))}</span>
        ${ic ? `<img src="${esc(ic)}" alt="" />` : ''}<span class="bm-seq-name">${esc(label)}</span>
        <button type="button" class="bm-seq-go" data-seq-go="${esc(id)}" title="${esc(t('bm.show'))}">&rsaquo;</button></li>`;
    }).join('') : `<li class="set-bonus-empty">${esc(t('bm.orderEmpty'))}</li>`;
    $('#seqUndo').disabled = !b.seq.length;
  }



  // ------------------------------------------------------------ status: tudo somado numa coluna só
  // Fontes: atributos e perks (nível atual), consumíveis (buffs), bônus de conjunto completo, peças e mods
  // da armadura, e — só para a própria arma — os mods dela. Cada efeito vale onde o jogo aplica:
  //   hold = a arma na mão precisa ter uma dessas tags (ex.: melee); tags que são de item filtram a arma
  //   (ex.: perkGunslinger); tags que não são de item (ex.: head, lumberjackHarvest) são condição do efeito.
  // Conta do jogo: (base + somas) × (1 + porcentagens); "set" troca a base.
  const WEAPON_STATS = new Set(['EntityDamage', 'BlockDamage', 'RoundsPerMinute', 'AttacksPerMinute', 'MagazineSize',
    'ReloadSpeedMultiplier', 'StaminaLoss', 'DegradationMax', 'MaxRange', 'DamageFalloffRange', 'WeaponHandling',
    'KickDegreesVerticalMax', 'SpreadDegreesHorizontal', 'TargetArmor', 'HeadshotDamageModifier', 'BurstRoundCount', 'DismemberChance']);
  const WEAPON_SHOW = [['EntityDamage'], ['HeadshotDamageModifier', 'pct'], ['BlockDamage'], ['RoundsPerMinute'], ['AttacksPerMinute'],
    ['MagazineSize', 'int'], ['ReloadSpeedMultiplier', 'x'], ['StaminaLoss', 'low'], ['WeaponHandling', 'x'], ['MaxRange'],
    ['KickDegreesVerticalMax', 'low'], ['TargetArmor', 'pct'], ['DegradationMax', 'int']];
  // atributos do personagem que aparecem no status (base 100 para vida e vigor; fração = mostra em %)
  const PLAYER_SHOW = [['HealthMax', 'base', 100], ['StaminaMax', 'base', 100], ['CarryCapacity'], ['PhysicalDamageResist', 'resist'],
    ['ElementalDamageResist', 'resist'], ['GeneralDamageResist', 'frac'], ['RunSpeed'], ['WalkSpeed'], ['JumpStrength'],
    ['StaminaChangeOT'], ['HealthChangeOT'], ['PlayerExpGain'], ['BarteringBuying', 'frac'], ['BarteringSelling', 'frac'],
    ['LootStage'], ['LootQuantity'], ['HarvestCount'], ['CraftingTime', 'low'], ['HypothermalResist'], ['HyperthermalResist'],
    ['FoodLossPerStaminaPointGained', 'low'], ['WaterLossPerStaminaPointGained', 'low'], ['NoiseMultiplier', 'low']];
  const ITEM_TAGS = new Set([...weapons.flatMap((w) => w.tags || []), ...[...items.values()].flatMap((it) => it.tags || [])]);
  const QUAL = { melee: 'melee', ranged: 'ranged', axe: 'axe', chainsaw: 'chainsaw', perkBrawler: 'fists', head: 'head', primary: '', secondary: '' };

  // todas as fontes ativas da build, com o valor no nível/qualidade atual
  function activeFx() {
    const out = [];
    const push = (src, e, v) => { if (v) out.push({ src, s: e.s, op: e.op, v, tags: e.tags || [], hold: e.hold || e.need || [] }); };
    atts.forEach((a) => (a.fx || []).forEach((e) => push(`${pick(a, 'name')} ${attLv(a.id)}`, e, e.v[attLv(a.id) - 1])));
    perkById.forEach(({ p }) => {
      const r = b.perk[p.id];
      if (r) (p.fx || []).forEach((e) => push(`${pick(p, 'name')} ${r}`, e, e.v[r - 1]));
    });
    const buffs = new Map();
    [...Object.values(b.food), ...b.extraFood.map((x) => x.id)].map((id) => foodById.get(id)).filter(Boolean)
      .forEach((f) => (f.buffs || []).forEach((x) => buffs.set(x.id, x)));
    buffs.forEach((x) => (x.fx || []).forEach((e) => push(pick(x, 'name'), e, e.v[0])));
    const chosen = SLOTS.map((sl) => pieceById.get(b.armor[sl])).filter(Boolean);
    chosen.forEach(({ piece }) => ['PhysicalDamageResist', 'ElementalDamageResist', 'CarryCapacity'].forEach((k) => {
      if (piece.stats[k]) push(name(piece.id), { s: k, op: 'add' }, piece.stats[k][b.q - 1]);
    }));
    const full = chosen.length === 4 && chosen.every((c) => c.set.id === chosen[0].set.id) ? chosen[0].set : null;
    if (full) (full.fx || []).filter((e) => !e.q || e.q === b.q).forEach((e) => push(`${pick(full, 'name')} (${t('bm.fullSet')})`, e, e.v[0]));
    SLOTS.forEach((sl) => (b.mods[`armor:${sl}`] || []).forEach((mid) => {
      const m = modById.get(mid);
      const tags = itemTags(b.armor[sl]);
      (m?.eff || []).filter((e) => modEffOk(e, tags))
        .forEach((e) => push(name(mid), { s: e.s, op: e.op }, e.v[m.quality ? b.q - 1 : 0]));
    }));
    return out;
  }
  const itemFilter = (e) => e.tags.filter((x) => ITEM_TAGS.has(x));
  // efeito de mod vale neste item? need = precisa de uma tag; not = não vale com essas tags;
  // tags que não são de item (primary/secondary = ataque normal/forte) não excluem o efeito
  const modEffOk = (e, tags) => (!e.need || e.need.some((x) => tags.has(x))) && !(e.not || []).some((x) => tags.has(x))
    && (!(e.tags || []).filter((x) => ITEM_TAGS.has(x)).length || e.tags.filter((x) => ITEM_TAGS.has(x)).some((x) => tags.has(x)));
  // o efeito vale para esta arma?
  const appliesTo = (e, wt) => (!e.hold.length || e.hold.some((x) => wt.has(x))) && (!itemFilter(e).length || itemFilter(e).some((x) => wt.has(x)));
  const pctTxt = (v) => `${v > 0 ? '+' : ''}${fmtNum(v * 100, 1)}%`;
  const numTxt = (v) => `${v > 0 ? '+' : ''}${fmtNum(v, 2)}`;
  const srcTitle = (list) => list.map((x) => `${x.src}: ${x.op === 'perc' ? pctTxt(x.v) : x.op === 'set' ? `= ${fmtNum(x.v, 2)}` : numTxt(x.v)}`).join('\n');
  const statLabel = (k) => { const v = t(`stat.${k}`); return v !== `stat.${k}` ? v : k.replace(/([a-z])([A-Z])/g, '$1 $2'); };

  function weaponStatus(slotKey, fx) {
    const w = wById.get(b.gear[slotKey]);
    if (!w) return '';
    const qi = b.q - 1;
    const wt = itemTags(w.id);
    const ammo = w.ammo?.[0];
    const wfx = [...fx.filter((e) => WEAPON_STATS.has(e.s) && appliesTo(e, wt))];
    (b.mods[`gear:${slotKey}`] || []).forEach((mid) => {
      const m = modById.get(mid);
      (m?.eff || []).filter((e) => modEffOk(e, wt))
        .forEach((e) => wfx.push({ src: name(mid), s: e.s, op: e.op, v: e.v[m.quality ? qi : 0], tags: [], hold: [] }));
    });
    const rows = WEAPON_SHOW.map(([k, kind]) => {
      const part = w.parts?.[k];
      let base = part ? part[0][qi] : (k === 'HeadshotDamageModifier' || k === 'TargetArmor' ? 0 : null);
      let perc = part ? part[1][qi] : 0;
      if (k === 'EntityDamage' && ammo) base = (base || 0) + ammo.base;
      if (k === 'BlockDamage' && ammo) base = (base || 0) + ammo.bbase;
      const mine = wfx.filter((e) => e.s === k);
      if (base == null && !mine.length) return '';
      if ((k === 'ReloadSpeedMultiplier' || k === 'MagazineSize') && !ammo) return '';   // arma branca não recarrega
      if (base == null && kind === 'x') base = 1;   // multiplicador sem valor na arma = ×1 (ex.: recarga)
      const start = base == null ? 0 : base * (1 + perc);
      let add = 0; let p = 0; let set = null;
      mine.forEach((e) => { if (e.op === 'add') add += e.v; else if (e.op === 'perc') p += e.v; else set = e.v; });
      if (kind === 'pct') {
        const total = (base || 0) + p + add;
        if (!total) return '';
        return line(statLabel(k), pctTxt(total), srcTitle(mine), total > 0 ? 'gs-up' : '');
      }
      const final = ((set ?? base ?? 0) + add) * (1 + perc + p);
      if (!final && !start) return '';
      const diff = start ? (final - start) / start : 0;
      const better = kind === 'low' ? diff < -0.0005 : diff > 0.0005;
      const worse = kind === 'low' ? diff > 0.0005 : diff < -0.0005;
      const val = kind === 'int' ? fmtNum(Math.round(final), 0) : kind === 'x' ? `×${fmtNum(final, 2)}` : fmtNum(final, 1);
      return line(statLabel(k), `${esc(val)}${Math.abs(diff) > 0.0005 ? ` <small>(${pctTxt(diff)})</small>` : ''}`, srcTitle(mine), better ? 'gs-up' : worse ? 'gs-down' : '');
    }).join('');
    // chances que os mods dão ao acertar (atordoar, sangrar...)
    const procs = (b.mods[`gear:${slotKey}`] || []).flatMap((mid) => (modById.get(mid)?.procs || []).map((pr) => ({ mid, pr })))
      .map(({ mid, pr }) => line(procLabel(pr), `${fmtNum(pr.chance[qi], 0)}%`, `${name(mid)}: ${fmtNum(pr.chance[qi], 0)}%`, 'gs-up')).join('');
    return `<div class="bm-status-block"><h3>${iconSmall(w.id)}${esc(name(w.id))} <small>${esc(t('bm.qualityN', { n: b.q }))}${ammo ? ` · ${esc(name(ammo.id))}` : ''}</small></h3>
      <ul class="stat-list">${rows}${procs}</ul>${modNotes(b.mods[`gear:${slotKey}`])}${modsLine(`gear:${slotKey}`)}
      <a class="item-modal-link" href="#bancada-armas?w=${encodeURIComponent(w.id)}&q=${b.q}${(b.mods[`gear:${slotKey}`] || []).length ? `&mq=${b.q}&m=${encodeURIComponent(b.mods[`gear:${slotKey}`].join(','))}` : ''}">${esc(t('bm.toGunsmith'))}</a></div>`;
  }
  const iconSmall = (id) => (icon(id) ? `<img class="bm-status-ico" src="${esc(icon(id))}" alt="" />` : '');
  function line(label, value, title = '', cls = '') {
    return `<li class="stat-line${title ? ' has-src' : ''}"${title ? ` title="${esc(title)}"` : ''}><span class="stat-label">${esc(label)}</span><span class="stat-value ${cls}">${value}</span></li>`;
  }
  const procLabel = (pr) => t('bm.procChance', { name: pick(pr, 'name') }) + (pr.atk === 2 ? ` (${t('bm.powerAttack')})` : '');
  // mods sem número no status: texto oficial do efeito (ex.: reduz dano de queda), com % por qualidade se houver
  const modNotes = (ids = []) => {
    const list = ids.map((id) => modById.get(id)).filter((m) => m && pick(m, 'note'));
    if (!list.length) return '';
    return `<ul class="bm-mod-notes">${list.map((m) => `<li><strong>${esc(name(m.id))}:</strong> ${esc(pick(m, 'note'))}${m.note_v ? ` <b class="gs-up">${esc(fmtNum(m.note_v[m.quality ? b.q - 1 : 0], 0))}%</b>` : ''}</li>`).join('')}</ul>`;
  };
  const modsLine = (key) => ((b.mods[key] || []).length ? `<p class="set-bonus-description"><strong>${esc(t('bm.mods'))}:</strong> ${b.mods[key].map((m) => esc(name(m))).join(', ')}</p>` : '');

  function playerStatus(fx) {
    const pfx = fx.filter((e) => !WEAPON_STATS.has(e.s));
    return PLAYER_SHOW.map(([k, kind, base0]) => {
      const mine = pfx.filter((e) => e.s === k && !e.hold.length);
      if (!mine.length && kind !== 'base') return '';
      let add = 0; let p = 0; let set = null;
      mine.forEach((e) => { if (e.op === 'add') add += e.v; else if (e.op === 'perc') p += e.v; else set = Math.max(set ?? 0, e.v); });
      const low = kind === 'low';
      if (kind === 'base') {
        const v = ((set ?? base0) + add) * (1 + p);
        return line(statLabel(k), `${esc(fmtNum(v, 0))}${v !== base0 ? ` <small>(${numTxt(v - base0)})</small>` : ''}`, srcTitle(mine), v > base0 ? 'gs-up' : v < base0 ? 'gs-down' : '');
      }
      if (kind === 'resist') return line(statLabel(k), `${esc(fmtNum(add, 1))}%`, srcTitle(mine), add > 0 ? 'gs-up' : '');
      if (kind === 'frac') return line(statLabel(k), pctTxt(add + p), srcTitle(mine), (add + p) > 0 ? 'gs-up' : 'gs-down');
      const parts = [];
      if (set != null) parts.push(`= ${fmtNum(set, 1)}`);
      if (add) parts.push(numTxt(add));
      if (p) parts.push(pctTxt(p));
      if (!parts.length) return '';
      const good = low ? (add + p) < 0 : (add + p) > 0 || set != null;
      return line(statLabel(k), esc(parts.join(' ')), srcTitle(mine), good ? 'gs-up' : 'gs-down');
    }).join('');
  }

  // bônus que dependem da arma na mão e não se aplicam às armas escolhidas (ex.: +10% corpo a corpo sem arma branca)
  function otherBonuses(fx) {
    const ws = ['w1', 'w2'].map((k) => wById.get(b.gear[k])).filter(Boolean).map((w) => itemTags(w.id));
    const rest = fx.filter((e) => (WEAPON_STATS.has(e.s) || e.hold.length) && !ws.some((wt) => appliesTo(e, wt))
      && (e.s === 'EntityDamage' || e.s === 'BlockDamage' || e.s === 'HarvestCount' || e.s === 'StaminaLoss' || e.s === 'RoundsPerMinute' || e.s === 'AttacksPerMinute'));
    const groups = new Map();
    rest.forEach((e) => {
      const q = [...e.hold, ...e.tags].map((x) => QUAL[x] ?? (ITEM_TAGS.has(x) ? x : '')).filter(Boolean);
      const key = `${e.s}|${e.op}|${[...new Set(q)].join(',')}`;
      if (!groups.has(key)) groups.set(key, { s: e.s, op: e.op, q: [...new Set(q)], v: 0, list: [] });
      const g = groups.get(key);
      g.v += e.v;
      g.list.push(e);
    });
    return [...groups.values()].filter((g) => g.v).map((g) => line(`${statLabel(g.s)}${g.q.length ? ` (${g.q.map((x) => t(`bm.q.${x}`) !== `bm.q.${x}` ? t(`bm.q.${x}`) : x).join(', ')})` : ''}`,
      g.op === 'perc' ? pctTxt(g.v) : numTxt(g.v), srcTitle(g.list), g.v > 0 === (g.s !== 'StaminaLoss') ? 'gs-up' : 'gs-down')).join('');
  }

  function renderTotals() {
    const fx = activeFx();
    const s = spent();
    const av = available();
    const chosen = SLOTS.map((sl) => pieceById.get(b.armor[sl])).filter(Boolean);
    const bySet = new Map();
    chosen.forEach(({ set }) => bySet.set(set.id, { set, n: (bySet.get(set.id)?.n || 0) + 1 }));
    const setCards = [...bySet.values()].filter(({ set }) => pick(set, 'bonus')).map(({ set, n }) => `<article class="set-bonus-card">
        <h4 class="set-bonus-title">${esc(pick(set, 'name'))} (${n}/4)</h4>
        ${n < 4 ? `<p class="set-bonus-locked">${esc(t('bm.setLocked', { n: 4 - n }))}</p>` : ''}
        <div class="set-tier${n < 4 ? ' is-locked' : ''}"><p class="set-bonus-tier">${escLines(pick(set, 'bonus'))}</p></div></article>`).join('');
    const consum = [...Object.values(b.food), ...b.extraFood.map((x) => x.id)].map((id) => foodById.get(id)).filter(Boolean);
    const fsum = { food: 0, water: 0, health: 0, stamina: 0 };
    consum.forEach((f) => Object.keys(fsum).forEach((k) => { fsum[k] += f[k] || 0; }));
    const buffs = new Map();
    consum.forEach((f) => (f.buffs || []).forEach((x) => buffs.set(x.id, x)));
    const player = playerStatus(fx);
    const others = otherBonuses(fx);
    const weaponsHtml = ['w1', 'w2'].map((k) => weaponStatus(k, fx)).join('');
    $('#buildTotals').innerHTML = `<div class="bm-status">
      <div class="bm-status-block"><h3>${esc(t('bm.points'))}</h3><ul class="stat-list">
        ${line(t('bm.pointsUsed'), `<span class="${s > av ? 'bm-over' : ''}">${s} / ${av}</span>`)}
        ${line(t('bm.needLevelLabel'), String(Math.max(1, s - (Number(b.extra) || 0) + 1)))}</ul></div>
      <div class="bm-status-block"><h3>${esc(t('bm.statusPlayer'))}</h3><ul class="stat-list">${player}</ul>
        ${others ? `<h4 class="bm-status-sub">${esc(t('bm.otherBonuses'))}</h4><ul class="stat-list">${others}</ul>` : ''}
        ${modNotes(SLOTS.flatMap((sl) => b.mods[`armor:${sl}`] || []))}</div>
      ${weaponsHtml}
      ${consum.length ? `<div class="bm-status-block"><h3>${esc(t('bm.foodEffects'))}</h3><ul class="stat-list">
        ${Object.entries(fsum).filter(([, v]) => v).map(([k, v]) => line(t(`foods.${k}`), `+${esc(v)}`)).join('')}</ul>
        ${buffs.size ? buffBlock([...buffs.values()], { compact: true }) : ''}</div>` : ''}
      ${setCards ? `<div class="bm-status-block"><h3>${esc(t('bm.setBonus'))}</h3><div class="set-bonus-panel">${setCards}</div></div>` : ''}    </div>`;
  }

  function renderHeader() {
    $('#builderHeaderName').textContent = b.name || t('bm.unnamedBuild');
    const top = [...atts].sort((x, y) => attLv(y.id) - attLv(x.id))[0];
    const s = spent();
    const av = available();
    $('#builderHeaderClass').textContent = t('bm.levelN', { n: b.lvl });
    $('#builderHeaderTribe').textContent = `<${attLv(top.id) > 1 ? pick(top, 'name') : t('bm.noAttribute')}>`;
    $('#builderHeaderTitle').textContent = t('bm.pointsShort', { a: s, b: av });
    $('#builderHeaderTitle').classList.toggle('bm-over', s > av);
    $('#pointsLine').innerHTML = `<b class="${s > av ? 'bm-over' : ''}">${s}/${av}</b> ${esc(t('bm.points'))}`;
  }

  function renderSaved() {
    const saved = readSaved();
    $('#savedBuilds').innerHTML = saved.length ? `<option value="">${esc(t('bm.saved'))} (${saved.length})</option>${saved.map((x, i) => `<option value="${i}">${esc(x.name || t('bm.unnamed'))}${pubMap()[x.name] ? ' ★' : ''}</option>`).join('')}`
      : `<option value="">${esc(t('bm.noneSaved'))}</option>`;
    $('#savedDelete').disabled = !saved.length;
  }
  // Observação da build: a caixa cresce com o texto (sem barra de rolagem interna), começando com 8 linhas
  function autoGrow(ta) {
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = `${ta.scrollHeight + 2}px`;
  }
  function renderForm() {
    $('#buildName').value = b.name || '';
    $('#buildDescription').value = b.desc || '';
    autoGrow($('#buildDescription'));
    $('#buildLevel').value = b.lvl;
    $('#buildExtra').value = b.extra;
    $('#gearQuality').innerHTML = [1, 2, 3, 4, 5, 6].map((q) => `<option value="${q}" ${q === b.q ? 'selected' : ''}>${esc(t('bm.qualityN', { n: q }))}</option>`).join('');
  }
  function update() {
    pruneMods();
    renderHeader();
    renderSlots();
    renderSeq();
    renderTotals();
    skillsUi.render();
    history.replaceState(null, '', `#builder-maker?b=${encode(b)}`);
  }
  function load(next) {
    b = upgrade(next);
    skillsUi.setState({ att: b.att, perk: b.perk });
    normalizeSeq();
    renderForm();
    renderSaved();
    update();
  }

  // ------------------------------------------------------------ eventos
  const status = $('#buildStatus');
  root.addEventListener('click', (e) => {
    const del = e.target.closest('[data-extra-del]');
    if (del) { b.extraFood.splice(Number(del.dataset.extraDel), 1); closePicker(); update(); return; }
    const add = e.target.closest('[data-extra-add]');
    if (add) {
      b.extraFood.push({ kind: 'extra', id: '' });
      update();
      const i = b.extraFood.length - 1;
      openPicker('extra', i, root.querySelector(`[data-slot="extra:${i}"]`));
      return;
    }
    const gm = e.target.closest('[data-mods]');
    if (gm) { openPicker('mods', gm.dataset.mods, gm); return; }
    const sl = e.target.closest('[data-slot]');
    if (sl) { const [kind, key] = sl.dataset.slot.split(':'); openPicker(kind, key, sl); return; }
    const at = e.target.closest('[data-att-tab]');
    if (at) { skillsUi.select(at.dataset.attTab); $('#skillsUi').scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    const go = e.target.closest('[data-seq-go]');
    if (go) { skillsUi.select(go.dataset.seqGo); $('#skillsUi').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  });
  $('#completeSet').addEventListener('click', () => {
    const main = pieceById.get(b.armor.Chest) || SLOTS.map((s) => pieceById.get(b.armor[s])).find(Boolean);
    if (!main) return;
    main.set.pieces.forEach((p) => { b.armor[p.slot] = p.id; });
    update();
  });
  // desfazer o último ponto colocado
  $('#seqUndo').addEventListener('click', () => {
    const last = b.seq.pop();
    if (!last) return;
    const [k, id, lv] = last;
    if (k === 'a') {
      b.att[id] = lv - 1;
      if (b.att[id] <= 1) delete b.att[id];
      const a = attById.get(id);
      a.skills.forEach((s) => s.perks.forEach((p) => {
        while ((b.perk[p.id] || 0) > 0 && p.levels.find((l) => l.lv === b.perk[p.id])?.req?.lv > attLv(id)) b.perk[p.id] -= 1;
        if (!b.perk[p.id]) delete b.perk[p.id];
      }));
    } else {
      b.perk[id] = lv - 1;
      if (!b.perk[id]) delete b.perk[id];
    }
    normalizeSeq();
    update();
  });
  $('#buildName').addEventListener('input', (e) => { b.name = e.target.value.slice(0, 50); update(); });
  $('#buildDescription').addEventListener('input', (e) => { b.desc = e.target.value.slice(0, 2000); autoGrow(e.target); update(); });
  window.addEventListener('resize', () => { if (root.isConnected) autoGrow($('#buildDescription')); });
  $('#buildLevel').addEventListener('input', (e) => { b.lvl = Math.min(300, Math.max(1, Number(e.target.value) || 1)); update(); });
  $('#buildExtra').addEventListener('input', (e) => { b.extra = Math.min(200, Math.max(0, Number(e.target.value) || 0)); update(); });
  $('#gearQuality').addEventListener('change', (e) => { b.q = Number(e.target.value); update(); });
  $('#actionSave').addEventListener('click', () => {
    const saved = readSaved();
    const nm = b.name || t('bm.unnamed');
    const copy = JSON.parse(JSON.stringify({ ...b, name: nm, savedAt: Date.now() })); // savedAt: a mais nova vence na conta
    const i = saved.findIndex((x) => x.name === nm);
    if (i >= 0) saved[i] = copy; else saved.unshift(copy);
    writeSaved(saved.slice(0, 50));
    status.textContent = t(getUser() ? 'bc.accountSaved' : 'bm.savedOk', { name: nm });
    renderSaved();
  });
  // Publicar: salva (o mesmo "Salvar build") e publica na Comunidade; a mesma build salva atualiza a mesma publicação
  $('#actionPublish')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    $('#actionSave').click();
    btn.disabled = true;
    try {
      const ok = await publishBuild(readSaved().find((x) => x.name === (b.name || t('bm.unnamed'))), (msg) => { status.textContent = msg; });
      if (ok) renderSaved();
    } finally {
      btn.disabled = false;
    }
  });
  $('#savedBuilds').addEventListener('change', (e) => {
    const x = readSaved()[Number(e.target.value)];
    if (x) { load(x); status.textContent = ''; }
  });
  $('#savedDelete').addEventListener('click', () => {
    const i = Number($('#savedBuilds').value);
    const saved = readSaved();
    const target = Number.isInteger(i) && $('#savedBuilds').value !== '' ? saved[i] : saved.find((x) => x.name === (b.name || t('bm.unnamed')));
    if (!target) return;
    writeSaved(saved.filter((x) => x !== target && x.name !== target.name));
    status.textContent = t('bm.deleted');
    renderSaved();
  });
  $('#actionNew').addEventListener('click', () => { load(null); status.textContent = ''; });
  // Compartilhar (mensagem pronta para o Discord): se a build está publicada, vai o link da publicação com
  // autor e estrelas; senão, o link da build. O ouvinte de social.js copia (ou usa navigator.share no celular).
  const pubCache = new Map(); // id da publicação -> { author, ratings }
  async function fetchPub(id) {
    if (!id || pubCache.has(id)) return;
    pubCache.set(id, null);
    try {
      const fb = await loadFirebase();
      const snap = await fb.store.getDoc(fb.store.doc(fb.db, COLL.builds, id));
      if (snap.exists()) pubCache.set(id, snap.data());
    } catch (e) { /* sem rede: usa o link da build */ }
  }
  const shareBtn = $('#actionShareBuild');
  shareBtn?.addEventListener('pointerenter', () => fetchPub(pubMap()[b.name || t('bm.unnamed')]));
  shareBtn?.addEventListener('focus', () => fetchPub(pubMap()[b.name || t('bm.unnamed')]));
  shareBtn?.addEventListener('click', (e) => {
    const nm = b.name || t('bm.unnamed');
    const pid = pubMap()[nm];
    const pub = pid ? pubCache.get(pid) : null;
    const url = pid ? `${location.origin}${location.pathname}#comunidade?abrir=${encodeURIComponent(`${COLL.builds}/${pid}`)}`
      : `${location.origin}${location.pathname}#builder-maker?b=${encode(b)}`;
    const tmp = document.createElement('div');
    tmp.innerHTML = shareButton({ title: nm, author: pub?.author || (getUser() ? publicName() : ''), ratings: pub?.ratings || {} }, url);
    const src = tmp.firstElementChild;
    e.currentTarget.dataset.share = src.dataset.share;
    e.currentTarget.dataset.shareUrl = src.dataset.shareUrl;
  });
  $('#actionShare').addEventListener('click', async () => {
    const url = `${location.origin}${location.pathname}#builder-maker?b=${encode(b)}`;
    try { await navigator.clipboard.writeText(url); status.textContent = t('gs.copied'); } catch (e) { status.textContent = url; }
  });
  // exportar/importar arquivo .json (como no Soulmask)
  $('#actionExport').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify({ game: '7dtd', build: b }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${(b.name || 'build').replace(/[^\w\- ]+/g, '').trim() || 'build'}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  $('#actionImport').addEventListener('click', () => $('#buildImportInput').click());
  $('#buildImportInput').addEventListener('change', async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      load(data.build || data);
      status.textContent = t('bm.imported');
    } catch (err) {
      status.textContent = t('bm.importError');
    }
    e.target.value = '';
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && root.isConnected) closePicker(); });
  root.addEventListener('dblclick', (e) => {
    const sl = e.target.closest('[data-slot]');
    const id = sl && currentOf(...sl.dataset.slot.split(':').map((v, i) => (i === 1 && sl.dataset.slot.startsWith('extra') ? Number(v) : v)));
    if (id) { closePicker(); openItemModal(id); }
  });

  // ------------------------------------------------------------ dica decorada (como a dos talentos no Builder da Soulmask)
  // data-tip="item:ID" | "att:ID" | "perk:ID": caixa no estilo do site, aparece rápido perto do elemento, sem sair
  // da tela. Vale para os itens escolhidos, o seletor, os atributos, os perks e a ordem dos pontos; no celular, ao tocar.
  const short = (s, n = 420) => (s.length > n ? `${s.slice(0, n).replace(/\s+\S*$/, '')}…` : s);
  function tipHtml(target) {
    const [kind, id] = (target.dataset.tip || '').split(/:(.*)/s);
    let head = null; let sub = ''; let desc = ''; let extra = '';
    if (kind === 'item') {
      const it = items.get(id);
      if (!it) return '';
      const pc = pieceById.get(id);
      head = it;
      sub = pc ? `${pick(pc.set, 'name')} · ${t('bm.qualityN', { n: b.q })}` : wById.has(id) ? t('bm.qualityN', { n: b.q }) : '';
      desc = pick(it, 'desc') || '';
      const slot = target.dataset.slot;
      const ms = slot ? b.mods[slot] || [] : [];
      if (ms.length) extra += `<p class="talent-tip-excl">${esc(t('bm.mods'))}: ${esc(ms.map(name).join(', '))}</p>`;
      if (target.dataset.tipNote) extra += `<p class="talent-tip-excl">${esc(target.dataset.tipNote)}</p>`;
    } else if (kind === 'att') {
      const a = attById.get(id);
      if (!a) return '';
      const lv = Number(target.dataset.tipLv) || attLv(id);
      head = a;
      sub = t('perks.levelOf', { a: lv, b: 10 });
      const l = (a.levels || []).find((x) => x.lv === lv);
      desc = (lv > 1 && l && pick(l, 'desc')) || pick(a, 'desc') || '';
    } else if (kind === 'perk') {
      const info = perkById.get(id);
      if (!info) return '';
      const r = Number(target.dataset.tipLv) || b.perk[id] || 0;
      const l = info.p.levels.find((x) => x.lv === Math.max(1, r)) || info.p.levels[0];
      head = info.p;
      sub = `${pick(info.a, 'name')} · ${t('perks.levelOf', { a: r, b: info.p.levels.length })}`;
      desc = (l && pick(l, 'desc')) || pick(info.p, 'desc') || '';
      if (l?.req?.lv && r < info.p.levels.length) extra += `<p class="talent-tip-excl">${esc(t('perks.reqShort', { req: `${pick(attById.get(l.req.att), 'name')} ${l.req.lv}` }))}</p>`;
    }
    if (!head) return '';
    return `<div class="talent-tip-head">${head.icon ? `<img src="${esc(head.icon)}" alt="" />` : ''}<div><strong>${esc(pick(head, 'name'))}</strong>${sub ? `<span>${esc(sub)}</span>` : ''}</div></div>
      ${desc ? `<p>${escLines(short(desc))}</p>` : ''}${extra}`;
  }
  document.querySelectorAll('.talent-tip').forEach((n) => n.remove());   // de uma visita anterior à página
  const tip = document.createElement('div');
  tip.className = 'talent-tip';
  tip.setAttribute('role', 'tooltip');
  tip.hidden = true;
  document.body.appendChild(tip);
  let tipTimer = null;
  let tipFor = null;
  function hideTip() {
    clearTimeout(tipTimer);
    tipFor = null;
    tip.hidden = true;
  }
  function placeTip(target) {
    const r = target.getBoundingClientRect();
    const pad = 8;
    tip.style.left = '0px';
    tip.style.top = '0px';
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    let top = r.bottom + pad;                                     // embaixo do elemento...
    if (top + h > window.innerHeight - pad) top = r.top - h - pad; // ...ou em cima, se não couber
    top = Math.max(pad, Math.min(top, window.innerHeight - h - pad));
    let left = r.left + r.width / 2 - w / 2;
    left = Math.max(pad, Math.min(left, window.innerWidth - w - pad));
    tip.style.left = `${Math.round(left)}px`;
    tip.style.top = `${Math.round(top)}px`;
  }
  function showTip(target) {
    if (!target.isConnected) return;
    const html = tipHtml(target);
    if (!html) { hideTip(); return; }
    tip.innerHTML = html;
    tip.hidden = false;
    tipFor = target;
    placeTip(target);
  }
  root.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'touch') return;
    const target = e.target.closest('[data-tip]');
    if (!target || target === tipFor) return;
    clearTimeout(tipTimer);
    tipTimer = setTimeout(() => showTip(target), 60);
  });
  root.addEventListener('pointerout', (e) => {
    const target = e.target.closest('[data-tip]');
    if (target && !target.contains(e.relatedTarget)) hideTip();
  });
  // toque: mostra a dica do que foi tocado (some ao tocar fora ou rolar a página)
  root.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return;
    const target = e.target.closest('[data-tip]');
    if (target) showTip(target); else hideTip();
  });
  window.addEventListener('scroll', () => { if (!tip.hidden) hideTip(); }, true);
  root.addEventListener('click', (e) => { if (!e.target.closest('[data-tip]') || e.pointerType !== 'touch') hideTip(); });
  window.addEventListener('hashchange', hideTip);

  load(b);
}
