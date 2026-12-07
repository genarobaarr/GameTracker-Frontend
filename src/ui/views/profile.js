import { accountActions } from './account-actions.js?v=3';
import { data, segment } from '../../domain/api.js?v=8';
import { session } from '../../domain/session.js';
import { el, link, muted, title, action } from '../components.js';
import { gameCover, shelf } from './games.js?v=5';
import { loadProtectedImage, profileImagePath } from '../profile-image.js';
import { reportMenu } from '../report.js?v=3';
import { achievementCard, loadAchievements } from './achievements.js?v=4';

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

function favoriteCard(game) {
  return link([gameCover(game), el('h3', {}, game.name || 'Juego ' + game.igdbId)],
    'game?id=' + encodeURIComponent(game.igdbId), 'profile-game-card');
}

function reviewCard(review, request) {
  const gameId = review.igdb_id || review.igdbId;
  const reviewAuthorId = review.auth_id || review.authId;
  const currentUserId = session.user?.authId || session.user?._id || session.user?.id;
  const owner = Boolean(reviewAuthorId && currentUserId && String(reviewAuthorId) === String(currentUserId));
  const game = review.game && { ...review.game, igdbId: review.game.igdbId || gameId };
  const gamePath = 'game?id=' + encodeURIComponent(gameId);
  return el('article', { class: 'profile-review' },
    game && el('div', { class: 'profile-review-game' },
      link([gameCover(game), el('h3', {}, game.name || 'Juego ' + gameId)], gamePath, 'profile-review-game-link'),
      link('Ver', gamePath, 'profile-review-game-button')),
    el('div', { class: 'profile-review-heading' },
      el('strong', {}, review.title || 'Reseña'),
      el('div', { class: 'game-review-heading-actions' },
        review.rating != null && el('span', { class: 'rating' }, Math.round(review.rating) + '/5'),
        el('span', { class: 'muted' }, (review.likes_count ?? review.likesCount ?? 0) + ' likes'),
        !owner && reportMenu('REVIEW', review.id, request))),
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

async function loadReviews(get, result, sort = 'likes') {
  const fallback = Array.isArray(result.reviews) ? result.reviews : [];
  if (!result.authId) return fallback;

  try {
    const response = data(await get('reviews/user/' + encodeURIComponent(result.authId), {
      page: 1,
      limit: 50,
      sort
    }));
    const reviews = Array.isArray(response?.reviews) ? response.reviews : fallback;
    const enriched = await Promise.all(reviews.map(async review => {
      let enrichedReview = review;
      if (enrichedReview.likes_count == null && enrichedReview.likesCount == null && review.id) {
        try {
          const likesResult = data(await get('reviews/' + encodeURIComponent(review.id) + '/likes'));
          enrichedReview = { ...enrichedReview, likes_count: likesResult?.likesCount ?? likesResult?.likes_count ?? 0 };
        } catch { enrichedReview = { ...enrichedReview, likes_count: 0 }; }
      }
      if (enrichedReview.game?.cover || enrichedReview.game?.name) return enrichedReview;
      const igdbId = enrichedReview.igdb_id || enrichedReview.igdbId;
      if (!igdbId) return enrichedReview;
      try {
        return { ...enrichedReview, game: await get('games/' + encodeURIComponent(igdbId)) };
      } catch {
        return enrichedReview;
      }
    }));
    return enriched.sort((left, right) => {
      if (sort === 'likes') return (right.likes_count ?? right.likesCount ?? 0) - (left.likes_count ?? left.likesCount ?? 0);
      const leftDate = Date.parse(left.created_at || left.createdAt) || 0;
      const rightDate = Date.parse(right.created_at || right.createdAt) || 0;
      return sort === 'oldest' ? leftDate - rightDate : rightDate - leftDate;
    });
  } catch {
    return fallback;
  }
}

export async function profile({ get, request, query, go }) {
  const requestedUsername = query.get('username')?.trim();
  const reviewSort = ['likes', 'recent', 'oldest'].includes(query.get('sort')) ? query.get('sort') : 'likes';
  const username = requestedUsername || session.user.username;
  const isOwnProfile = username.toLowerCase() === session.user.username.toLowerCase();
  const result = data(await get('auth/users/' + segment(username)));
  const friends = Array.isArray(result.friends) ? result.friends : [];
  const library = await loadFavorites(get, result, isOwnProfile);
  const reviews = await loadReviews(get, result, reviewSort);
  const favoriteGames = await loadFavoriteGames(get, library);
  let achievementSummary = null;
  if (result.authId) {
    try { achievementSummary = await loadAchievements(get, result.authId); } catch { achievementSummary = null; }
  }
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
  const unlockedAchievements = achievementSummary?.achievements?.filter(item => item.unlocked) || [];
  const achievementAside = achievementSummary && el('aside', { class: 'profile-achievement-aside panel' },
    el('h2', {}, 'Logros desbloqueados'),
    unlockedAchievements.length ? el('div', { class: 'profile-achievements' }, unlockedAchievements.slice(0, 3).map(achievementCard)) :
      muted('Todavía no hay logros desbloqueados.'),
    link(isOwnProfile ? 'Ver todos mis logros' : 'Ver todos sus logros',
      isOwnProfile ? 'achievements' : 'achievements?user=' + encodeURIComponent(result.authId) + '&name=' + encodeURIComponent(user.name || user.username || username), 'profile-side-link'));
  const favoritesPath = 'profile' + (!isOwnProfile ? '?username=' + segment(username) : '');
  const favoritesSection = query.get('favorites') === 'all' ?
    section('Favoritos', favoriteGames.length ?
      el('div', { class: 'profile-games' }, favoriteGames.map(favoriteCard)) :
      muted('Todavía no tienes juegos favoritos.')) :
    el('section', { class: 'profile-section' },
      shelf('Favoritos', favoriteGames.slice(0, 20)),
      link('Ver todos los favoritos', favoritesPath + (favoritesPath.includes('?') ? '&' : '?') + 'favorites=all', 'profile-side-link'));
  const reviewSortControl = el('label', { class: 'profile-review-sort' }, 'Ordenar reseñas', el('select', {
    'aria-label': 'Ordenar reseñas del perfil',
    onchange: event => {
      const params = new URLSearchParams();
      if (!isOwnProfile) params.set('username', username);
      params.set('sort', event.currentTarget.value);
      go('profile?' + params);
    }
  }, [
    ['likes', 'Más populares'],
    ['recent', 'Más recientes'],
    ['oldest', 'Más antiguas']
  ].map(([value, label]) => el('option', { value, selected: value === reviewSort }, label))));

  return el('article', { class: 'profile-page' },
    link(isOwnProfile ? 'Volver al catálogo' : 'Volver a la búsqueda',
      isOwnProfile ? 'home' : 'home?q=' + segment(username)),
    el('div', { class: 'profile-overview' },
      el('section', { class: 'profile-header panel' },
      profileAvatar(user, 'profile-avatar', profileImage),
      el('div', { class: 'profile-identity' },
        title(user.name || (isOwnProfile ? 'Mi perfil' : 'Perfil de usuario')),
        el('p', { class: 'muted' }, '@' + user.username),
        formatDate(user.createdAt) && el('small', { class: 'muted' }, 'Miembro desde ' + formatDate(user.createdAt))),
      !isOwnProfile && (statusError ? muted('No se pudo consultar el estado de la amistad.') :
        friendshipActions(user, statusResult, request, go, username)),
      !isOwnProfile && (session.user.role === 'ADMIN'
        ? result.role !== 'ADMIN' && el('details', {}, el('summary', {}, 'Moderar cuenta'),
          accountActions(result.authId, username, request, () => go('profile?username=' + segment(username))))
        : reportMenu('USER', result.authId, request)),
      el('div', { class: 'profile-stats' },
        stat('Amistades', friendsCount),
        stat('Favoritos', favoritesCount),
        stat('Reseñas', reviewsCount),
        stat('Me gusta', likesCount))),
      achievementAside),
    favoritesSection,
    el('div', { class: 'profile-review-filter' }, reviewSortControl),
    section('Reseñas', reviews.length ?
      el('div', { class: 'profile-reviews' }, reviews.map(review => reviewCard(review, request))) :
      muted('Todavía no has publicado reseñas.')));
}
