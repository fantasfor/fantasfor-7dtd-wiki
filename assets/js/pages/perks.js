// Habilidades: a mesma tela do jogo (lista de atributos/perks à esquerda, níveis à direita), em modo consulta.
import { t } from '../i18n.js';
import { loadData, esc } from '../data.js';
import { mountSkills } from '../skills-ui.js?v=7d-28';

export async function initPerksPage(root, params) {
  const box = root.querySelector('#skills');
  let atts = [];
  try {
    atts = await loadData('perks');
  } catch (e) {
    box.innerHTML = `<div class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</div>`;
    return;
  }
  const ui = mountSkills(box, atts, { mode: 'wiki', tab: params.get('att') });
  // links da busca global e das armas: #habilidades?q=Nome
  if (params.get('q')) {
    const id = ui.find(params.get('q'));
    if (id) ui.select(id);
  }
}
