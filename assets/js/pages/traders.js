// Comerciantes e missões (assets/data/traders.json, de tools/build_traders.py): onde fica cada comerciante,
// horário, o que vende (grupos do traders.xml com quantidade e estágio), o que compra, reset do estoque,
// e as missões (quests.xml): tipos, tiers, como subir de tier e as recompensas.
import { t, pick, getLang } from '../i18n.js';
import { loadData, esc, escLines, normalize, fmtNum, openItemModal, moreBlock, categoryLabel } from '../data.js';
import { checkBox, mountChecklistBar, bindCheckboxes, passes } from '../checklist.js';

// ------------------------------------------------------------------ textos da página (PT / EN)
const TX = {
  pt: {
    title: 'Comerciantes e missões',
    subtitle: 'Os comerciantes do jogo: onde ficam, horário, o que vendem e compram e quando o estoque renova. E as missões: tipos, tiers, como subir de tier e as recompensas de cada uma.',
    tabTraders: 'Comerciantes',
    tabQuests: 'Missões',
    hours: 'Horário',
    hoursTxt: 'Abre às {a} e fecha às {b} (hora do jogo). Fora disso a porta fica trancada.',
    reset: 'Estoque',
    resetTxt: 'Renova a cada {n} dias. Itens únicos (marcados como "1 de cada") não repetem no mesmo estoque.',
    prices: 'Preços',
    pricesTxt: 'Compra dele: valor do item ×{m}. Itens com qualidade custam de ×{q1} (Q1) a ×{q6} (Q6) desse preço. Venda para ele: ele paga {s}% do valor.',
    barter: '{perk} dá +{a}% a +{b}% nos preços (nível 1 a 5).',
    stage: 'Estágio do comerciante',
    stageTxt: 'Define que itens e qualidades aparecem: nível do jogador × (1 + bônus do tier de missões). O bônus vai de {a}% a {b}% conforme o tier que você tem naquele comerciante.',
    notBuy: 'O que ele não compra',
    notBuyTxt: '{n} itens não podem ser vendidos para comerciantes:',
    search: 'Procurar item: quem vende?',
    allTraders: 'Todos os comerciantes',
    allLists: 'Especialidade e geral',
    special: 'Especialidade',
    general: 'Geral',
    count: '{n} itens à venda',
    none: 'Nenhum item encontrado.',
    location: 'Onde fica',
    near: 'perto de {town} (~{d} m)',
    biome: 'Bioma',
    allBiomes: 'Todos os biomas',
    bioUnknown: 'Bioma: não deu para saber',
    bioAlso: 'parte do terreno em {b}',
    place: 'Local {n}',
    seeMap: 'Ver no mapa',
    nItems: '{a} itens',
    nItemsRange: '{a} a {b} itens',
    unique: '1 de cada',
    fromStage: 'Aparece a partir do estágio {n}',
    stageQ: 'Q{q}: estágio {a}{b}',
    stageAny: 'a partir do estágio {a}',
    quality: 'Qualidade {a} a {b}',
    amount: 'Quantidade: {a}',
    vending: 'Máquinas de venda',
    vendingTxt: 'Ficam em vários lugares do mapa. Só vendem (não compram), estoque renova a cada {n} dia(s) e o preço é valor ×{m}.',
    drinks: 'Bebidas',
    foods: 'Comidas',
    stance: { Like: 'Gosta de você', Neutral: 'Neutro', Dislike: 'Não gosta de você' },
    // missões
    tierHow: 'Como subir de tier',
    tierHowTxt: 'Cada missão concluída dá pontos iguais ao tier dela (tier 3 = 3 pontos). O tier N termina com N × {k} pontos. Os pontos valem para todos os comerciantes.',
    tierCol: 'Tier',
    pointsCol: 'Pontos no tier',
    totalCol: 'Total acumulado',
    rewardChoice: 'Escolha de recompensa',
    rewardChoiceTxt: 'Ao entregar, o jogo mostra algumas opções sorteadas da lista da missão e você escolhe 1. Opções marcadas como "sempre" aparecem sempre.',
    daring: '{perk}: +{a}% a +{b}% de Dukes nas recompensas; no nível 5, escolhe 1 recompensa a mais.',
    tierRewards: 'Ao completar cada tier, você ganha uma missão de recompensa especial para escolher um prêmio maior.',
    allTiers: 'Todos os tiers',
    tierN: 'Tier {n}',
    allKinds: 'Todos os tipos',
    qsearch: 'Buscar missão ou recompensa...',
    qcount: '{n} missões',
    qnone: 'Nenhuma missão encontrada.',
    xp: 'XP',
    options: 'Mostra {n} opções, você escolhe 1',
    optionsList: 'Opções de recompensa',
    always: 'sempre',
    oneOf: 'um destes, sorteado',
    andMore: '{a} e mais {n}',
    tierCompleteOf: 'Prêmio ao completar o tier {n}',
    noPoints: 'Não conta pontos de tier',
    sameBiome: 'No mesmo bioma do comerciante',
    anyBiome: 'Em qualquer bioma',
    infested: 'Infestado: {m}× zumbis',
    givenBy: 'Quem dá',
    kinds: {
      buried_supplies: 'Suprimentos enterrados', clear: 'Limpar', fetch: 'Buscar', fetch_clear: 'Buscar e limpar',
      clear_infested: 'Infestação', restore_power: 'Restaurar energia', nexttrader: 'Ir ao próximo comerciante',
      tiercomplete: 'Prêmio de tier', other: 'Outras'
    }
  },
  en: {
    title: 'Traders and quests',
    subtitle: 'The game traders: where they are, hours, what they sell and buy and when stock resets. And quests: types, tiers, how to tier up and the rewards of each one.',
    tabTraders: 'Traders',
    tabQuests: 'Quests',
    hours: 'Hours',
    hoursTxt: 'Opens at {a} and closes at {b} (game time). Outside these hours the door is locked.',
    reset: 'Stock',
    resetTxt: 'Resets every {n} days. Unique items (marked "1 of each") don\'t repeat in the same stock.',
    prices: 'Prices',
    pricesTxt: 'Buying from them: item value ×{m}. Items with quality cost from ×{q1} (Q1) to ×{q6} (Q6) of that price. Selling to them: they pay {s}% of the value.',
    barter: '{perk} gives +{a}% to +{b}% on prices (level 1 to 5).',
    stage: 'Trader stage',
    stageTxt: 'Sets which items and qualities show up: player level × (1 + quest tier bonus). The bonus goes from {a}% to {b}% depending on your tier with that trader.',
    notBuy: 'What they don\'t buy',
    notBuyTxt: '{n} items can\'t be sold to traders:',
    search: 'Find item: who sells it?',
    allTraders: 'All traders',
    allLists: 'Specialty and general',
    special: 'Specialty',
    general: 'General',
    count: '{n} items for sale',
    none: 'No item found.',
    location: 'Location',
    near: 'near {town} (~{d} m)',
    biome: 'Biome',
    allBiomes: 'All biomes',
    bioUnknown: 'Biome: could not be determined',
    bioAlso: 'part of the ground in {b}',
    place: 'Place {n}',
    seeMap: 'Show on map',
    nItems: '{a} items',
    nItemsRange: '{a} to {b} items',
    unique: '1 of each',
    fromStage: 'Shows up from trader stage {n}',
    stageQ: 'Q{q}: stage {a}{b}',
    stageAny: 'from stage {a}',
    quality: 'Quality {a} to {b}',
    amount: 'Amount: {a}',
    vending: 'Vending machines',
    vendingTxt: 'Found in many places on the map. They only sell (don\'t buy), stock resets every {n} day(s) and the price is value ×{m}.',
    drinks: 'Drinks',
    foods: 'Food',
    stance: { Like: 'Likes you', Neutral: 'Neutral', Dislike: 'Dislikes you' },
    tierHow: 'How to tier up',
    tierHowTxt: 'Each completed quest gives points equal to its tier (tier 3 = 3 points). Tier N is finished with N × {k} points. Points count for every trader.',
    tierCol: 'Tier',
    pointsCol: 'Points in tier',
    totalCol: 'Running total',
    rewardChoice: 'Reward choice',
    rewardChoiceTxt: 'When you turn it in, the game shows some options drawn from the quest list and you pick 1. Options marked "always" always show up.',
    daring: '{perk}: +{a}% to +{b}% Dukes on rewards; at level 5, pick 1 more reward.',
    tierRewards: 'When you finish each tier you get a special reward quest to pick a bigger prize.',
    allTiers: 'All tiers',
    tierN: 'Tier {n}',
    allKinds: 'All types',
    qsearch: 'Search quest or reward...',
    qcount: '{n} quests',
    qnone: 'No quest found.',
    xp: 'XP',
    options: 'Shows {n} options, you pick 1',
    optionsList: 'Reward options',
    always: 'always',
    oneOf: 'one of these, random',
    andMore: '{a} and {n} more',
    tierCompleteOf: 'Prize for finishing tier {n}',
    noPoints: 'Doesn\'t count tier points',
    sameBiome: 'In the trader\'s biome',
    anyBiome: 'In any biome',
    infested: 'Infested: {m}× zombies',
    givenBy: 'Given by',
    kinds: {
      buried_supplies: 'Buried supplies', clear: 'Clear', fetch: 'Fetch', fetch_clear: 'Fetch and clear',
      clear_infested: 'Infested', restore_power: 'Restore power', nexttrader: 'Go to the next trader',
      tiercomplete: 'Tier prize', other: 'Other'
    }
  }
};
const tx = (key, vars) => {
  const L = TX[getLang()] || TX.pt;
  let s = key.split('.').reduce((o, k) => (o == null ? o : o[k]), L);
  if (s == null) s = key.split('.').reduce((o, k) => (o == null ? o : o[k]), TX.pt) ?? key;
  if (vars) s = String(s).replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
  return s;
};

