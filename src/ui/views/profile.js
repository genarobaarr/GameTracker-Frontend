import { accountActions } from './account-actions.js?v=3';
import { data, segment } from '../../domain/api.js?v=9';
import { session } from '../../domain/session.js';
import { action, confirmDialog, el, link, muted, ratingStars, title } from '../components.js?v=4';
import { gameCover, shelf } from './games.js?v=5';
import { loadProtectedImage, profileImagePath } from '../profile-image.js';
import { reportMenu } from '../report.js?v=3';
import { achievementCard, loadAchievements } from './achievements.js?v=4';
import { pageNumber } from '../pagination.js';

const REVIEWS_PAGE_SIZE = 15;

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

function operationButton(label, task, go, path, message, className = 'secondary', confirmation) {
  const button = action(label, async () => {
    if (confirmation && !await confirmDialog(confirmation)) return;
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
    }), go, path, message, 'secondary', '¿Seguro que quieres cancelar esta solicitud de amistad?')];
  } else if (status === 'PENDING_INCOMING' && id) {
    buttons = [
      operationButton('Aceptar', () => requestApi('friends/requests/' + encodeURIComponent(id) + '/accept', {
        method: 'PUT'
      }), go, path, message),
      operationButton('Rechazar', () => requestApi('friends/requests/' + encodeURIComponent(id) + '/reject', {
        method: 'PUT'
      }), go, path, message, 'secondary', '¿Seguro que quieres rechazar esta solicitud de amistad?')
    ];
  } else if (status === 'FRIENDS') {
    buttons = [operationButton('Eliminar amistad', () => requestApi('friends/' + encodeURIComponent(user.authId), {
      method: 'DELETE'
    }), go, path, message, 'secondary', '¿Seguro que quieres eliminar esta amistad?')];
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
  const content = typeof review.content === 'string' ? review.content.trim() : '';
  const isLongContent = content.length > 200;
  const reviewPath = gamePath + (review.id ? '&review=' + encodeURIComponent(review.id) : '');
  return el('article', { class: 'profile-review' },
    game && el('div', { class: 'profile-review-game' },
      link([gameCover(game), el('h3', {}, game.name || 'Juego ' + gameId)], gamePath, 'profile-review-game-link'),
      link('Ver', gamePath, 'profile-review-game-button')),
    el('div', { class: 'profile-review-heading' },
      el('strong', {}, review.title || 'Reseña'),
      el('div', { class: 'game-review-heading-actions' },
        review.rating != null && ratingStars(review.rating),
        el('span', { class: 'muted' }, (review.likes_count ?? review.likesCount ?? 0) + ' likes'),
        !owner && reportMenu('REVIEW', review.id, request))),
    content && el('p', {}, isLongContent ? content.slice(0, 200).trimEnd() + '…' : content,
      isLongContent && [' ', link('Ver reseña completa', reviewPath, 'profile-review-full-link')]),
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

async function loadReviews(get, result, sort = 'likes', page = 1) {
  const fallback = Array.isArray(result.reviews) ? result.reviews : [];
  if (!result.authId) return { reviews: fallback, pagination: null };

  try {
    const response = data(await get('reviews/user/' + encodeURIComponent(result.authId), {
      page,
      limit: REVIEWS_PAGE_SIZE,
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
    const sorted = enriched.sort((left, right) => {
      if (sort === 'likes') return (right.likes_count ?? right.likesCount ?? 0) - (left.likes_count ?? left.likesCount ?? 0);
      const leftDate = Date.parse(left.created_at || left.createdAt) || 0;
      const rightDate = Date.parse(right.created_at || right.createdAt) || 0;
      return sort === 'oldest' ? leftDate - rightDate : rightDate - leftDate;
    });
    return { reviews: sorted, pagination: response?.pagination || null };
  } catch {
    return { reviews: fallback, pagination: null };
  }
}

function reviewsPagination(meta, username, sort, page) {
  if (!meta || (!meta.hasPreviousPage && !meta.hasNextPage && (meta.totalPages || 0) <= 1)) return null;
  const path = targetPage => {
    const params = new URLSearchParams();
    if (username.toLowerCase() !== session.user.username.toLowerCase()) params.set('username', username);
    params.set('sort', sort);
    params.set('page', targetPage);
    return 'profile?' + params;
  };
  const currentPage = meta.page || page;
  return el('nav', { class: 'pagination', 'aria-label': 'Paginación de reseñas' },
    (meta.hasPreviousPage || currentPage > 1) && link('Anterior', path(meta.previousPage || currentPage - 1), 'secondary'),
    meta.totalPages > 1 && el('span', {}, `Página ${currentPage} de ${meta.totalPages} · ${meta.total ?? ''} reseñas`),
    meta.hasNextPage && link('Siguiente', path(meta.nextPage || currentPage + 1), 'secondary'));
}

export async function profile({ get, request, query, go }) {
  const requestedUsername = query.get('username')?.trim();
  const reviewSort = ['likes', 'recent', 'oldest'].includes(query.get('sort')) ? query.get('sort') : 'likes';
  const reviewPage = pageNumber(query);
  const username = requestedUsername || session.user.username;
  const isOwnProfile = username.toLowerCase() === session.user.username.toLowerCase();
  const result = data(await get('auth/users/' + segment(username)));
  const friends = Array.isArray(result.friends) ? result.friends : [];
  const library = await loadFavorites(get, result, isOwnProfile);
  const reviewState = await loadReviews(get, result, reviewSort, reviewPage);
  const reviews = reviewState.reviews;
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
        user.username && el('p', { class: 'muted' }, '@' + user.username),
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
      el('div', { class: 'profile-reviews' }, reviews.map(review => reviewCard(review, request)),
        reviewsPagination(reviewState.pagination, username, reviewSort, reviewPage)) :
      muted('Todavía no has publicado reseñas.')));
}
