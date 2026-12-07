import { data, items, segment } from '../../domain/api.js?v=9';
import { session } from '../../domain/session.js';
import { action, confirmDialog, el, link, muted, ratingStars, title } from '../components.js?v=4';
import { gameCover, shelf } from './games.js?v=5';
import { IMAGE_UPLOAD_HELP, isAllowedProfileImage, isImageTooLarge, loadProtectedImage, profileImagePath } from '../profile-image.js';
import { reportMenu } from '../report.js';

const date = new Intl.DateTimeFormat('es-MX', { dateStyle: 'long', timeZone: 'UTC' });
const number = new Intl.NumberFormat('es-MX');
const names = values => values?.map(value => value.name).filter(Boolean).join(', ');

const platformIcons = [
  ['android', './src/resources/logoAndroid.png'],
  ['ios', './src/resources/logoIos.png'],
  ['linux', './src/resources/logoLinux.png'],
  ['mac', './src/resources/logoMac.png'],
  ['microsoft', './src/resources/logoMicrosoft.png'],
  ['playstation', './src/resources/logoPlayStation.png'],
  ['xbox', './src/resources/logoXbox.png']
];

const genreIcons = [
  ['adventure', './src/resources/iconoAventura.png'],
  ['rpg', './src/resources/iconoRPG.png'],
  ['role-playing', './src/resources/iconoRPG.png'],
  ['racing', './src/resources/iconoRacing.png'],
  ['shooter', './src/resources/iconoShotter.png'],
  ['shotter', './src/resources/iconoShotter.png'],
  ['strategy', './src/resources/iconoStrategy.png'],
  ['tactical', './src/resources/iconoTactical.png']
];

const modeIcons = [
  ['single', './src/resources/iconoSinglePlayer.png'],
  ['co-operative', './src/resources/iconoCooperativo.png'],
  ['cooperative', './src/resources/iconoCooperativo.png'],
  ['multiplayer', './src/resources/Iconomultijugador.png']
];

const perspectiveIcons = [
  ['bird', './src/resources/iconoBirdView.png'],
  ['isometric', './src/resources/iconoBirdView.png']
];

function iconFor(name, icons) {
  const normalized = String(name || '').toLowerCase();
  const match = icons.find(([key]) => normalized.includes(key));
  return match && el('img', { src: match[1], alt: '', 'aria-hidden': 'true', loading: 'lazy' });
}

function iconList(values, icons, listClass, itemClass) {
  const names = values?.map(value => value.name).filter(Boolean) || [];
  return names.length ? el('div', { class: listClass }, names.map(name =>
    el('span', { class: itemClass }, iconFor(name, icons), el('span', {}, name)))) : null;
}

const platformList = platforms => iconList(platforms, platformIcons, 'platform-list', 'platform-item');
const genreList = genres => iconList(genres, genreIcons, 'genre-list', 'genre-item');
const modeList = modes => iconList(modes, modeIcons, 'mode-list', 'mode-item');
const perspectiveList = perspectives => iconList(perspectives, perspectiveIcons, 'perspective-list', 'perspective-item');

function formatDate(value) {
  const time = value ? Date.parse(value) : NaN;
  return Number.isFinite(time) ? date.format(time) : null;
}

function score(value, count) {
  if (value == null) return null;
  return number.format(Math.round(value)) + '/100' +
    (count == null ? '' : ' · ' + number.format(count) + (count === 1 ? ' voto' : ' votos'));
}

function igdbLink(value) {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && ['igdb.com', 'www.igdb.com'].includes(url.hostname)) {
      return el('a', { href: url.href, target: '_blank', rel: 'noopener noreferrer' }, 'Consultar ficha en IGDB');
    }
  } catch {
    return null;
  }
  return null;
}

