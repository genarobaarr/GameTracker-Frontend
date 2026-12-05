import { data, segment } from '../../domain/api.js?v=8';
import { session } from '../../domain/session.js';
import { el, link, muted, title, action } from '../components.js';
import { gameCover } from './games.js';
import { isAllowedProfileImage, loadProtectedImage, profileImagePath } from '../profile-image.js';

const date = new Intl.DateTimeFormat('es-MX', { dateStyle: 'long', timeZone: 'UTC' });

function formatDate(value) {
  const time = value ? Date.parse(value) : NaN;
  return Number.isFinite(time) ? date.format(time) : null;
}

function initials(user) {
  const value = user.name?.trim() || user.username?.trim() || '?';
  return value.split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
}

async function loadProfileImage(user) {
  return loadProtectedImage(profileImagePath(user));
}

function profileAvatar(user, className = 'profile-avatar', imageUrl) {
  const avatar = el('div', { class: className, 'aria-hidden': 'true' }, initials(user));
  if (imageUrl) {
    avatar.prepend(el('img', { src: imageUrl, alt: '', onerror: event => event.currentTarget.remove() }));
  }
  return avatar;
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

function profilePhotoForm(request, go) {
  const message = el('p', { class: 'message', role: 'status', 'aria-live': 'polite' });
  const refreshProfile = () => go('profile?updated=' + Date.now());
  const input = el('input', { name: 'image', type: 'file', accept: 'image/jpeg,image/png', required: true });
  const submit = el('button', { type: 'submit' }, 'Actualizar fotografía');
  const remove = action('Eliminar fotografía', async () => {
    remove.disabled = true;
    try {
      await request('auth/me/profile-image', { method: 'DELETE' });
      refreshProfile();
    } catch (error) {
      message.className = 'message error';
      message.textContent = error.message;
      remove.disabled = false;
    }
  }, 'secondary');
  return el('form', { class: 'profile-photo-form', onsubmit: async event => {
    event.preventDefault();
    if (submit.disabled) return;
    const values = new FormData(event.currentTarget);
    const file = values.get('image');
    if (typeof File === 'undefined' || !(file instanceof File) || !file.size) {
      message.className = 'message error';
      message.textContent = 'Selecciona una imagen antes de continuar.';
      return;
    }
    if (!isAllowedProfileImage(file)) {
      message.className = 'message error';
      message.textContent = 'La imagen debe estar en formato JPG o PNG.';
      return;
    }
    const body = new FormData();
    body.append('image', file);
    submit.disabled = true;
    remove.disabled = true;
    message.textContent = '';
    message.className = 'message';
    try {
      const result = await request('auth/me/profile', { method: 'PATCH', body });
      if (result.user) session.user = result.user;
      refreshProfile();
    } catch (error) {
      message.className = 'message error';
      message.textContent = error.message;
      submit.disabled = false;
      remove.disabled = false;
    }
  } },
    el('label', { class: 'field' }, 'Selecciona una imagen', input),
    el('div', { class: 'actions' }, submit, remove),
    message);
}

function favoriteCard(game) {
  return link([gameCover(game), el('h3', {}, game.name || 'Juego ' + game.igdbId)],
    'game?id=' + encodeURIComponent(game.igdbId), 'profile-game-card');
}

function reviewCard(review) {
  const gameId = review.igdb_id || review.igdbId;
  return el('article', { class: 'profile-review' },
    el('div', { class: 'profile-review-heading' },
      el('strong', {}, review.title || 'Reseña'),
      review.rating != null && el('span', { class: 'rating' }, Math.round(review.rating) + '/5')),
    gameId && link('Ver juego', 'game?id=' + encodeURIComponent(gameId), 'profile-review-game'),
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
      return { igdbId, name: 'Juego ' + igdbId };
    }
  }))).filter(Boolean);
}

async function loadFavorites(get, result, isOwnProfile) {
  const fallback = Array.isArray(result.library) ? result.library : [];
  if (!result.authId) return fallback;

  try {
    const path = isOwnProfile ? 'favorites' :
      'favorites/user/' + encodeURIComponent(result.authId);
    const response = data(await get(path, { page: 1, limit: 50 }));
    return Array.isArray(response) ? response : fallback;
  } catch {
    return fallback;
  }
}

async function loadReviews(get, result) {
  const fallback = Array.isArray(result.reviews) ? result.reviews : [];
  if (!result.authId) return fallback;

  try {
    const response = data(await get('reviews/user/' + encodeURIComponent(result.authId), {
      page: 1,
      limit: 50
    }));
    return Array.isArray(response?.reviews) ? response.reviews : fallback;
  } catch {
    return fallback;
  }
}

export async function profile({ get, request, query, go }) {
  const requestedUsername = query.get('username')?.trim();
  const username = requestedUsername || session.user.username;
  const isOwnProfile = username.toLowerCase() === session.user.username.toLowerCase();
  const result = data(await get('auth/users/' + segment(username)));
  const friends = Array.isArray(result.friends) ? result.friends : [];
  const library = await loadFavorites(get, result, isOwnProfile);
  const reviews = await loadReviews(get, result);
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
  const profileImage = await loadProfileImage(user);

  return el('article', { class: 'profile-page' },
    link(isOwnProfile ? 'Volver al catálogo' : 'Volver a la búsqueda',
      isOwnProfile ? 'home' : 'home?q=' + segment(username)),
    el('section', { class: 'profile-header panel' },
      profileAvatar(user, 'profile-avatar', profileImage),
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
    isOwnProfile && section('Fotografía de perfil', profilePhotoForm(request, go)),
    section('Favoritos', favoriteGames.length ?
      el('div', { class: 'profile-games' }, favoriteGames.map(favoriteCard)) :
      muted('Todavía no tienes juegos favoritos.')),
    section('Reseñas', reviews.length ?
      el('div', { class: 'profile-reviews' }, reviews.map(reviewCard)) :
      muted('Todavía no has publicado reseñas.')));
}
