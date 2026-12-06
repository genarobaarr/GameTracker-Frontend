import { data, segment } from '../../domain/api.js';
import { el, link, muted, title } from '../components.js';
import { loadProtectedImage, profileImagePath } from '../profile-image.js';
import { gameCover } from './games.js?v=5';

const PERIODS = [
  ['all', 'Todo el tiempo'],
  ['24h', 'Últimas 24 horas'],
  ['week', 'Esta semana'],
  ['month', 'Este mes']
];

const BOARDS = [
  ['users', 'Usuarios', 'leaderboards/users'],
  ['reviews', 'Reseñas', 'leaderboards/reviews'],
  ['comments', 'Comentarios', 'leaderboards/comments']
];

const periodLabels = new Map(PERIODS);
const boardMap = new Map(BOARDS.map(([key, label, endpoint]) => [key, { key, label, endpoint }]));
const number = new Intl.NumberFormat('es-MX');
const date = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeZone: 'UTC' });

function readFilters(query) {
  const requestedBoard = query.get('board');
  const requestedPeriod = query.get('period');
  return {
    board: boardMap.has(requestedBoard) ? requestedBoard : 'users',
    period: periodLabels.has(requestedPeriod) ? requestedPeriod : 'week'
  };
}

function routeFor(filters) {
  return 'leaderboards?' + new URLSearchParams({
    board: filters.board,
    period: filters.period
  });
}

function filterForm(filters, go) {
  const period = el('select', { name: 'period', id: 'leaderboard-period', onchange: event =>
    go(routeFor({ board: filters.board, period: event.currentTarget.value })) },
    PERIODS.map(([value, label]) => el('option', {
      value,
      selected: value === filters.period
    }, label)));
  return el('form', { class: 'leaderboard-filters', onsubmit: event => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    go(routeFor({ board: filters.board, period: values.period }));
  } },
    el('label', { class: 'field leaderboard-period-field' }, 'Periodo', period));
}

function tabs(filters) {
  return el('nav', { class: 'leaderboard-tabs', 'aria-label': 'Tipo de leaderboard' },
    BOARDS.map(([board, label]) => el('a', {
      href: '#/' + routeFor({ ...filters, board }),
      class: 'leaderboard-tab',
      'aria-current': filters.board === board ? 'page' : undefined
    }, label)));
}

function initials(user) {
  const value = user?.name?.trim() || user?.username?.trim() || '?';
  return value.split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
}

function displayName(user, fallback = 'Usuario') {
  return user?.name || user?.username || fallback;
}

function formatDate(value) {
  const time = value ? Date.parse(value) : NaN;
  return Number.isFinite(time) ? date.format(time) : null;
}

function likes(value) {
  return number.format(Number(value) || 0);
}

async function loadUser(get, cache, authId) {
  if (!authId) return null;
  if (!cache.has(authId)) {
    cache.set(authId, get('auth/users/' + segment(authId) + '/profile')
      .then(result => data(result))
      .catch(() => null));
  }
  return cache.get(authId);
}

function avatar(user) {
  const node = el('div', { class: 'leaderboard-avatar', 'aria-hidden': 'true' }, initials(user));
  if (user?.profileImage) {
    loadProtectedImage(profileImagePath(user)).then(url => {
      if (url) node.prepend(el('img', { src: url, alt: '' }));
    });
  }
  return node;
}

function authorLink(user, fallback) {
  const content = el('span', { class: 'leaderboard-author' }, displayName(user, fallback));
  return user?.username ? link(content, 'profile?username=' + segment(user.username), 'leaderboard-author-link') : content;
}

function rankNode(entry, fallbackRank) {
  return el('span', {
    class: 'leaderboard-rank',
    'aria-label': 'Puesto ' + (entry.rank || fallbackRank)
  }, '#' + (entry.rank || fallbackRank));
}

async function userRow(entry, fallbackRank, get, cache) {
  const user = await loadUser(get, cache, entry.auth_id || entry.authId);
  const card = el('article', { class: 'leaderboard-entry' },
    rankNode(entry, fallbackRank),
    avatar(user),
    el('div', { class: 'leaderboard-entry-copy' },
      authorLink(user, entry.auth_id || 'Usuario'),
      el('span', { class: 'muted' },
        number.format(entry.review_likes || 0) + ' likes en reseñas · ' +
        number.format(entry.comment_likes || 0) + ' en comentarios')),
    el('strong', { class: 'leaderboard-score' }, likes(entry.total_likes)));
  return user?.username ? link(card, 'profile?username=' + segment(user.username), 'leaderboard-entry-link') : card;
}

