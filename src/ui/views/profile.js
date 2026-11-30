import { data, segment } from '../../domain/api.js';
import { session } from '../../domain/session.js';
import { el, link, muted, title } from '../components.js';
import { gameCover } from './games.js';

const date = new Intl.DateTimeFormat('es-MX', { dateStyle: 'long', timeZone: 'UTC' });

function formatDate(value) {
  const time = value ? Date.parse(value) : NaN;
  return Number.isFinite(time) ? date.format(time) : null;
}

function initials(user) {
  const value = user.name?.trim() || user.username?.trim() || '?';
  return value.split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
}

function profileAvatar(user, className = 'profile-avatar') {
  return el('div', { class: className, 'aria-hidden': 'true' }, initials(user));
}

function stat(label, value) {
  return el('div', { class: 'profile-stat' },
    el('strong', {}, String(value ?? 0)),
    el('span', {}, label));
}

function section(heading, content) {
  return el('section', { class: 'profile-section' }, el('h2', {}, heading), content);
}

function friendCard(friend) {
  return el('article', { class: 'profile-friend' },
    profileAvatar(friend, 'profile-friend-avatar'),
    el('div', {},
      el('strong', {}, friend.name || 'Usuario'),
      friend.username ? el('p', { class: 'muted' }, '@' + friend.username) :
        el('p', { class: 'muted' }, 'Perfil no disponible')));
}

function favoriteCard(game) {
  return link([gameCover(game), el('h3', {}, game.name || 'Juego ' + game.igdbId)],
    'game?id=' + encodeURIComponent(game.igdbId), 'profile-game-card');
}

function reviewCard(review) {
  return el('article', { class: 'profile-review' },
    el('div', { class: 'profile-review-heading' },
      el('strong', {}, review.title || 'Reseña'),
      review.rating != null && el('span', { class: 'rating' }, Math.round(review.rating) + '/100')),
    review.content && el('p', {}, review.content),
    formatDate(review.created_at || review.createdAt) &&
      el('small', { class: 'muted' }, formatDate(review.created_at || review.createdAt)));
}

async function loadFriendProfiles(get, friends) {
  const ids = friends.map(friend => friend.friend_auth_id || friend.friendAuthId).filter(Boolean);
  return (await Promise.all(ids.map(async authId => {
    try {
      const result = data(await get('auth/users/' + segment(authId) + '/profile'));
      return result;
    } catch {
      return { authId };
    }
  }))).filter(Boolean);
}

async function loadFavoriteGames(get, library) {
  const ids = library.map(favorite => favorite.igdb_id || favorite.igdbId).filter(Boolean);
  return (await Promise.all(ids.map(async igdbId => {
    try {
      return await get('games/' + encodeURIComponent(igdbId));
    } catch {
      return null;
    }
  }))).filter(Boolean);
}

export async function profile({ get, query }) {
  const requestedUsername = query.get('username')?.trim();
  const username = requestedUsername || session.user.username;
  const isOwnProfile = username.toLowerCase() === session.user.username.toLowerCase();
  const result = data(await get('auth/users/' + segment(username)));
  const friends = Array.isArray(result.friends) ? result.friends : [];
  const library = Array.isArray(result.library) ? result.library : [];
  const reviews = Array.isArray(result.reviews) ? result.reviews : [];
  const [friendProfiles, favoriteGames] = await Promise.all([
    loadFriendProfiles(get, friends),
    loadFavoriteGames(get, library)
  ]);
  const friendsCount = result.friendsSummary?.friendsCount ?? result.friendsPagination?.total ?? friends.length;
  const favoritesCount = result.libraryPagination?.total ?? library.length;
  const reviewsCount = result.reviewsSummary?.reviewsCount ?? result.reviewsPagination?.total ?? reviews.length;
  const likesCount = result.reviewsSummary?.totalLikesReceived ?? 0;
  const user = { ...session.user, ...result };

  return el('article', { class: 'profile-page' },
    link(isOwnProfile ? 'Volver al catálogo' : 'Volver a la búsqueda',
      isOwnProfile ? 'home' : 'home?q=' + segment(username)),
    el('section', { class: 'profile-header panel' },
      profileAvatar(user),
      el('div', { class: 'profile-identity' },
        title(user.name || (isOwnProfile ? 'Mi perfil' : 'Perfil de usuario')),
        el('p', { class: 'muted' }, '@' + user.username),
        el('p', { class: 'profile-bio' }, 'Perfil de jugador en GameTracker'),
        formatDate(user.createdAt) && el('small', { class: 'muted' }, 'Miembro desde ' + formatDate(user.createdAt))),
      el('div', { class: 'profile-stats' },
        stat('Amistades', friendsCount),
        stat('Favoritos', favoritesCount),
        stat('Reseñas', reviewsCount),
        stat('Me gusta', likesCount))),
    section('Favoritos', favoriteGames.length ?
      el('div', { class: 'profile-games' }, favoriteGames.map(favoriteCard)) :
      muted('Todavía no tienes juegos favoritos.')),
    section('Reseñas', reviews.length ?
      el('div', { class: 'profile-reviews' }, reviews.map(reviewCard)) :
      muted('Todavía no has publicado reseñas.')),
    section('Amistades', friendProfiles.length ?
      el('div', { class: 'profile-friends' }, friendProfiles.map(friendCard)) :
      muted('Todavía no tienes amistades aceptadas.')));
}
