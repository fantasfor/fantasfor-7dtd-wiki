// Selo "Dados da versão X" no topo das páginas de dados, com link para as notas de atualização do jogo.
// Ao atualizar os dados da wiki para uma versão nova do jogo, troque só GAME_VERSION abaixo
// (a versão aparece no registro do jogo: %APPDATA%\7DaysToDie\logs\output_log_client_*.txt, linha "INF Version").
import { getLang } from './i18n.js';

export const GAME_VERSION = { label: 'V 3.4.0 (b10)', date: '2026-11-26' };
const NOTES_URL = 'https://store.steampowered.com/news/app/251570';

// páginas que mostram dados tirados dos arquivos do jogo (as de ferramentas pessoais e da comunidade ficam de fora)
const DATA_PAGES = new Set([
  'itens', 'mods', 'bancada', 'armas', 'armaduras', 'alimentos', 'zumbis', 'animais', 'habilidades', 'livros-revistas',
  'bancada-armas', 'construcao', 'cozinha', 'comerciantes', 'recursos', 'sucatear', 'pois', 'comandos', 'horda',
  'eletricidade', 'agricultura', 'clima', 'veiculos'
]);

const TXT = {
  pt: { data: 'Dados da versão {v} do jogo', notes: 'O que mudou no jogo', tip: 'Números tirados dos arquivos do jogo nesta versão. Se o jogo atualizou depois, alguns valores podem ter mudado.' },
  en: { data: 'Data from game version {v}', notes: 'What changed in the game', tip: 'Numbers taken from the game files of this version. If the game updated since, some values may have changed.' },
};

export function addVersionBadge(root, page) {
  if (!root || !DATA_PAGES.has(page) || root.querySelector('.gv-badge')) return;
  const s = TXT[getLang()] || TXT.pt;
  const el = document.createElement('p');
  el.className = 'gv-badge';
  el.innerHTML = `<span class="gv-tag" title="${s.tip.replace(/"/g, '&quot;')}">${s.data.replace('{v}', GAME_VERSION.label)}</span>
    <a href="${NOTES_URL}" target="_blank" rel="noopener noreferrer">${s.notes} ›</a>`;
  const head = root.querySelector('.items-header') || root.querySelector('header') || root.querySelector('h1')?.parentElement;
  if (head) head.appendChild(el); else root.prepend(el);
}