// nome de cada grupo de itens do traders.xml (o jogo não traz nome para eles)
const GROUP_NAMES = {
  ammoSupplies: ['Materiais de munição', 'Ammo supplies'], books: ['Livros', 'Books'], cannedfood: ['Comida enlatada', 'Canned food'],
  commonBooks: ['Livros comuns', 'Common books'], constructionSupplies: ['Materiais de construção', 'Construction supplies'],
  cookingPotsAll: ['Panelas', 'Cooking pots'], cookingPotsQ1: ['Panelas', 'Cooking pots'], decorativeBlocks: ['Blocos decorativos', 'Decorative blocks'],
  drinkSpecialVending: ['Bebidas especiais', 'Special drinks'], drinkVending: ['Bebidas', 'Drinks'], foodCandy: ['Doces', 'Candy'],
  foodSupplies: ['Ingredientes', 'Food supplies'], foodVending: ['Comidas', 'Food'], generalResources: ['Recursos', 'Resources'],
  groupAllAmmo: ['Munição', 'Ammo'], groupArmorHeavy: ['Armaduras pesadas', 'Heavy armor'], groupArmorLight: ['Armaduras leves', 'Light armor'],
  groupArmorMedium: ['Armaduras médias', 'Medium armor'], groupArmorMods: ['Mods de armadura', 'Armor mods'], groupDyeMods: ['Tinturas', 'Dyes'],
  groupFoodAll: ['Comidas', 'Food'], groupMeleeAll: ['Armas brancas', 'Melee weapons'], groupMeleeMods: ['Mods de arma branca', 'Melee mods'],
  groupModsAll: ['Mods', 'Mods'], groupRangedAll: ['Armas de fogo e arcos', 'Ranged weapons'], groupRangedMods: ['Mods de arma à distância', 'Ranged mods'],
  groupVehicles: ['Veículos e peças', 'Vehicles and parts'], medicine: ['Remédios', 'Medicine'], perkBooks: ['Livros de perk', 'Perk books'],
  rareBooks: ['Livros e diagramas raros', 'Rare books and schematics'], rareMedicine: ['Remédios raros', 'Rare medicine'], rareTools: ['Ferramentas raras', 'Rare tools'],
  seeds: ['Sementes', 'Seeds'], skillMagazines: ['Revistas', 'Magazines'], tools: ['Ferramentas', 'Tools'], traderAlways: ['Sempre à venda', 'Always for sale'],
  traderElectrical: ['Elétrica', 'Electrical'], traderGeneral: ['Itens gerais', 'General items'], traderRobotics: ['Robótica', 'Robotics'],
  traderSolarCells: ['Células solares', 'Solar cells'], weaponsGunParts: ['Peças de arma', 'Weapon parts']
};
const groupName = (g) => (GROUP_NAMES[g] ? GROUP_NAMES[g][getLang() === 'en' ? 1 : 0] : g.replace(/^group/, '').replace(/([a-z])([A-Z])/g, '$1 $2'));
const pct = (v) => fmtNum(v * 100, 0);
const FOLD = 24;

