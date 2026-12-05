import { data, segment } from '../../domain/api.js';
import { session } from '../../domain/session.js';
import { el, link, muted, title, action } from '../components.js';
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

function requestId(request) {
  return request?.id ?? request?.requestId;
}

function operationButton(label, task, go, path, message, className = 'secondary') {
  const button = action(label, async () => {
    button.disabled = true;
    message.textContent = '';
    message.className = 'message profile-action-message';
    try {
      await task();
      go(path);
    } catch (error) {
      button.disabled = false;
      message.className = 'message error profile-action-message';
      message.textContent = error.message;
    }
  }, className);
  return button;
}

function friendshipActions(user, statusResult, requestApi, go, username) {
  const status = statusResult?.status?.toUpperCase();
  const relationship = statusResult?.relationship;
  const id = requestId(relationship);
  const message = el('p', { class: 'message profile-action-message', role: 'status', 'aria-live': 'polite' });
  const path = 'profile?username=' + segment(username);
  let buttons = [];

  if (status === 'NONE') {
    buttons = [operationButton('Agregar amigo', () => requestApi('friends/requests', {
      method: 'POST',
      body: { receiverAuthId: user.authId }
    }), go, path, message)];
  } else if (status === 'PENDING_OUTGOING' && id) {
    buttons = [operationButton('Cancelar solicitud', () => requestApi('friends/requests/' + encodeURIComponent(id), {
      method: 'DELETE'
    }), go, path, message)];
  } else if (status === 'PENDING_INCOMING' && id) {
    buttons = [
      operationButton('Aceptar', () => requestApi('friends/requests/' + encodeURIComponent(id) + '/accept', {
        method: 'PUT'
      }), go, path, message),
      operationButton('Rechazar', () => requestApi('friends/requests/' + encodeURIComponent(id) + '/reject', {
        method: 'PUT'
      }), go, path, message, 'secondary')
    ];
  } else if (status === 'FRIENDS') {
    buttons = [operationButton('Eliminar amistad', () => requestApi('friends/' + encodeURIComponent(user.authId), {
      method: 'DELETE'
    }), go, path, message, 'secondary')];
  }

  if (!buttons.length) return null;
  return el('div', { class: 'profile-actions' }, buttons, message);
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

export async function profile({ get, request, query, go }) {
  const requestedUsername = query.get('username')?.trim();
  const username = requestedUsername || session.user.username;
  const isOwnProfile = username.toLowerCase() === session.user.username.toLowerCase();
  const result = data(await get('auth/users/' + segment(username)));
  const friends = Array.isArray(result.friends) ? result.friends : [];
  const library = Array.isArray(result.library) ? result.library : [];
  const reviews = Array.isArray(result.reviews) ? result.reviews : [];
  const favoriteGames = await loadFavoriteGames(get, library);
  let friendsSummary = null;
  let reviewSummary = null;
  if (result.authId) {
    try {
      friendsSummary = await get('friends/user/' + encodeURIComponent(result.authId) + '/summary');
    } catch {
      friendsSummary = null;
    }
    try {
      reviewSummary = data(await get('reviews/user/' + encodeURIComponent(result.authId) + '/summary'));
    } catch {
      reviewSummary = null;
    }
  }
  let statusResult = null;
  let statusError = null;

  if (!isOwnProfile && result.authId) {
    try {
      statusResult = await request('friends/' + encodeURIComponent(result.authId) + '/status');
    } catch (error) {
      statusError = error;
    }
  }

  const friendsCount = friendsSummary?.friendsCount ?? result.friendsSummary?.friendsCount ??
    result.friendsPagination?.total ?? friends.length;
  const favoritesCount = result.libraryPagination?.total ?? library.length;
  const reviewsCount = reviewSummary?.reviewsCount ?? result.reviewsSummary?.reviewsCount ??
    result.reviewsPagination?.total ?? reviews.length;
  const likesCount = reviewSummary?.totalLikesReceived ?? result.reviewsSummary?.totalLikesReceived ?? 0;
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
      !isOwnProfile && (statusError ? muted('No se pudo consultar el estado de la amistad.') :
        friendshipActions(user, statusResult, request, go, username)),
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
      muted('Todavía no has publicado reseñas.')));
}