async function loadSimilarGames(get, game, id) {
  const genres = [...new Set((game.genres || []).map(genre => genre.name?.trim()).filter(Boolean))];
  const results = await Promise.allSettled(genres.map(genre =>
    get('games/by-genre/' + segment(genre), { limit: 13 })));
  const seen = new Set([String(id), String(game.igdbId ?? id)]);
  const games = results.flatMap(result => result.status === 'fulfilled' ? items(result.value) : [])
    .filter(candidate => {
      const key = String(candidate.igdbId);
      if (!candidate.igdbId || seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0, 12);
  const failed = results.some(result => result.status === 'rejected');
  if (!games.length && failed) games.searchFailed = true;
  return { games, partialFailure: games.length > 0 && failed };
}

async function loadFavoriteState(get, id) {
  try {
    let page = 1;
    while (page) {
      const response = await get('favorites', { page, limit: 50 });
      if (response.data.some(favorite => String(favorite.igdb_id ?? favorite.igdbId) === String(id))) return true;
      page = response.pagination?.nextPage;
    }
    return false;
  } catch {
    return null;
  }
}

async function loadReviews(get, id, sort = 'likes', friendsOnly = false, author = '') {
  try {
    const result = data(await get('reviews/game/' + id, {
      page: 1,
      limit: 20,
      sort,
      ...(friendsOnly ? { friendsOnly: true } : {}),
      ...(author ? { author } : {})
    }));
    return {
      reviews: Array.isArray(result?.reviews) ? result.reviews : [],
      summary: result?.summary || null,
      error: null
    };
  } catch (error) {
    return { reviews: [], summary: null, error };
  }
}

async function loadProfileImage(profile) {
  return loadProtectedImage(profileImagePath(profile));
}

async function loadComments(get, reviewId) {
  try {
    const result = data(await get('reviews/' + encodeURIComponent(reviewId) + '/comments', { page: 1, limit: 20 }));
    return {
      comments: Array.isArray(result?.comments) ? result.comments : [],
      error: null
    };
  } catch (error) {
    return { comments: [], error };
  }
}

async function loadCommentAuthors(get, comments) {
  return Promise.all(comments.map(async comment => {
    const authId = comment.auth_id || comment.authId;
    let author = null;
    let authorImage = null;
    if (authId) {
      try {
        author = data(await get('auth/users/' + segment(authId) + '/profile'));
        authorImage = await loadProfileImage(author);
      } catch {
        author = null;
      }
    }
    return {
      ...comment,
      author,
      authorImage,
      commentImage: await loadProtectedImage(comment.image_url || comment.imageUrl)
    };
  }));
}

async function loadReviewAuthors(get, reviews) {
  return Promise.all(reviews.map(async review => {
    const authId = review.auth_id || review.authId;
    if (!authId) return review;
    try {
      const author = data(await get('auth/users/' + segment(authId) + '/profile'));
      const commentsState = await loadComments(get, review.id);
      return {
        ...review,
        author,
        authorImage: await loadProfileImage(author),
        reviewImage: await loadProtectedImage(review.image_url || review.imageUrl),
        comments: await loadCommentAuthors(get, commentsState.comments),
        commentsError: commentsState.error
      };
    } catch {
      const commentsState = await loadComments(get, review.id);
      return {
        ...review,
        reviewImage: await loadProtectedImage(review.image_url || review.imageUrl),
        comments: await loadCommentAuthors(get, commentsState.comments),
        commentsError: commentsState.error
      };
    }
  }));
}

function favoriteControls(id, initialState, request) {
  let isFavorite = initialState;
  const message = el('p', { class: 'message detail-action-message', role: 'status', 'aria-live': 'polite' });
  if (isFavorite == null) return muted('No se pudo consultar si este juego está en tus favoritos.');
  const add = el('span', { class: 'favorite-add' }, 'Agregar a favoritos');
  const saved = el('span', { class: 'favorite-saved' }, 'En favoritos');
  const remove = el('span', { class: 'favorite-remove' }, 'Quitar de favoritos');
  function updateState() {
    button.dataset.saved = String(isFavorite);
    button.setAttribute('aria-label', isFavorite ? 'Quitar de favoritos' : 'Agregar a favoritos');
  }
  const button = action([add, saved, remove], async () => {
    if (isFavorite && !await confirmDialog('¿Seguro que quieres quitar este juego de tus favoritos?')) return;
    button.disabled = true;
    message.textContent = '';
    message.className = 'message detail-action-message';
    try {
      if (isFavorite) {
        await request('favorites/' + encodeURIComponent(id), { method: 'DELETE' });
      } else {
        await request('favorites', { method: 'POST', body: { igdbId: Number(id) } });
      }
      isFavorite = !isFavorite;
      updateState();
      message.className = 'message success detail-action-message';
      message.textContent = isFavorite ? 'Juego agregado a favoritos.' : 'Juego eliminado de favoritos.';
    } catch (error) {
      message.className = 'message error detail-action-message';
      message.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });
  button.classList.add('favorite-control');
  updateState();
  return el('div', { class: 'detail-actions' }, button, message);
}

function initials(user) {
  const value = user?.name?.trim() || user?.username?.trim() || '?';
  return value.split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
}

export function reviewAuthor(review) {
  const author = review.author || {};
  const avatar = el('div', { class: 'game-review-avatar', 'aria-hidden': 'true' }, initials(author));
  if (review.authorImage) {
    avatar.prepend(el('img', {
      src: review.authorImage,
      alt: '',
      onerror: event => event.currentTarget.remove()
    }));
  }
  const content = el('div', { class: 'game-review-author-copy' },
    el('strong', {}, author.name || 'Usuario de GameTracker'),
    author.username && el('p', { class: 'muted' }, '@' + author.username));
  return author.username ?
    link([avatar, content], 'profile?username=' + segment(author.username), 'game-review-author-link') :
    el('div', { class: 'game-review-author' }, avatar, content);
}

function reviewCard(review, request, gameId, go, highlighted = false) {
  const reviewAuthorId = review.auth_id || review.authId;
  const currentUserId = session.user?.authId || session.user?._id || session.user?.id;
  const owner = Boolean(reviewAuthorId && currentUserId && String(reviewAuthorId) === String(currentUserId));
  const ageMinutes = (Date.now() - Date.parse(review.created_at || review.createdAt)) / 60000;
  const withinWindow = Number.isFinite(ageMinutes) && ageMinutes <= 30;
  const message = el('p', { class: 'message error review-owner-message', role: 'status' });
  const card = el('article', { class: 'game-review' + (highlighted ? ' highlighted-review' : ''), id: 'review-' + review.id },
    el('div', { class: 'game-review-heading' },
      reviewAuthor(review),
      el('div', { class: 'game-review-heading-actions' },
        ratingStars(review.rating),
        owner && el('details', { class: 'review-menu' },
          el('summary', { 'aria-label': 'Opciones de tu reseña' }, '•••'),
          el('div', { class: 'review-menu-panel' }, [
            withinWindow && action('Editar', () => card.replaceChildren(editReviewForm(review, request, gameId, go)), 'secondary'),
            !withinWindow && muted('Solo puedes editar tu reseña durante los primeros 30 minutos.'),
            action('Eliminar', async event => {
              if (!await confirmDialog('¿Seguro que quieres eliminar esta reseña?')) return;
              const button = event.currentTarget;
              button.disabled = true;
              try { await request('reviews/' + encodeURIComponent(review.id), { method: 'DELETE' }); go('game?id=' + encodeURIComponent(gameId)); }
              catch (error) { message.textContent = error.message; button.disabled = false; }
            }, 'secondary')
          ])),
        !owner && reportMenu('REVIEW', review.id, request))),
    review.title && el('strong', { class: 'game-review-title' }, review.title),
    el('p', {}, review.content),
    review.reviewImage && el('img', {
      class: 'review-image',
      src: review.reviewImage,
      alt: 'Fotografía de la reseña',
      loading: 'lazy'
    }),
    el('small', { class: 'muted' }, formatDate(review.created_at || review.createdAt) || 'Fecha no disponible'),
    reviewLikeControls(review, request),
    commentsSection(review, gameId, request, go), message);
  return card;
}

function editReviewForm(review, request, gameId, go) {
  const message = el('p', { class: 'message', role: 'status', 'aria-live': 'polite' });
  const button = el('button', { type: 'submit' }, 'Guardar cambios');
  return el('form', { class: 'review-form', onsubmit: async event => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    button.disabled = true;
    try {
      await request('reviews/' + encodeURIComponent(review.id), { method: 'PUT', body: {
        rating: Number(values.get('rating')), title: values.get('title')?.trim() || undefined,
        content: values.get('content')?.trim() || ''
      } });
      go('game?id=' + encodeURIComponent(gameId));
    } catch (error) { message.className = 'message error'; message.textContent = error.message; button.disabled = false; }
  } },
    el('label', { class: 'field' }, 'Calificación', ratingPicker(review.rating)),
    el('label', { class: 'field' }, 'Título (opcional)', el('input', { name: 'title', maxlength: 120, value: review.title || '' })),
    el('label', { class: 'field' }, 'Reseña', el('textarea', { name: 'content', rows: 5, maxlength: 5000, required: true }, review.content || '')),
    el('div', { class: 'actions' }, button, action('Cancelar', () => go('game?id=' + encodeURIComponent(gameId)), 'secondary')), message);
}

function ratingPicker(selectedValue = '') {
  const selected = Number(selectedValue) || 0;
  const picker = el('div', { class: 'rating-picker', role: 'radiogroup', 'aria-label': 'Calificación' });
  const paint = (value, className) => {
    picker.querySelectorAll('.rating-option').forEach((item, index) => {
      item.classList.toggle(className, index < value);
    });
  };
  const options = [1, 2, 3, 4, 5].map(value => {
    const input = el('input', {
      type: 'radio', name: 'rating', value, required: value === 1,
      checked: value === selected, 'aria-label': value + ' de 5 estrellas'
    });
    const option = el('label', { class: 'rating-option' + (value <= selected ? ' is-selected' : '') },
      input, el('span', { 'aria-hidden': 'true' }, '★'));
    input.addEventListener('change', () => {
      paint(value, 'is-selected');
      paint(0, 'is-preview');
    });
    option.addEventListener('mouseenter', () => paint(value, 'is-preview'));
    option.addEventListener('mouseleave', () => paint(0, 'is-preview'));
    return option;
  });
  picker.append(...options);
  return picker;
}

export function reviewLikeControls(review, request) {
  let liked = Boolean(review.liked_by_me ?? review.likedByMe);
  let likes = Number(review.likes_count ?? review.likesCount ?? 0);
  const count = el('span', { class: 'review-like-count' }, likes + ' me gusta');
  const button = action(liked ? 'Quitar me gusta' : 'Me gusta', async () => {
    button.disabled = true;
    try {
      await request('reviews/' + encodeURIComponent(review.id) + '/like', {
        method: liked ? 'DELETE' : 'POST'
      });
      liked = !liked;
      likes += liked ? 1 : -1;
      button.textContent = liked ? 'Quitar me gusta' : 'Me gusta';
      button.setAttribute('aria-pressed', String(liked));
      count.textContent = likes + ' me gusta';
    } catch (error) {
      count.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  }, 'secondary');
  button.setAttribute('aria-pressed', String(liked));
  return el('div', { class: 'review-like-actions' }, button, count);
}

function commentLikeControls(comment, request) {
  let liked = Boolean(comment.liked_by_me ?? comment.likedByMe);
  let likes = Number(comment.likes_count ?? comment.likesCount ?? 0);
  const count = el('span', { class: 'review-like-count' }, likes + ' me gusta');
  const button = action(liked ? 'Quitar me gusta' : 'Me gusta', async () => {
    button.disabled = true;
    try {
      await request('comments/' + encodeURIComponent(comment.id) + '/like', {
        method: liked ? 'DELETE' : 'POST'
      });
      liked = !liked;
      likes += liked ? 1 : -1;
      button.textContent = liked ? 'Quitar me gusta' : 'Me gusta';
      button.setAttribute('aria-pressed', String(liked));
      count.textContent = likes + ' me gusta';
    } catch (error) {
      count.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  }, 'secondary');
  button.setAttribute('aria-pressed', String(liked));
  return el('div', { class: 'review-like-actions' }, button, count);
}

function commentCard(comment, request) {
  let card;
  const remove = comment.auth_id === session.user.authId && action('Eliminar comentario', async () => {
    if (!await confirmDialog('¿Seguro que quieres eliminar este comentario?')) return;
    remove.disabled = true;
    try {
      await request('comments/' + encodeURIComponent(comment.id), { method: 'DELETE' });
      card.remove();
    } catch (error) {
      remove.disabled = false;
      card.querySelector('.comment-message').textContent = error.message;
    }
  }, 'secondary');
  card = el('article', { class: 'review-comment' },
    reviewAuthor(comment),
    el('p', {}, comment.content),
    comment.commentImage && el('img', {
      class: 'comment-image',
      src: comment.commentImage,
      alt: 'Fotografía del comentario',
      loading: 'lazy'
    }),
    el('small', { class: 'muted' }, formatDate(comment.created_at || comment.createdAt) || 'Fecha no disponible'),
    commentLikeControls(comment, request),
    remove && el('div', { class: 'comment-actions' }, remove),
    !(comment.auth_id && (session.user?.authId || session.user?._id || session.user?.id) &&
      String(comment.auth_id) === String(session.user.authId || session.user._id || session.user.id)) &&
      reportMenu('COMMENT', comment.id, request),
    el('p', { class: 'message error comment-message', role: 'status' }));
  return card;
}

function commentForm(reviewId, gameId, request, go) {
  if (!session.user.emailVerified) {
    return el('p', { class: 'message' },
      'Verifica tu correo electrónico para comentar. ', link('Verificar correo', 'verify'));
  }
  const message = el('p', { class: 'message', role: 'status', 'aria-live': 'polite' });
  const input = el('input', { name: 'image', type: 'file', accept: 'image/jpeg,image/png' });
  const button = el('button', { type: 'submit' }, 'Publicar comentario');
  return el('form', { class: 'comment-form', onsubmit: async event => {
    event.preventDefault();
    if (button.disabled) return;
    const values = new FormData(event.currentTarget);
    const body = new FormData();
    body.append('content', values.get('content')?.trim() || '');
    const image = values.get('image');
    if (image?.size && !isAllowedProfileImage(image)) { message.className = 'message error'; message.textContent = 'La imagen debe estar en formato JPG o PNG.'; return; }
    if (isImageTooLarge(image)) { message.className = 'message error'; message.textContent = 'La imagen no puede superar los 5 MB.'; return; }
    if (image?.size) body.append('image', image);
    button.disabled = true;
    message.textContent = '';
    message.className = 'message';
    try {
      await request('reviews/' + encodeURIComponent(reviewId) + '/comments', {
        method: 'POST',
        body
      });
      go('game?id=' + encodeURIComponent(gameId));
    } catch (error) {
      message.className = 'message error';
      message.textContent = error.message;
      button.disabled = false;
    }
  } },
    el('label', { class: 'field' }, 'Comentario',
      el('textarea', { name: 'content', rows: 3, maxlength: 3000, required: true })),
    el('label', { class: 'field' }, 'Fotografía (opcional)', input),
    muted(IMAGE_UPLOAD_HELP),
    button,
    message);
}

function commentsSection(review, gameId, request, go) {
  const comments = review.comments || [];
  return el('details', { class: 'review-comments' },
    el('summary', {}, 'Comentarios (' + comments.length + ')'),
    review.commentsError && el('p', { class: 'message error' }, 'No se pudieron cargar los comentarios.'),
    comments.length ? el('div', { class: 'review-comments-list' }, comments.map(comment =>
      commentCard(comment, request))) : muted('Todavía no hay comentarios.'),
    commentForm(review.id, gameId, request, go));
}

function reviewForm(id, request, go) {
  if (!session.user.emailVerified) {
    return el('p', { class: 'message' },
      'Verifica tu correo electrónico para publicar una reseña. ',
      link('Verificar correo', 'verify'));
  }

  const message = el('p', { class: 'message', role: 'status', 'aria-live': 'polite' });
  const imageInput = el('input', { name: 'image', type: 'file', accept: 'image/jpeg,image/png' });
  const button = el('button', { type: 'submit' }, 'Publicar reseña');
  let createdReviewId = null;
  const form = el('form', { class: 'review-form', onsubmit: async event => {
    event.preventDefault();
    if (button.disabled) return;
    const values = new FormData(event.currentTarget);
    const image = values.get('image');
    const content = values.get('content')?.trim() || '';
    const title = values.get('title')?.trim() || undefined;
    if (image?.size && !isAllowedProfileImage(image)) { message.className = 'message error'; message.textContent = 'La imagen debe estar en formato JPG o PNG.'; return; }
    if (isImageTooLarge(image)) { message.className = 'message error'; message.textContent = 'La imagen no puede superar los 5 MB.'; return; }
    if (createdReviewId) {
      if (!image?.size) {
        message.className = 'message error';
        message.textContent = 'Selecciona otra imagen para intentar subirla.';
        return;
      }
      button.disabled = true;
      try {
        const imageBody = new FormData();
        imageBody.append('image', image);
        await request('reviews/' + encodeURIComponent(createdReviewId) + '/image', { method: 'POST', body: imageBody });
        go('game?id=' + encodeURIComponent(id));
      } catch {
        message.className = 'message error';
        message.textContent = 'La imagen no se pudo subir. Selecciona otra e inténtalo de nuevo.';
        imageInput.value = '';
        button.disabled = false;
      }
      return;
    }
    button.disabled = true;
    message.textContent = '';
    message.className = 'message';
    try {
      const result = await request('reviews', {
        method: 'POST',
        body: {
          igdbId: Number(id),
          rating: Number(values.get('rating')),
          title,
          content
        }
      });
      const reviewId = result?.data?.id ?? result?.data?.reviewId;
      if (image?.size && reviewId) {
        const imageBody = new FormData();
        imageBody.append('image', image);
        try {
          await request('reviews/' + encodeURIComponent(reviewId) + '/image', { method: 'POST', body: imageBody });
        } catch {
          createdReviewId = reviewId;
          message.className = 'message error';
          message.textContent = 'La reseña se publicó, pero la imagen no se pudo subir. Selecciona otra e inténtalo de nuevo.';
          imageInput.value = '';
          button.disabled = false;
          return;
        }
      }
      go('game?id=' + encodeURIComponent(id));
    } catch (error) {
      message.className = 'message error';
      message.textContent = error.message;
      button.disabled = false;
    }
  } },
    el('label', { class: 'field' }, 'Calificación', ratingPicker()),
    el('label', { class: 'field' }, 'Título (opcional)',
      el('input', { name: 'title', maxlength: 120 })),
    el('label', { class: 'field' }, 'Reseña',
      el('textarea', { name: 'content', rows: 5, maxlength: 5000, required: true })),
    el('label', { class: 'field' }, 'Fotografía (opcional)', imageInput),
    muted(IMAGE_UPLOAD_HELP),
    button,
    message);
  return form;
}

function reviewsSection(id, reviewState, request, go, highlightedReviewId, sort, reviewFilter, author) {
  const currentUserId = session.user?.authId || session.user?._id || session.user?.id || session.user?.auth_id;
  const myReview = reviewState.reviews.find(review => {
    const reviewAuthorId = review.auth_id || review.authId;
    return reviewAuthorId && currentUserId && String(reviewAuthorId) === String(currentUserId);
  });
  const orderedReviews = myReview ?
    [myReview, ...reviewState.reviews.filter(review => review !== myReview)] : reviewState.reviews;
  const emptyReviewsMessage = author
    ? `Ups, no encontramos a ning\u00fan usuario llamado "${author}" con una rese\u00f1a para este juego.`
    : reviewFilter === 'friends'
      ? 'No hay rese\u00f1as de tus amigos para este juego.'
      : 'Todav\u00eda no hay rese\u00f1as para este juego.';
  const reviews = orderedReviews.length ?
    el('div', { class: 'game-reviews' }, orderedReviews.map(review =>
      reviewCard(review, request, id, go, String(review.id) === String(highlightedReviewId)))) :
    muted('Todavía no hay reseñas para este juego.');
  if (!orderedReviews.length) reviews.textContent = emptyReviewsMessage;
  const summary = reviewState.summary && el('p', { class: 'muted review-summary' },
    ratingStars(reviewState.summary.averageRating || 0), ' · ',
    number.format(reviewState.summary.totalReviews || 0),
    reviewState.summary.totalReviews === 1 ? ' reseña' : ' reseñas');
  const composer = myReview ?
    el('p', { class: 'message success' }, 'Ya publicaste una reseña para este juego.') :
    reviewForm(id, request, go);
  composer.hidden = true;
  composer.classList.add('review-form-hidden');
  const alreadyReviewed = myReview && el('p', {
    class: 'message success review-create-message', hidden: true
  }, 'Ya publicaste una reseÃ±a para este juego.');
  if (alreadyReviewed) alreadyReviewed.textContent = 'Ya publicaste una reseña para este juego.';
  const createButton = el('button', {
    type: 'button', class: 'create-review-button', 'aria-expanded': 'false',
    onclick: () => {
      const target = myReview ? alreadyReviewed : composer;
      const open = target.classList.contains('review-form-hidden') || target.hidden;
      target.hidden = !open;
      target.classList.toggle('review-form-hidden', !open);
      createButton.setAttribute('aria-expanded', String(open));
      if (open) target.querySelector('input, textarea, button')?.focus();
    }
  }, 'Crear reseña');
  const filterValue = reviewFilter === 'all' ? sort : reviewFilter;
  const sortControl = el('label', { class: 'detail-review-sort' }, 'Ordenar por', el('select', {
    'aria-label': 'Ordenar reseÃ±as',
    onchange: event => {
      const params = new URLSearchParams({ sort: event.currentTarget.value, filter: reviewFilter });
      if (reviewFilter === 'author' && author) params.set('author', author);
      go('game?id=' + encodeURIComponent(id) + '&' + params);
    }
  }, [
    ['likes', 'Más populares'],
    ['recent', 'Más recientes'],
    ['oldest', 'Más antiguas']
  ].map(([value, label]) => el('option', { value, selected: value === sort }, label))));
  const filterControl = el('label', { class: 'detail-review-filter' }, 'Filtrar reseñas', el('select', {
    'aria-label': 'Filtrar reseñas',
    onchange: event => {
      const value = event.currentTarget.value;
      const sortValue = ['likes', 'recent', 'oldest'].includes(value) ? value : sort;
      const activeFilter = ['likes', 'recent', 'oldest'].includes(value) ? 'all' : value;
      const params = new URLSearchParams({ sort: sortValue, filter: activeFilter });
      go('game?id=' + encodeURIComponent(id) + '&' + params);
    }
  }, [
    ['all', 'Todas las reseñas'],
    ['likes', 'MÃ¡s populares'],
    ['recent', 'MÃ¡s recientes'],
    ['oldest', 'MÃ¡s antiguas'],
    ['friends', 'Mis amigos'],
    ['author', 'Buscar por usuario']
  ].map(([value, label]) => el('option', { value, selected: value === filterValue }, label))));
  const filterSelect = filterControl.querySelector('select');
  filterControl.firstChild.textContent = 'Filtrar rese\u00f1as';
  [
    ['all', 'Todas las rese\u00f1as'],
    ['likes', 'M\u00e1s populares'],
    ['recent', 'M\u00e1s recientes'],
    ['oldest', 'M\u00e1s antiguas'],
    ['friends', 'Mis amigos'],
    ['author', 'Buscar por usuario']
  ].forEach(([value, label]) => {
    const option = filterSelect.querySelector(`option[value="${value}"]`);
    if (option) option.textContent = label;
  });
  const authorSearch = reviewFilter === 'author' && el('form', {
    class: 'detail-review-author-search',
    onsubmit: event => {
      event.preventDefault();
      const value = new FormData(event.currentTarget).get('author')?.trim() || '';
      const params = new URLSearchParams({ sort, filter: 'author' });
      if (value) params.set('author', value);
      go('game?id=' + encodeURIComponent(id) + '&' + params);
    }
  },
    el('label', { class: 'detail-review-author-field' }, 'Usuario', el('input', {
      name: 'author',
      type: 'search',
      value: author,
      placeholder: 'Buscar por nombre de usuario',
      autocomplete: 'off'
    })),
    el('button', { type: 'submit' }, 'Buscar'));
  const reviewOptions = el('details', { class: 'review-options' },
    el('summary', { 'aria-label': 'Ordenar y filtrar reseÃ±as' }, '•••'),
    el('div', { class: 'review-options-panel' },
      el('div', { class: 'detail-review-filters' }, filterControl),
      authorSearch));
  return el('section', { class: 'panel detail-reviews' },
    el('div', { class: 'detail-reviews-toolbar' },
      reviewOptions,
      createButton, alreadyReviewed),
    el('h2', {}, 'Reseñas'),
    reviewState.error && el('p', { class: 'message error' }, 'No se pudieron cargar las reseñas.'),
    summary,
    reviews,
    el('div', { class: 'review-composer' }, el('h3', {}, myReview ? 'Tu reseña' : 'Escribe una reseña'), composer));
}

export async function gameDetail({ get, request, query, go }) {
  const id = query.get('id');
  const sort = ['likes', 'recent', 'oldest'].includes(query.get('sort')) ? query.get('sort') : 'likes';
  const reviewFilter = ['all', 'friends', 'author'].includes(query.get('filter')) ? query.get('filter') : 'all';
  const author = reviewFilter === 'author' ? (query.get('author') || '').trim() : '';
  const origin = new URLSearchParams();
  const term = query.get('from');
  if (term) origin.set('q', term);
  const back = link(term ? 'Volver a los resultados' : 'Volver al catálogo', 'home' + (term ? '?' + origin : ''));
  if (!id || !/^[1-9][0-9]*$/.test(id) || !Number.isSafeInteger(Number(id))) {
    return [title('Juego no disponible'), muted('El identificador del juego no es válido.'), back];
  }
  const game = await get('games/' + id);
  const [favoriteResult, reviewsResult, similarResult] = await Promise.all([
    loadFavoriteState(get, id),
    loadReviews(get, id, sort, reviewFilter === 'friends', author),
    loadSimilarGames(get, game, id)
  ]);
  reviewsResult.reviews = await loadReviewAuthors(get, reviewsResult.reviews);
  const facts = [
    ['Fecha de lanzamiento', formatDate(game.firstReleaseDate)],
    ['Géneros', genreList(game.genres)],
    ['Plataformas', platformList(game.platforms)],
    ['Modos de juego', modeList(game.gameModes)],
    ['Perspectivas', perspectiveList(game.playerPerspectives)],
    ['Estudios desarrolladores', names(game.developers)],
    ['Distribuidoras', names(game.publishers)],
  ];
  return el('article', { class: 'game-detail' },
    back,
    el('div', { class: 'detail-layout panel' },
      gameCover(game),
      el('div', { class: 'detail-info' }, title(game.name || 'Juego ' + id),
        favoriteControls(id, favoriteResult, request),
        el('dl', { class: 'game-facts' }, facts.filter(([, value]) => value).map(([label, value]) =>
          el('div', {}, el('dt', {}, label), el('dd', {}, value)))),
        )),
    el('section', { class: 'panel detail-copy' }, el('h2', {}, 'Sinopsis'),
      game.summary ? el('p', {}, game.summary) : muted('Sin sinopsis disponible.'),
      game.storyline && el('h2', {}, 'Historia'), game.storyline && el('p', {}, game.storyline)),
    el('div', { class: 'detail-similar' },
      shelf('Juegos similares', similarResult.games, term),
      similarResult.partialFailure && muted('No se pudieron consultar todos los géneros. Se muestran los resultados disponibles.')),
    reviewsSection(id, reviewsResult, request, go, query.get('review'), sort, reviewFilter, author));
}