export async function initTradersPage(root, params) {
  const $ = (s) => root.querySelector(s);
  let data; let itemList; let meta;
  try {
    [data, itemList, meta] = await Promise.all([loadData('traders'), loadData('items'), loadData('meta')]);
  } catch (e) {
    $('#trdTraders').innerHTML = `<div class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</div>`;
    $('#trdCount').textContent = '';
    return;
  }
  const items = new Map(itemList.map((x) => [x.id, x]));
  (data.extraItems || []).forEach((x) => { if (!items.has(x.id)) items.set(x.id, x); });
  const name = (id) => pick(items.get(id), 'name') || id;
  const icon = (id) => items.get(id)?.icon || '';
  const G = data.globals;

  root.querySelectorAll('[data-tx]').forEach((el) => { el.textContent = tx(el.dataset.tx); });
  [['#trdSearch', 'search'], ['#trdQSearch', 'qsearch']].forEach(([s, k]) => { $(s).placeholder = tx(k); $(s).setAttribute('aria-label', tx(k)); });

  // ------------------------------------------------------------ abas
  function setTab(q) {
    $('#trdTabTraders').setAttribute('aria-selected', String(!q));
    $('#trdTabQuests').setAttribute('aria-selected', String(q));
    $('#trdPanelTraders').hidden = q;
    $('#trdPanelQuests').hidden = !q;
  }
  $('#trdTabTraders').addEventListener('click', () => setTab(false));
  $('#trdTabQuests').addEventListener('click', () => setTab(true));
  if (params.get('tab') === 'missoes') setTab(true);

  // ------------------------------------------------------------ quadradinho de item (ícone + dica)
  const tile = (e, extra = '') => `<button type="button" class="trd-tile" data-item-id="${esc(e.id)}" data-tip="item:${esc(e.id)}"${extra}
      ${e.q ? ` data-q="${esc(e.q.join('-'))}"` : ''}${e.n ? ` data-n="${esc(e.n.join('-'))}"` : ''}${e.stage ? ` data-stage="${esc(e.stage)}"` : ''} aria-label="${esc(name(e.id))}">
      ${icon(e.id) ? `<img src="${esc(icon(e.id))}" alt="" loading="lazy" width="44" height="44" />` : `<span class="trd-tile-txt">${esc(name(e.id).slice(0, 3))}</span>`}
      ${e.n && e.n[1] > 1 ? `<small class="trd-tile-n">×${esc(e.n[0] === e.n[1] ? e.n[0] : `${e.n[0]}-${e.n[1]}`)}</small>` : ''}</button>`;
  const tileGrid = (list) => {
    if (!list.length) return '';
    const shown = list.length > FOLD + 4 ? list.slice(0, FOLD) : list;
    const rest = list.slice(shown.length);
    return `<div class="trd-grid">${shown.map((e) => tile(e)).join('')}</div>${rest.length ? moreBlock(`<div class="trd-grid">${rest.map((e) => tile(e)).join('')}</div>`) : ''}`;
  };
  const nRange = (n) => (!n ? '' : n[0] === n[1] ? tx('nItems', { a: n[0] }) : tx('nItemsRange', { a: n[0], b: n[1] }));

  // ------------------------------------------------------------ regras gerais dos comerciantes
  const t0 = data.traders[0] || {};
  const barter = data.perks?.BarteringBuying?.[0];
  const bVals = (barter?.value || '').split(',').map(Number).filter((x) => !Number.isNaN(x));
  const daring = data.perks?.QuestBonusItemReward?.[0];
  const dVals = (daring?.value || '').split(',').map(Number).filter((x) => !Number.isNaN(x));
  const tm = G.questTierMod || [0];
  const notSell = (data.notSellable || []).map((id) => ({ id }));
  $('#trdRules').innerHTML = `
    <div class="trd-rule"><h2>${esc(tx('hours'))}</h2><p>${esc(tx('hoursTxt', { a: t0.open, b: t0.close }))}</p></div>
    <div class="trd-rule"><h2>${esc(tx('reset'))}</h2><p>${esc(tx('resetTxt', { n: t0.reset }))}</p></div>
    <div class="trd-rule"><h2>${esc(tx('prices'))}</h2><p>${esc(tx('pricesTxt', { m: G.buyMarkup, q1: G.qualityMod?.[0], q6: G.qualityMod?.[1], s: pct(G.sellMarkdown) }))}</p>
      ${barter ? `<p class="trd-note">${esc(tx('barter', { perk: pick(barter, 'name') || barter.perk, a: pct(bVals[0]), b: pct(bVals[bVals.length - 1]) }))}</p>` : ''}</div>
    <div class="trd-rule"><h2>${esc(tx('stage'))}</h2><p>${esc(tx('stageTxt', { a: pct(Math.min(...tm)), b: pct(Math.max(...tm)) }))}</p></div>
    <div class="trd-rule trd-rule-wide"><h2>${esc(tx('notBuy'))}</h2><p>${esc(tx('notBuyTxt', { n: notSell.length }))}</p>${moreBlock(`<div class="trd-grid">${notSell.map((e) => tile(e)).join('')}</div>`)}</div>`;

  // ------------------------------------------------------------ filtros
  $('#trdWho').innerHTML = `<option value="">${esc(tx('allTraders'))}</option>${data.traders.map((tr) => `<option value="${esc(tr.id)}">${esc(pick(tr, 'name'))}</option>`).join('')}<option value="vending">${esc(tx('vending'))}</option>`;
  $('#trdWho').setAttribute('aria-label', tx('allTraders'));
  $('#trdList').innerHTML = `<option value="">${esc(tx('allLists'))}</option><option value="0">${esc(tx('special'))}</option><option value="1">${esc(tx('general'))}</option>`;
  $('#trdList').setAttribute('aria-label', tx('allLists'));
  const BIOMES = data.biomes || {};
  const placesOf = (tr) => tr.places || (tr.map ? [tr.map] : []);
  const usedBio = Object.keys(BIOMES).filter((k) => data.traders.some((tr) => placesOf(tr).some((p) => p.bio === k)));
  const bioName = (k) => (getLang() === 'en' ? BIOMES[k]?.en : BIOMES[k]?.pt) || k;
  $('#trdBio').innerHTML = `<option value="">${esc(tx('allBiomes'))}</option>${usedBio.map((k) => `<option value="${k}">${esc(bioName(k))}</option>`).join('')}`;
  $('#trdBio').setAttribute('aria-label', tx('biome'));
  const bioBadge = (p) => (p.bio
    ? `<span class="trd-bio trd-bio-${p.bio}">${esc(bioName(p.bio))}</span>${p.bioAlso ? ` <span class="trd-bio-also">(${esc(tx('bioAlso', { b: p.bioAlso.map(bioName).join(', ') }))})</span>` : ''}`
    : `<span class="trd-bio trd-bio-none">${esc(tx('bioUnknown'))}</span>`);
  if (params.get('b')) $('#trdBio').value = params.get('b');
  if (params.get('q')) $('#trdSearch').value = params.get('q');
  if (params.get('t')) $('#trdWho').value = params.get('t');

  const entryItems = (e) => (e.group ? data.groups[e.group] || [] : [{ id: e.item, stage: e.stage }]);
  const itemMatch = (q) => (e) => !q || normalize(`${items.get(e.id)?.name_pt || ''} ${items.get(e.id)?.name_en || ''}`).includes(q);
  const coord = (x, z) => (getLang() === 'en'
    ? `${Math.abs(x)} ${x < 0 ? 'W' : 'E'}, ${Math.abs(z)} ${z < 0 ? 'S' : 'N'}`
    : `${Math.abs(x)} ${x < 0 ? 'O' : 'L'}, ${Math.abs(z)} ${z < 0 ? 'S' : 'N'}`);

  function stockHtml(stock, q, only, ids = new Set()) {
    let total = 0;
    const html = stock.map((list, li) => {
      if (only !== '' && String(li) !== only) return '';
      const rows = list.map((e) => {
        const its = entryItems(e).filter(itemMatch(q));
        if (!its.length) return '';
        total += its.length;
        its.forEach((x) => ids.add(x.id));
        const label = e.group ? groupName(e.group) : name(e.item);
        return `<div class="trd-entry"><div class="trd-entry-head"><strong>${esc(label)}</strong>
          <span>${esc(nRange(e.n))}${e.unique ? ` · ${esc(tx('unique'))}` : ''}</span></div>${tileGrid(its)}</div>`;
      }).join('');
      if (!rows) return '';
      const title = stock.length > 1 ? (li === 0 ? tx('special') : tx('general')) : '';
      return `${title ? `<h3 class="trd-sub">${esc(title)}</h3>` : ''}${rows}`;
    }).join('');
    return { html, total };
  }

  function renderTraders() {
    const q = normalize($('#trdSearch').value.trim());
    const who = $('#trdWho').value;
    const only = $('#trdList').value;
    const bio = $('#trdBio').value;
    const ids = new Set();
    const cards = data.traders.filter((tr) => (!who || who === tr.id) && (!bio || placesOf(tr).some((p) => p.bio === bio)) && passes('traders', tr.id, ck.filter())).map((tr) => {
      const s = stockHtml(tr.stock, q, only, ids);
      if (q && !s.total) return '';
      const m = tr.map;
      const pls = placesOf(tr);
      const where = pls.length
        ? pls.map((p, i) => `<span class="trd-place">${pls.length > 1 ? `<strong>${esc(tx('place', { n: i + 1 }))}:</strong> ` : `<strong>${esc(tx('location'))}:</strong> `}${bioBadge(p)} ${esc(coord(p.x, p.z))}${p.town ? ` · ${esc(tx('near', { town: p.town, d: p.townDist }))}` : ''}</span>`).join('')
        : `<span class="trd-place"><span class="trd-bio trd-bio-none">${esc(tx('bioUnknown'))}</span></span>`;
      return `<article class="trd-card">
        <header class="trd-card-head">
          <img src="assets/img/ui/map_trader.webp" alt="" width="40" height="40" />
          <div><h2>${esc(pick(tr, 'name'))}</h2>${m && m.name !== pick(tr, 'name') ? `<span>${esc(m.name)}</span>` : ''}${checkBox('traders', tr.id)}</div>
          ${m ? `<a class="build-action-btn trd-map-btn" href="#mapa?q=${encodeURIComponent(m.name)}">${esc(tx('seeMap'))}</a>` : ''}
        </header>
        <div class="trd-facts">
          ${where}
          ${tr.open ? `<span><strong>${esc(tx('hours'))}:</strong> ${esc(tr.open)} – ${esc(tr.close)}</span>` : ''}
          ${tr.reset ? `<span><strong>${esc(tx('reset'))}:</strong> ${esc(tx('resetTxt', { n: tr.reset }).split('.')[0])}</span>` : ''}
          ${tr.stance ? `<span>${esc(tx(`stance.${tr.stance}`))}</span>` : ''}
        </div>
        ${s.html || `<p class="trd-empty">${esc(tx('none'))}</p>`}
      </article>`;
    }).join('');
    let vend = '';
    if ((!who || who === 'vending') && !bio && ck.filter() === 'all') {
      const v0 = data.vending[0] || {};
      const parts = data.vending.map((v) => {
        const s = stockHtml(v.stock, q, '', ids);
        if (!s.total) return '';
        const isDrink = (v.stock[0] || []).some((e) => /drink/i.test(e.group || ''));
        return `<h3 class="trd-sub">${esc(isDrink ? tx('drinks') : tx('foods'))}</h3>${s.html}`;
      }).join('');
      if (parts) {
        vend = `<article class="trd-card"><header class="trd-card-head"><div><h2>${esc(tx('vending'))}</h2></div></header>
          <p class="trd-note">${esc(tx('vendingTxt', { n: v0.reset, m: v0.markup }))}</p>${parts}</article>`;
      }
    }
    $('#trdCount').textContent = tx('count', { n: ids.size });
    $('#trdTraders').innerHTML = cards + vend || `<div class="items-no-results">${esc(tx('none'))}</div>`;
  }
  // checklist: comerciantes que você já achou
  const ck = mountChecklistBar($('#trdCheck'), { groups: [{ kind: 'traders', ids: () => data.traders.map((tr) => tr.id) }], what: 'traders', onChange: () => renderTraders() });
  bindCheckboxes($('#trdTraders'), () => { ck.refresh(); if (ck.filter() !== 'all') renderTraders(); });
  $('#trdSearch').addEventListener('input', renderTraders);
  $('#trdWho').addEventListener('change', renderTraders);
  $('#trdList').addEventListener('change', renderTraders);
  $('#trdBio').addEventListener('change', renderTraders);

  // ------------------------------------------------------------ missões: regras de tier
  $('#trdQuestRules').innerHTML = `
    <div class="trd-rule"><h2>${esc(tx('tierHow'))}</h2><p>${esc(tx('tierHowTxt', { k: G.questsPerTier }))}</p>
      <table class="trd-table"><thead><tr><th>${esc(tx('tierCol'))}</th><th>${esc(tx('pointsCol'))}</th><th>${esc(tx('totalCol'))}</th></tr></thead>
      <tbody>${data.tiers.map((r) => `<tr><td>${esc(r.tier)}</td><td>${esc(r.points)}</td><td>${esc(r.total)}</td></tr>`).join('')}</tbody></table></div>
    <div class="trd-rule"><h2>${esc(tx('rewardChoice'))}</h2><p>${esc(tx('rewardChoiceTxt'))}</p>
      ${daring ? `<p class="trd-note">${esc(tx('daring', { perk: pick(daring, 'name') || daring.perk, a: pct(dVals[0]), b: pct(dVals[dVals.length - 1]) }))}</p>` : ''}
      <p class="trd-note">${esc(tx('tierRewards'))}</p></div>`;

  // quem dá cada missão
  const givers = new Map();
  Object.entries(data.questLists || {}).forEach(([list, ids]) => {
    const tr = data.traders.find((x) => x.questList === list);
    if (tr) ids.forEach((id) => { if (!givers.has(id)) givers.set(id, []); givers.get(id).push(tr); });
  });
  const tierOfPrize = new Map((data.tierRewards || []).map((r) => [r.quest, r.tier - 1]));
  const kinds = [...new Set(data.quests.map((q) => q.kind))];
  const tiers = [...new Set(data.quests.map((q) => q.tier || tierOfPrize.get(q.id)).filter(Boolean))].sort((a, b) => a - b);
  $('#trdQTier').innerHTML = `<option value="">${esc(tx('allTiers'))}</option>${tiers.map((n) => `<option value="${n}">${esc(tx('tierN', { n }))}</option>`).join('')}`;
  $('#trdQTier').setAttribute('aria-label', tx('allTiers'));
  $('#trdQKind').innerHTML = `<option value="">${esc(tx('allKinds'))}</option>${kinds.map((k) => `<option value="${k}">${esc(tx(`kinds.${k}`))}</option>`).join('')}`;
  $('#trdQKind').setAttribute('aria-label', tx('allKinds'));

  const lootItems = (g) => data.lootGroups?.[g] || [];
  const lootLabel = (g) => {
    const its = lootItems(g);
    if (!its.length) return g;
    return its.length === 1 ? name(its[0].id) : tx('andMore', { a: name(its[0].id), n: its.length - 1 });
  };
  const cleanDesc = (s) => String(s || '').replace(/\{[^}]+\}/g, '…');

  function rewardsHtml(q) {
    const base = q.rewards.filter((r) => !r.chosen);
    const chosen = q.rewards.filter((r) => r.chosen);
    const top = base.map((r) => {
      if (r.type === 'Exp') return `<span class="food-val"><small>${esc(tx('xp'))}</small><strong>${esc(fmtNum(r.value, 0))}</strong></span>`;
      if (r.type === 'Item') return `<span class="trd-reward-item">${tile({ id: r.item, n: [r.value, r.value] })}<span>${esc(name(r.item))}</span></span>`;
      return '';
    }).join('');
    // opções iguais (mesmos grupos) aparecem uma vez só
    const seen = new Set();
    const opts = chosen.filter((r) => {
      const k = `${r.type}:${r.item || ''}:${(r.groups || []).join(',')}:${r.fixed ? 1 : 0}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    }).map((r) => {
      if (r.type === 'Item') {
        return `<div class="trd-opt"><div class="trd-entry-head"><strong>${esc(name(r.item))}</strong>${r.fixed ? `<span class="trd-always">${esc(tx('always'))}</span>` : ''}</div>${tileGrid([{ id: r.item, n: [r.value, r.value] }])}</div>`;
      }
      const groups = r.groups || [];
      const its = groups.flatMap(lootItems).filter((e, i, a) => a.findIndex((x) => x.id === e.id) === i);
      return `<div class="trd-opt"><div class="trd-entry-head"><strong>${esc(groups.map(lootLabel).join(' / '))}</strong>
        ${r.fixed ? `<span class="trd-always">${esc(tx('always'))}</span>` : ''}${its.length > 1 ? `<span>${esc(tx('oneOf'))}</span>` : ''}</div>${tileGrid(its)}</div>`;
    }).join('');
    return `${top ? `<div class="food-values trd-top-rewards">${top}</div>` : ''}
      ${q.options ? `<p class="trd-note">${esc(tx('options', { n: q.options }))}</p>` : ''}
      ${opts ? moreBlock(`<h4 class="trd-sub">${esc(tx('optionsList'))}</h4>${opts}`) : ''}`;
  }

  function questCard(q) {
    const prizeTier = tierOfPrize.get(q.id);
    const tags = [
      q.biome === 'SameBiome' ? tx('sameBiome') : q.biome === 'AnyBiome' ? tx('anyBiome') : '',
      q.spawn_multiplier ? tx('infested', { m: fmtNum(q.spawn_multiplier, 1) }) : '',
      q.noTierPoints ? tx('noPoints') : ''
    ].filter(Boolean);
    const gv = givers.get(q.id) || [];
    return `<article class="item-card db-card trd-quest">
      <div class="trd-quest-head">
        <img src="assets/img/ui/${q.kind === 'nexttrader' ? 'map_trader' : 'quest'}.webp" alt="" width="36" height="36" />
        <div><h3 class="item-card-title">${esc(pick(q, 'name') || q.id)}</h3>
        <span class="item-card-category">${esc(tx(`kinds.${q.kind}`))}${q.tier ? ` · ${esc(tx('tierN', { n: q.tier }))}` : prizeTier ? ` · ${esc(tx('tierCompleteOf', { n: prizeTier }))}` : ''}</span></div>
      </div>
      <div class="item-card-body">
        ${pick(q, 'subtitle') && pick(q, 'subtitle') !== pick(q, 'name') ? `<p class="trd-q-sub">${esc(pick(q, 'subtitle'))}</p>` : ''}
        ${pick(q, 'desc') ? `<p class="item-card-description">${escLines(cleanDesc(pick(q, 'desc')))}</p>` : ''}
        ${tags.length ? `<div class="trd-tags">${tags.map((x) => `<span class="bench-chip">${esc(x)}</span>`).join('')}</div>` : ''}
        ${gv.length && gv.length < data.traders.length ? `<p class="trd-note"><strong>${esc(tx('givenBy'))}:</strong> ${gv.map((g) => esc(pick(g, 'name'))).join(', ')}</p>` : ''}
        ${rewardsHtml(q)}
      </div>
    </article>`;
  }

  function renderQuests() {
    const q = normalize($('#trdQSearch').value.trim());
    const tier = Number($('#trdQTier').value) || 0;
    const kind = $('#trdQKind').value;
    const list = data.quests.filter((x) => {
      if (kind && x.kind !== kind) return false;
      if (tier && (x.tier || tierOfPrize.get(x.id)) !== tier) return false;
      if (q) {
        const rewardNames = x.rewards.flatMap((r) => (r.item ? [r.item] : (r.groups || []).flatMap((g) => lootItems(g).map((e) => e.id))))
          .map((id) => `${items.get(id)?.name_pt || ''} ${items.get(id)?.name_en || ''}`).join(' ');
        if (!normalize(`${x.name_pt || ''} ${x.name_en || ''} ${x.subtitle_pt || ''} ${x.subtitle_en || ''} ${tx(`kinds.${x.kind}`)} ${rewardNames}`).includes(q)) return false;
      }
      return true;
    });
    $('#trdQCount').textContent = tx('qcount', { n: list.length });
    $('#trdQuests').innerHTML = list.length ? list.map(questCard).join('') : `<div class="items-no-results">${esc(tx('qnone'))}</div>`;
  }
  $('#trdQSearch').addEventListener('input', renderQuests);
  $('#trdQTier').addEventListener('change', renderQuests);
  $('#trdQKind').addEventListener('change', renderQuests);

  root.addEventListener('click', (e) => {
    const it = e.target.closest('[data-item-id]');
    if (it) { hideTip(); openItemModal(it.dataset.itemId); }
  });

  // ------------------------------------------------------------ dica decorada (a mesma caixa do Builder Maker, .talent-tip)
  const short = (s, n = 300) => (s.length > n ? `${s.slice(0, n).replace(/\s+\S*$/, '')}…` : s);
  function tipHtml(target) {
    const id = (target.dataset.tip || '').replace(/^item:/, '');
    const it = items.get(id);
    if (!it) return '';
    let extra = '';
    const d = target.dataset;
    if (d.q) { const [a, b] = d.q.split('-'); extra += `<p class="talent-tip-excl">${esc(tx('quality', { a, b: b || a }))}</p>`; }
    if (d.n) { const [a, b] = d.n.split('-'); extra += `<p class="talent-tip-excl">${esc(tx('amount', { a: b && b !== a ? `${a}–${b}` : a }))}</p>`; }
    const st = d.stage && data.stageTemplates?.[d.stage];
    if (st?.length) {
      const rows = st.filter((r) => r.q > 0);
      if (rows.length) extra += `<p class="talent-tip-excl">${rows.map((r) => esc(tx('stageQ', { q: r.q, a: r.min, b: r.max ? `–${r.max}` : '+' }))).join('<br>')}</p>`;
      else extra += `<p class="talent-tip-excl">${esc(tx('fromStage', { n: st[0].min }))}</p>`;
    }
    return `<div class="talent-tip-head">${it.icon ? `<img src="${esc(it.icon)}" alt="" />` : ''}<div><strong>${esc(pick(it, 'name'))}</strong>${it.cat ? `<span>${esc(categoryLabel(meta, it.cat))}</span>` : ''}</div></div>
      ${pick(it, 'desc') ? `<p>${escLines(short(pick(it, 'desc')))}</p>` : ''}${extra}`;
  }
  document.querySelectorAll('.talent-tip').forEach((n) => n.remove());
  const tip = document.createElement('div');
  tip.className = 'talent-tip';
  tip.setAttribute('role', 'tooltip');
  tip.hidden = true;
  document.body.appendChild(tip);
  let tipTimer = null;
  let tipFor = null;
  function hideTip() { clearTimeout(tipTimer); tipFor = null; tip.hidden = true; }
  function showTip(target) {
    if (!target.isConnected || !root.isConnected) return;
    const html = tipHtml(target);
    if (!html) { hideTip(); return; }
    tip.innerHTML = html;
    tip.hidden = false;
    tipFor = target;
    const r = target.getBoundingClientRect();
    const pad = 8;
    tip.style.left = '0px'; tip.style.top = '0px';
    const w = tip.offsetWidth; const h = tip.offsetHeight;
    let top = r.bottom + pad;
    if (top + h > window.innerHeight - pad) top = r.top - h - pad;
    top = Math.max(pad, Math.min(top, window.innerHeight - h - pad));
    const left = Math.max(pad, Math.min(r.left + r.width / 2 - w / 2, window.innerWidth - w - pad));
    tip.style.left = `${Math.round(left)}px`;
    tip.style.top = `${Math.round(top)}px`;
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
  // toque: o primeiro toque num ícone mostra a dica; o segundo toque no mesmo ícone abre os detalhes
  root.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return;
    const target = e.target.closest('[data-tip]');
    if (!target) { hideTip(); return; }
    if (target !== tipFor) {
      showTip(target);
      const stop = (ev) => { ev.preventDefault(); ev.stopPropagation(); };
      target.addEventListener('click', stop, { once: true, capture: true });
    }
  });
  window.addEventListener('scroll', () => { if (!tip.hidden) hideTip(); }, { capture: true, passive: true });
  window.addEventListener('hashchange', hideTip);

  renderTraders();
  renderQuests();
}