async function reviewRow(entry, fallbackRank, get, cache) {
  const user = await loadUser(get, cache, entry.auth_id || entry.authId);
  const gameId = entry.igdb_id || entry.igdbId;
  let game = null;
  if (gameId) {
    try { game = await get('games/' + encodeURIComponent(gameId)); } catch { /* keep the review visible without its cover */ }
  }
  const copy = el('div', { class: 'leaderboard-entry-copy' },
    el('strong', {}, entry.title || 'Reseña sin título'),
    authorLink(user, entry.auth_id || 'Usuario'),
    entry.content && el('span', { class: 'leaderboard-excerpt' }, entry.content),
    formatDate(entry.created_at || entry.createdAt) &&
      el('small', { class: 'muted' }, formatDate(entry.created_at || entry.createdAt)),
    gameId && link('Ver juego', 'game?id=' + encodeURIComponent(gameId), 'leaderboard-inline-link'));
  return el('article', { class: 'leaderboard-entry leaderboard-review-entry' },
    rankNode(entry, fallbackRank),
    game ? el('div', { class: 'leaderboard-review-cover' }, gameCover(game)) : el('div', { class: 'leaderboard-entry-icon', 'aria-hidden': 'true' }, 'R'),
    copy,
    el('strong', { class: 'leaderboard-score' }, likes(entry.likes_count)));
}

async function commentRow(entry, fallbackRank, get, cache) {
  const user = await loadUser(get, cache, entry.auth_id || entry.authId);
  let game = null;
  const reviewId = entry.review_id || entry.reviewId;
  if (reviewId) {
    try {
      const reviewResult = await get('reviews/' + encodeURIComponent(reviewId));
      const review = reviewResult?.data || reviewResult;
      const gameId = review?.igdb_id || review?.igdbId;
      if (gameId) game = await get('games/' + encodeURIComponent(gameId));
    } catch { /* keep the comment visible without its cover */ }
  }
  const copy = el('div', { class: 'leaderboard-entry-copy' },
    el('strong', {}, authorLink(user, entry.auth_id || 'Usuario')),
    el('span', { class: 'leaderboard-excerpt' }, entry.content || 'Comentario sin contenido'),
    formatDate(entry.created_at || entry.createdAt) &&
      el('small', { class: 'muted' }, formatDate(entry.created_at || entry.createdAt)),
    entry.review_id && el('small', { class: 'muted' }, 'Reseña #' + entry.review_id));
  return el('article', { class: 'leaderboard-entry leaderboard-comment-entry' },
    rankNode(entry, fallbackRank),
    game ? el('div', { class: 'leaderboard-review-cover' }, gameCover(game)) : avatar(user),
    copy,
    el('strong', { class: 'leaderboard-score' }, likes(entry.likes_count)));
}

async function rowsFor(board, entries, get) {
  const cache = new Map();
  if (board === 'users') return Promise.all(entries.map((entry, index) => userRow(entry, index + 1, get, cache)));
  if (board === 'reviews') return Promise.all(entries.map((entry, index) => reviewRow(entry, index + 1, get, cache)));
  return Promise.all(entries.map((entry, index) => commentRow(entry, index + 1, get, cache)));
}

async function currentUserCard(board, currentUser, get) {
  if (!currentUser) return null;
  const cache = new Map();
  const user = await loadUser(get, cache, currentUser.auth_id || currentUser.authId);
  const score = board === 'users' ? currentUser.total_likes : currentUser.likes_count;
  return el('section', { class: 'leaderboard-current-user' },
    el('h2', {}, 'Tu posición'),
    el('div', { class: 'leaderboard-current-user-card' },
      avatar(user),
      el('div', { class: 'leaderboard-entry-copy' },
        el('strong', {}, displayName(user, 'Tu cuenta')),
        el('span', { class: 'muted' }, 'Puesto #' + currentUser.rank)),
      el('strong', { class: 'leaderboard-score' }, likes(score))));
}

export async function leaderboards({ get, query, go }) {
  const filters = readFilters(query);
  const board = boardMap.get(filters.board);
  const result = data(await get(board.endpoint, { period: filters.period }));
  const entries = Array.isArray(result?.top) ? result.top : [];
  const rows = await rowsFor(filters.board, entries, get);
  const current = await currentUserCard(filters.board, result?.currentUser, get);

  return el('article', { class: 'leaderboards-page' },
    link('Volver al inicio', 'home'),
    title('Marcadores'),
    muted('Rankings calculados por likes de reseñas y comentarios.'),
    tabs(filters),
    filterForm(filters, go),
    el('div', { class: 'leaderboard-heading' },
      el('h2', {}, 'Marcadores de ' + board.label.toLowerCase()),
      el('span', { class: 'muted' }, periodLabels.get(filters.period))),
    rows.length ? el('div', { class: 'leaderboard-list' }, rows) : muted('No hay resultados para este periodo.'),
    current);
}
