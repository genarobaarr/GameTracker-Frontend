import { data, items, segment } from '../../domain/api.js?v=8';
import { session } from '../../domain/session.js';
import { action, el, link, muted } from '../components.js';
import { loadProtectedImage, profileImagePath } from '../profile-image.js';
import { pageNumber, pagination } from '../pagination.js';

export function gameCover(game) {
  const url = game.cover?.url;
  const image = url?.startsWith('https://images.igdb.com/') ?
    el('img', { src: url, alt: '', loading: 'lazy', onerror: event => event.currentTarget.remove() }) : null;
  return el('div', { class: 'cover' }, el('span', { 'aria-hidden': 'true' }, 'GT'), image);
}

function card(game, term) {
  const params = new URLSearchParams({ id: game.igdbId });
  if (term) params.set('from', term);
  const rating = game.totalRating ?? game.rating;
  return link([gameCover(game),
    el('h3', {}, game.name || 'Juego ' + game.igdbId),
    game.reviewsCount != null && el('span', { class: 'muted' }, game.reviewsCount + ' reseñas en GameTracker'),
    rating != null && el('span', { class: 'rating', 'aria-label': Math.round(rating) + ' de 100' }, Math.round(rating) + '/100')], 'game?' + params, 'game-card');
}

export function shelf(heading, games, term) {
  const track = el('div', { class: 'shelf-track', tabindex: 0, 'aria-label': heading }, games.map(game => card(game, term)));
  const scroll = direction => track.scrollBy({ left: direction * track.clientWidth * 0.85, behavior: 'smooth' });
  const previous = action('‹', () => scroll(-1), 'shelf-arrow');
  const next = action('›', () => scroll(1), 'shelf-arrow');
  previous.setAttribute('aria-label', 'Anterior en ' + heading);
  next.setAttribute('aria-label', 'Siguiente en ' + heading);
  return el('section', { class: 'shelf' }, el('h2', {}, heading),
    games.searchFailed ? muted('No se pudo consultar el servicio de juegos.') :
      games.length ? el('div', { class: 'shelf-controls' }, previous, track, next) : muted('No se encontraron juegos.'));
}

function initials(user) {
  const value = user.name?.trim() || user.username?.trim() || '?';
  return value.split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
}

async function userCard(user) {
  const imageUrl = await loadProtectedImage(profileImagePath(user));
  const avatar = el('div', { class: 'user-avatar', 'aria-hidden': 'true' }, initials(user));
  if (imageUrl) avatar.prepend(el('img', { src: imageUrl, alt: '' }));
  const card = el('article', { class: 'user-card' },
    avatar,
    el('div', { class: 'user-card-copy' },
      el('h3', {}, user.name || user.username || 'Usuario'),
      user.username && el('p', { class: 'muted' }, '@' + user.username)));
  return user.username ? link(card, 'profile?username=' + segment(user.username), 'user-card-link') : card;
}

function userResults(heading, users) {
  if (users.searchFailed || !users.length) {
    return el('section', { class: 'user-results' },
      el('h2', {}, heading),
      users.searchFailed ? muted('No se pudo consultar el servicio de usuarios.') : muted('No se encontraron usuarios.'));
  }

  const grid = el('div', { class: 'user-grid' });
  Promise.all(users.map(userCard)).then(cards => grid.replaceChildren(...cards));
  return el('section', { class: 'user-results' }, el('h2', {}, heading), grid);
}

export async function home({ get, query }) {
  const q = query.get('q')?.trim();
  const heading = !session.user.emailVerified &&
    el('div', { class: 'hero' }, link('Verificar correo electrónico', 'verify'));
  if (q) {
    const [usersResult, gamesResult] = await Promise.allSettled([
      get('auth/users/search', { q, limit: 12 }),
      get('games/search', { q, limit: 24 })
    ]);
    const users = usersResult.status === 'fulfilled' ? data(usersResult.value) : Object.assign([], { searchFailed: true });
    const games = gamesResult.status === 'fulfilled' ? items(gamesResult.value) : Object.assign([], { searchFailed: true });
    return [heading, link('Volver al catálogo', 'home'),
      userResults('Usuarios para «' + q + '»', users),
      shelf('Juegos para «' + q + '»', games, q)];
  }
  const [community, featured] = await Promise.allSettled([
    get('reviews/games/popular', { page: pageNumber(query), limit: 20 }),
    get('games/popular', { limit: 24 })
  ]);
  if (community.status === 'rejected') throw community.reason;
  const communityData = data(community.value);
  const communityGames = communityData.games.map(entry => ({
    ...entry.game, igdbId: entry.igdb_id, reviewsCount: entry.reviews_count
  }));
  const popular = featured.status === 'fulfilled' ? items(featured.value) : Object.assign([], { searchFailed: true });
  const rated = popular.filter(game => (game.totalRating ?? game.rating) != null)
    .sort((a, b) => (b.totalRating ?? b.rating) - (a.totalRating ?? a.rating));
  const recent = popular.filter(game => game.firstReleaseDate && new Date(game.firstReleaseDate) <= new Date())
    .sort((a, b) => new Date(b.firstReleaseDate) - new Date(a.firstReleaseDate));
  return [heading, shelf('Más populares en GameTracker', communityGames), pagination(communityData.pagination, 'home'),
    shelf('Juegos destacados', popular), shelf('Mejor puntuados entre los destacados', rated),
    shelf('Lanzamientos recientes entre los destacados', recent)];
}
