// Páginas de mecânicas: Eletricidade e armadilhas (#eletricidade), Agricultura (#agricultura),
// Clima e temperatura (#clima) e Veículos (#veiculos).
// Números: assets/data/mechanics.json (tools/build_mechanics.py, arquivos do jogo); nomes, ícones e descrições
// dos itens: items.json; receitas das sementes: recipes.json. Os textos de explicação ficam aqui (PT/EN).
import { getLang, pick } from '../i18n.js';
import { loadData, loadIndex, esc, escLines, fmtNum, ingredientChip, openItemModal } from '../data.js';
import { bindInfoTip, itemTip } from '../info-tip.js';

const S = {
  pt: {
    tipTag: 'Dica', tipsT: 'Dicas', thItem: 'Item', more: 'Mostrar mais',
    // eletricidade
    p_sub: 'Como ligar a base na energia: de onde vem a energia, quanto cada aparelho gasta e o dano das armadilhas, com os números dos arquivos do jogo.',
    p_howT: 'Como funciona',
    p_how1: 'A energia sai de uma fonte (banco de geradores, banco de baterias ou banco de painéis solares) e chega aos aparelhos por fios. Para puxar um fio, segure o Alicate, olhe para a fonte, aperte o botão de usar e depois olhe para o aparelho.',
    p_how2: 'Cada fonte só produz energia com as peças certas dentro dela: motores no gerador, baterias de carro no banco de baterias e células solares no painel. Quanto mais peças, mais energia.',
    p_how3: 'A soma do que os aparelhos ligados gastam não pode passar do que a fonte produz. Se passar, a fonte desliga a linha.',
    p_how4: 'Interruptores, placas de acionamento, sensores de movimento, fios de disparo e transmissores com cronômetro servem para ligar e desligar o que vem depois deles na linha.',
    p_srcT: 'Fontes de energia', p_perSlot: 'Por peça: {n} W', p_max: 'Máximo do aparelho: {n} W', p_fuel: 'Tanque: {n} de gasolina', p_slot: 'Peça usada',
    p_srcNote: 'O gerador gasta gasolina enquanto está ligado. O painel solar só gera de dia. O banco de baterias guarda energia e pode ser carregado por um gerador ou painel ligado a ele.',
    p_useT: 'Quanto cada aparelho gasta', thDevice: 'Aparelho', thPower: 'Energia (W)',
    p_trapT: 'Armadilhas', thDmg: 'Dano', thMore: 'Detalhes', p_ammo: 'Munição: {a}', p_range: 'Alcance: {n} m', p_burst: 'Rajada de {n} tiros', p_hp: 'Vida: {n}', p_shock: 'Atordoa (choque)', p_noPower: 'Não usa energia',
    p_trapNote: 'Cerca elétrica e armadilha de lâmina se desgastam ao acertar e precisam de conserto. Torreta e armadilha de dardos gastam munição da própria caixa delas.',
    p_tips: [
      'Para a Lua de Sangue, o <a href="#construcao?tab=horda">Planejador contra horda</a> sugere armadilhas para o seu gamestage.',
      'As receitas de aparelhos e armadilhas são liberadas lendo as revistas de eletricista e de armadilhas: veja em <a href="#livros-revistas?tipo=revistas">Livros e revistas</a>.',
      'Coloque um interruptor logo depois da fonte: assim você desliga tudo de uma vez para economizar gasolina.',
    ],
    // agricultura
    f_sub: 'Como plantar e colher: o canteiro, quanto tempo cada planta leva, quanto rende e o que aumenta a colheita, com os números dos arquivos do jogo.',
    f_howT: 'Como funciona',
    f_how1: 'Sementes só crescem num canteiro (bloco de terra fértil). Plante a semente em cima do canteiro e espere: cada planta passa por {n} fases até ficar pronta para colher.',
    f_how2: 'Cada fase leva {m} minutos de jogo ligado (tempo real). Do plantio à colheita são cerca de {t} minutos, ou seja, mais ou menos {d} dias do jogo com a duração de dia padrão (60 minutos).',
    f_how3: 'Na colheita você ganha a comida ou o material, mas não a semente de volta. Faça novas sementes com parte da colheita (a receita aparece em cada linha da tabela).',
    f_growT: 'Crescimento', f_stages: 'Fases', f_min: 'Minutos por fase', f_total: 'Minutos até colher',
    f_perkT: 'O que aumenta a colheita', f_perkBase: 'Sem bônus: {n} por planta',
    f_perkR: '{perk} nível {r}: {n} por planta{extra}', f_perkExtra: ' + 50% de chance de mais 1',
    f_farmer: '{name}: chance de mais 1 colheita e mais 1 semente. Por qualidade: {list}.',
    f_tblT: 'Plantas', thSeed: 'Semente', thHarvest: 'Colheita', thRecipe: 'Receita da semente', thYield: 'Por planta (sem bônus / nível 3)',
    f_tips: [
      'Um canteiro grande perto da base dá comida e materiais o tempo todo: café, milho, batata e mirtilo vão para a <a href="#cozinha">Cozinha</a>.',
      'Algodão, crisântemo, solidago e babosa viram remédios e roupas: veja os usos em <a href="#itens">Itens e Receitas</a>.',
      'As receitas das sementes são liberadas lendo revistas de sementes: veja em <a href="#livros-revistas?tipo=revistas">Livros e revistas</a>.',
    ],
    // clima
    w_sub: 'O tempo de cada bioma (chuva, neblina, neve), as temperaturas, as tempestades e o que o calor e o frio fazem com você, com os números dos arquivos do jogo.',
    w_bioT: 'Clima por bioma', w_chance: 'Chance de cada tempo', w_temp: '{a} a {b} °F ({c} a {d} °C)',
    w_storm: 'Tempestade', w_stormEvery: 'Vem a cada {a} a {b} horas do jogo e dura cerca de {d} h.', w_stormNone: 'Tempestades só de chuva e vento, sem dano.',
    w_stormTxt: 'Durante a tempestade fique abrigado (dentro de uma construção). Ao ar livre, a vida cai sem parar.',
    w_lootStage: 'Loot stage: nível × {m} + {b}',
    weather: { default: 'Tempo normal', fog: 'Neblina', rainlight: 'Chuva fraca', rainheavy: 'Chuva forte', snowlight: 'Neve fraca', snowheavy: 'Neve forte', cold: 'Frio', hot: 'Calor' },
    w_tempT: 'Temperatura do corpo',
    w_tempTxt: 'O jogo calcula a temperatura do seu corpo pelo clima, pelo bioma, pela roupa e por estar molhado. Saindo da faixa confortável você recebe um destes efeitos:',
    w_when: { GT: 'acima de {v} °F', GTE: 'a partir de {v} °F', LT: 'abaixo de {v} °F', LTE: 'até {v} °F' },
    eff: { WalkSpeed: 'Andar', RunSpeed: 'Correr', ReloadSpeedMultiplier: 'Recarregar', JumpStrength: 'Pulo', FoodChangeOT: 'Fome com o tempo', WaterLossPerStaminaPointGained: 'Sede ao recuperar fôlego', FoodLossPerStaminaPointGained: 'Fome ao recuperar fôlego' },
    w_tips: [
      'Roupas e armaduras protegem do frio e do calor: compare as peças em <a href="#armaduras">Armaduras</a>.',
      'Comidas e remédios que protegem das tempestades e do clima estão em <a href="#alimentos">Comidas e remédios</a>.',
      'Biomas mais difíceis dão loot stage maior: veja a conta em <a href="#horda">Horda / Lua de Sangue</a>.',
    ],
    // veículos
    v_sub: 'Todos os veículos: velocidade, combustível, autonomia, assentos, bagageiro, vida e encaixes de mod, com os números dos arquivos do jogo.',
    v_howT: 'Como funciona',
    v_how1: 'Os veículos são montados na bancada com peças (chassi, guidão ou acessórios, rodas e motor). Clique no nome do veículo para ver a receita completa.',
    v_how2: 'Todos, menos a bicicleta, andam com gasolina. Para abastecer, segure a lata de gasolina e use no veículo, ou coloque gasolina pelo menu dele.',
    v_how3: 'Veículos levam dano em batidas e de zumbis. Conserte com kit de reparo pelo menu do veículo. Se a vida acabar, ele quebra e solta parte das peças.',
    thVehicle: 'Veículo', thSpeed: 'Velocidade', thTurbo: 'Com turbo', thFuel: 'Tanque', thRange: 'Autonomia', thSeats: 'Assentos', thStorage: 'Bagageiro', thHp: 'Vida', thMods: 'Mods',
    kmh: '{n} km/h', km: '≈ {n} km', slots: '{n} espaços', none: '—',
    v_modsT: 'Mods de veículo',
    v_tips: [
      'O girocóptero voa por cima de morros, rios e zumbis e tem a maior velocidade com turbo: ótimo para cruzar o mapa.',
      'O caminhão 4x4 tem o maior bagageiro e leva até 6 pessoas: bom para buscar materiais em grupo.',
      'As receitas dos veículos são liberadas lendo as revistas de veículos: veja em <a href="#livros-revistas?tipo=revistas">Livros e revistas</a>.',
    ],
  },
  en: {
    tipTag: 'Tip', tipsT: 'Tips', thItem: 'Item', more: 'Show more',
    p_sub: 'How to power your base: where power comes from, how much each device uses and trap damage, with numbers from the game files.',
    p_howT: 'How it works',
    p_how1: 'Power comes out of a source (generator bank, battery bank or solar bank) and reaches devices through wires. To run a wire, hold the Wire Tool, look at the source, press use and then look at the device.',
    p_how2: 'Each source only makes power with the right parts inside it: engines in the generator, car batteries in the battery bank and solar cells in the solar bank. More parts, more power.',
    p_how3: 'What the connected devices use together cannot go over what the source makes. If it does, the source shuts the line down.',
    p_how4: 'Switches, trigger plates, motion sensors, tripwires and timer relays turn on and off whatever comes after them on the line.',
    p_srcT: 'Power sources', p_perSlot: 'Per part: {n} W', p_max: 'Device max: {n} W', p_fuel: 'Tank: {n} gas', p_slot: 'Part used',
    p_srcNote: 'The generator burns gas while it is on. The solar bank only works in daylight. The battery bank stores power and can be charged by a generator or solar bank wired to it.',
    p_useT: 'How much each device uses', thDevice: 'Device', thPower: 'Power (W)',
    p_trapT: 'Traps', thDmg: 'Damage', thMore: 'Details', p_ammo: 'Ammo: {a}', p_range: 'Range: {n} m', p_burst: 'Burst of {n} shots', p_hp: 'Health: {n}', p_shock: 'Stuns (shock)', p_noPower: 'Needs no power',
    p_trapNote: 'Electric fences and blade traps wear out when they hit and need repairs. Turrets and dart traps use ammo from their own box.',
    p_tips: [
      'For the Blood Moon, the <a href="#construcao?tab=horda">Horde planner</a> suggests traps for your game stage.',
      'Device and trap recipes are unlocked by reading electrician and trap magazines: see <a href="#livros-revistas?tipo=revistas">Books & Magazines</a>.',
      'Put a switch right after the source: you can turn everything off at once to save gas.',
    ],
    f_sub: 'How to plant and harvest: farm plots, how long each crop takes, how much it gives and what raises the harvest, with numbers from the game files.',
    f_howT: 'How it works',
    f_how1: 'Seeds only grow on a farm plot (a fertile dirt block). Plant the seed on top of it and wait: each crop goes through {n} stages until it is ready.',
    f_how2: 'Each stage takes {m} minutes of play (real time). From planting to harvest it is about {t} minutes, roughly {d} in-game days with the default day length (60 minutes).',
    f_how3: 'Harvesting gives you the food or material, but not the seed back. Craft new seeds from part of the harvest (the recipe is on each row of the table).',
    f_growT: 'Growth', f_stages: 'Stages', f_min: 'Minutes per stage', f_total: 'Minutes to harvest',
    f_perkT: 'What raises the harvest', f_perkBase: 'No bonus: {n} per crop',
    f_perkR: '{perk} rank {r}: {n} per crop{extra}', f_perkExtra: ' + 50% chance of 1 more',
    f_farmer: '{name}: chance of 1 more crop and 1 more seed. By quality: {list}.',
    f_tblT: 'Crops', thSeed: 'Seed', thHarvest: 'Harvest', thRecipe: 'Seed recipe', thYield: 'Per crop (no bonus / rank 3)',
    f_tips: [
      'A big farm near your base gives food and materials all the time: coffee, corn, potato and blueberries go to <a href="#cozinha">Cooking</a>.',
      'Cotton, chrysanthemum, goldenrod and aloe become medicine and clothing: see the uses in <a href="#itens">Items & Recipes</a>.',
      'Seed recipes are unlocked by reading seed magazines: see <a href="#livros-revistas?tipo=revistas">Books & Magazines</a>.',
    ],
    w_sub: 'The weather of each biome (rain, fog, snow), temperatures, storms and what heat and cold do to you, with numbers from the game files.',
    w_bioT: 'Weather by biome', w_chance: 'Chance of each weather', w_temp: '{a} to {b} °F ({c} to {d} °C)',
    w_storm: 'Storm', w_stormEvery: 'Comes every {a} to {b} in-game hours and lasts about {d} h.', w_stormNone: 'Only rain and wind storms, no damage.',
    w_stormTxt: 'During a storm stay sheltered (inside a building). Outdoors your health keeps dropping.',
    w_lootStage: 'Loot stage: level × {m} + {b}',
    weather: { default: 'Normal weather', fog: 'Fog', rainlight: 'Light rain', rainheavy: 'Heavy rain', snowlight: 'Light snow', snowheavy: 'Heavy snow', cold: 'Cold', hot: 'Hot' },
    w_tempT: 'Body temperature',
    w_tempTxt: 'The game works out your body temperature from the weather, biome, clothing and being wet. Outside the comfortable range you get one of these effects:',
    w_when: { GT: 'above {v} °F', GTE: 'from {v} °F', LT: 'below {v} °F', LTE: 'up to {v} °F' },
    eff: { WalkSpeed: 'Walk', RunSpeed: 'Run', ReloadSpeedMultiplier: 'Reload', JumpStrength: 'Jump', FoodChangeOT: 'Hunger over time', WaterLossPerStaminaPointGained: 'Thirst when regaining stamina', FoodLossPerStaminaPointGained: 'Hunger when regaining stamina' },
    w_tips: [
      'Clothing and armor protect from cold and heat: compare pieces in <a href="#armaduras">Armor</a>.',
      'Food and medicine that protect from storms and weather are in <a href="#alimentos">Food & Medicine</a>.',
      'Harder biomes give a higher loot stage: see the math in <a href="#horda">Horde / Blood Moon</a>.',
    ],
    v_sub: 'Every vehicle: speed, fuel, range, seats, storage, health and mod slots, with numbers from the game files.',
    v_howT: 'How it works',
    v_how1: 'Vehicles are built at the workbench from parts (chassis, handlebars or accessories, wheels and engine). Click the vehicle name to see the full recipe.',
    v_how2: 'All of them except the bicycle run on gas. To refuel, hold a gas can and use it on the vehicle, or add gas from its menu.',
    v_how3: 'Vehicles take damage from crashes and zombies. Repair them with a repair kit from the vehicle menu. If health runs out it breaks and drops some parts.',
    thVehicle: 'Vehicle', thSpeed: 'Speed', thTurbo: 'With turbo', thFuel: 'Tank', thRange: 'Range', thSeats: 'Seats', thStorage: 'Storage', thHp: 'Health', thMods: 'Mods',
    kmh: '{n} km/h', km: '≈ {n} km', slots: '{n} slots', none: '—',
    v_modsT: 'Vehicle mods',
    v_tips: [
      'The gyrocopter flies over hills, rivers and zombies and has the highest turbo speed: great for crossing the map.',
      'The 4x4 truck has the biggest storage and carries up to 6 people: good for group supply runs.',
      'Vehicle recipes are unlocked by reading vehicle magazines: see <a href="#livros-revistas?tipo=revistas">Books & Magazines</a>.',
    ],
  },
};
function T(key, vars) {
  const d = S[getLang()] || S.pt;
  let s = d[key] ?? S.pt[key] ?? key;
  if (typeof s === 'string' && vars) s = s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
  return s;
}
const fToC = (f) => Math.round(((f - 32) * 5) / 9);
const tips = (list) => `<ul class="hd-tips">${list.map((h) => `<li><span class="hd-tip-tag">${esc(T('tipTag'))}</span> <span>${h}</span></li>`).join('')}</ul>`;
const box = (title, body) => `<section class="hd-box"><h2>${esc(title)}</h2>${body}</section>`;
const table = (head, rows) => `<div class="guide-table-wrap"><table class="guide-table mech-table"><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;

export async function initMechanicsPage(root, params, topic) {
  const body = root.querySelector('#mech-body');
  let mech; let items; let recipes;
  try {
    [mech, items, recipes] = await Promise.all([loadData('mechanics'), loadIndex('items'), topic === 'farm' ? loadData('recipes') : Promise.resolve([])]);
  } catch (e) {
    body.innerHTML = `<div class="items-error">${esc(e.message)}</div>`;
    return;
  }
  const L = (o) => (o ? o[getLang()] || o.pt : '');
  // nome e ícone dos itens que não estão no items.json (ex.: banco solar) vêm do mechanics.json
  const extra = new Map(Object.values(mech.power || {}).flat().filter((x) => x.name).map((x) => [x.id, x]));
  const chip = (id, n) => {
    if (!id) return '';
    if (!items.has(id) && extra.has(id)) return `<span class="ing-chip"><img class="ing-icon" src="assets/img/game/${esc(id.toLowerCase())}.webp" alt="" loading="lazy" /><span class="ing-name">${esc(L(extra.get(id).name))}</span></span>`;
    return ingredientChip(items, id, n).replace('class="ing-chip"', `class="ing-chip" data-tip="item:${esc(id)}"`);
  };
  const nameOf = (id) => pick(items.get(id), 'name') || id;
  const sub = { power: 'p_sub', farm: 'f_sub', weather: 'w_sub', vehicles: 'v_sub' }[topic];
  root.querySelector('#mech-sub').textContent = T(sub);

  let html = '';
  if (topic === 'power') html = renderPower();
  else if (topic === 'farm') html = renderFarm();
  else if (topic === 'weather') html = renderWeather();
  else if (topic === 'vehicles') html = renderVehicles();
  body.innerHTML = html;

  body.addEventListener('click', (e) => {
    const link = e.target.closest('[data-item-link]');
    if (link) { e.preventDefault(); openItemModal(link.dataset.itemLink); }
  });
  bindInfoTip(root, itemTip(items));

  // ---------------------------------------------------------------- eletricidade e armadilhas
  function renderPower() {
    const P = mech.power;
    const src = P.sources.map((s) => {
      const it = items.get(s.id);
      return `<article class="item-card mech-card">
        <h3 class="item-card-title mech-card-head">${chip(s.id)}</h3>
        ${it && pick(it, 'desc') ? `<p class="item-card-description">${escLines(pick(it, 'desc'))}</p>` : ''}
        <ul class="mech-facts">
          ${s.slot ? `<li><span>${esc(T('p_slot'))}:</span> ${chip(s.slot)}</li>` : ''}
          ${s.perSlot ? `<li>${esc(T('p_perSlot', { n: fmtNum(s.perSlot, 0) }))}</li>` : ''}
          ${s.maxFuel ? `<li>${esc(T('p_fuel', { n: fmtNum(s.maxFuel, 0) }))}</li>` : `${s.maxPower ? `<li>${esc(T('p_max', { n: fmtNum(s.maxPower, 0) }))}</li>` : ''}`}
        </ul>
      </article>`;
    }).join('');
    const uses = P.consumers.map((c) => `<tr><td>${chip(c.id)}</td><td>${esc(c.power)}</td></tr>`);
    const traps = P.traps.map((t) => {
      const det = [
        t.ammo ? T('p_ammo', { a: nameOf(t.ammo) }) : '',
        t.range ? T('p_range', { n: t.range }) : '',
        t.burst ? T('p_burst', { n: t.burst }) : '',
        t.buff === 'buffShocked' ? T('p_shock') : '',
        t.hp ? T('p_hp', { n: fmtNum(t.hp, 0) }) : '',
      ].filter(Boolean).join(' · ');
      return `<tr><td>${chip(t.id)}</td><td>${t.power ? esc(t.power) : esc(T('p_noPower'))}</td><td>${t.damage ? esc(fmtNum(t.damage, 0)) : '—'}</td><td>${esc(det)}</td></tr>`;
    });
    return box(T('p_howT'), `<p class="hd-p">${esc(T('p_how1'))}</p><p class="hd-p">${esc(T('p_how2'))}</p><p class="hd-p">${esc(T('p_how3'))}</p><p class="hd-p">${esc(T('p_how4'))}</p>
        <div class="used-in hd-comp">${chip('meleeToolWireTool')}</div>`)
      + box(T('p_srcT'), `<div class="items-grid mech-grid">${src}</div><p class="q-note">${esc(T('p_srcNote'))}</p>`)
      + box(T('p_useT'), table([T('thDevice'), T('thPower')], uses))
      + box(T('p_trapT'), `${table([T('thItem'), T('thPower'), T('thDmg'), T('thMore')], traps)}<p class="q-note">${esc(T('p_trapNote'))}</p>`)
      + box(T('tipsT'), tips(T('p_tips')));
  }

  // ---------------------------------------------------------------- agricultura
  function renderFarm() {
    const F = mech.farm;
    const crops = F.crops;
    const c0 = crops[0] || { stages: 3, growthMinutes: 126 };
    const growStages = Math.max(1, c0.stages - 1);
    const perStage = F.growthRate;
    const total = c0.growthMinutes;
    const recipeOf = (id) => recipes.find((r) => r.item === id);
    const baseCount = (c) => (c.harvest[0]?.cropHarvest?.count) || 0;
    const perkName = L(F.perk?.name) || 'Living off the Land';
    // nível do perk: +100% / +100% / +200% na colheita e, nos níveis 2 e 3, 50% de chance de mais 1
    const PERK = [[1, 1, false], [2, 1, true], [3, 2, true]];
    const ex = baseCount(c0) || 2;
    const perkRows = [`<li>${esc(T('f_perkBase', { n: ex }))}</li>`].concat(PERK.map(([r, mult, extra]) => `<li>${esc(T('f_perkR', { perk: perkName, r, n: ex * (1 + mult), extra: extra ? T('f_perkExtra') : '' }))}</li>`));
    const farmerList = (F.farmerArmor || []).map(([q, p]) => `${q}: ${p}%`).join(', ');
    const rows = crops.map((c) => {
      const h = c.harvest[0];
      const r = recipeOf(c.seed);
      const n = baseCount(c);
      return `<tr><td>${chip(c.seed)}</td><td>${h ? chip(h.id, n) : '—'}</td>
        <td>${r ? `<div class="used-in hd-comp">${r.ing.map((g) => chip(g.ids[0], g.n)).join('')}</div>` : '—'}</td>
        <td>${esc(`${n} / ${n * 3}`)}</td></tr>`;
    });
    return box(T('f_howT'), `<p class="hd-p">${esc(T('f_how1', { n: growStages }))}</p>
        <p class="hd-p">${esc(T('f_how2', { m: perStage, t: total, d: fmtNum(total / 60, 0) }))}</p>
        <p class="hd-p">${esc(T('f_how3'))}</p>
        <div class="hd-facts">
          <div class="hd-fact"><strong>${esc(growStages)}</strong><span>${esc(T('f_stages'))}</span></div>
          <div class="hd-fact"><strong>${esc(perStage)}</strong><span>${esc(T('f_min'))}</span></div>
          <div class="hd-fact is-key"><strong>${esc(total)}</strong><span>${esc(T('f_total'))}</span></div>
        </div>
        <div class="used-in hd-comp">${chip('farmPlotBlockVariantHelper')}</div>`)
      + box(T('f_perkT'), `<ul class="mech-list">${perkRows.join('')}</ul>${farmerList ? `<p class="hd-p">${esc(T('f_farmer', { name: nameOf('armorFarmerOutfit'), list: farmerList }))}</p>` : ''}
        <div class="used-in hd-comp">${chip('armorFarmerOutfit')}</div>`)
      + box(T('f_tblT'), table([T('thSeed'), T('thHarvest'), T('thRecipe'), T('thYield')], rows))
      + box(T('tipsT'), tips(T('f_tips')));
  }

  // ---------------------------------------------------------------- clima e temperatura
  function renderWeather() {
    const W = T('weather');
    const cards = mech.biomes.map((b) => {
      const tot = b.weathers.reduce((a, w) => a + w.prob, 0) || 1;
      const st = b.storm || {};
      return `<article class="item-card mech-card mech-biome mech-bio-${esc(b.id)}">
        <h3 class="item-card-title">${esc(L(b.name))}</h3>
        <span class="item-card-category">${esc(T('w_lootStage', { m: fmtNum(1 + b.lootMod, 1), b: b.lootBonus }))}</span>
        <h4 class="hd-h3">${esc(T('w_chance'))}</h4>
        <ul class="mech-weather">${b.weathers.map((w) => `<li>
          <span class="mech-w-name">${esc(W[w.id] || w.id)}</span>
          <span class="mech-bar" aria-hidden="true"><i style="width:${Math.round((w.prob / tot) * 100)}%"></i></span>
          <b>${esc(Math.round((w.prob / tot) * 100))}%</b>
          ${w.temp ? `<small>${esc(T('w_temp', { a: w.temp[0], b: w.temp[1], c: fToC(w.temp[0]), d: fToC(w.temp[1]) }))}</small>` : ''}
        </li>`).join('')}</ul>
        <h4 class="hd-h3">${esc(b.stormName ? L(b.stormName) : T('w_storm'))}</h4>
        ${st.delay?.length ? `<p class="hd-p">${esc(T('w_stormEvery', { a: st.delay[0], b: st.delay[1], d: fmtNum(st.duration, 1) }))}${st.temp ? ` ${esc(T('w_temp', { a: st.temp[0], b: st.temp[1], c: fToC(st.temp[0]), d: fToC(st.temp[1]) }))}` : ''}</p>` : ''}
        ${b.stormDesc ? `<p class="hd-p mech-storm">${escLines(L(b.stormDesc))}</p>` : `<p class="hd-p">${esc(T('w_stormNone'))}</p>`}
      </article>`;
    }).join('');
    const WHEN = T('w_when');
    const EFF = T('eff');
    const temp = mech.temperature.filter((x) => x.name).map((x) => {
      const when = x.when.map(([op, v]) => (WHEN[op] || '').replace('{v}', v)).filter(Boolean).join(getLang() === 'en' ? ' and ' : ' e ');
      const effs = Object.entries(x.effects).map(([k, v]) => `${EFF[k] || k}: ${v > 0 ? '+' : ''}${fmtNum(v * 100, 0)}%`);
      return `<tr><td><strong>${esc(L(x.name))}</strong>${when ? `<br><small>${esc(when)}</small>` : ''}</td><td>${escLines(L(x.desc))}${effs.length ? `<br><small>${esc(effs.join(' · '))}</small>` : ''}</td></tr>`;
    });
    return box(T('w_bioT'), `<p class="hd-p">${esc(T('w_stormTxt'))}</p><div class="items-grid mech-grid">${cards}</div>`)
      + box(T('w_tempT'), `<p class="hd-p">${esc(T('w_tempTxt'))}</p>${table([T('w_tempT'), getLang() === 'en' ? 'Effect' : 'Efeito'], temp)}`)
      + box(T('tipsT'), tips(T('w_tips')));
  }

  // ---------------------------------------------------------------- veículos
  function renderVehicles() {
    const V = mech.vehicles;
    const kmh = (ms) => (ms ? T('kmh', { n: fmtNum(ms * 3.6, 0) }) : T('none'));
    const rows = V.map((v) => `<tr>
      <td>${chip(v.item)}</td><td>${esc(kmh(v.speed))}</td><td>${esc(kmh(v.turbo))}</td>
      <td>${v.fuel ? esc(fmtNum(v.fuel, 0)) : esc(T('none'))}</td>
      <td>${v.fuel && v.kmPerL ? esc(T('km', { n: fmtNum(v.fuel * v.kmPerL, 0) })) : esc(T('none'))}</td>
      <td>${esc(v.seats)}</td><td>${v.storage ? esc(T('slots', { n: v.storage[0] * v.storage[1] })) : '—'}</td>
      <td>${v.hp ? esc(fmtNum(v.hp, 0)) : '—'}</td><td>${v.modSlots ? esc(v.modSlots) : '—'}</td></tr>`);
    const mods = [...items.values()].filter((x) => /^modVehicle/.test(x.id) && !/Schematic$/.test(x.id));
    return box(T('v_howT'), `<p class="hd-p">${esc(T('v_how1'))}</p><p class="hd-p">${esc(T('v_how2'))}</p><p class="hd-p">${esc(T('v_how3'))}</p>
        <div class="used-in hd-comp">${chip('ammoGasCan')}${chip('resourceRepairKit')}</div>`)
      + box(T('thVehicle'), table([T('thVehicle'), T('thSpeed'), T('thTurbo'), T('thFuel'), T('thRange'), T('thSeats'), T('thStorage'), T('thHp'), T('thMods')], rows))
      + (mods.length ? box(T('v_modsT'), `<div class="used-in hd-comp">${mods.map((m) => chip(m.id)).join('')}</div>`) : '')
      + box(T('tipsT'), tips(T('v_tips')));
  }
}
