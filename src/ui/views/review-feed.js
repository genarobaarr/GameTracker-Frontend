import { apiBase } from '../../../config.js';
import { data, segment } from '../../domain/api.js?v=8';
import { el, link, muted, title } from '../components.js';
import { pageNumber, pagination } from '../pagination.js';
import { gameCover } from './games.js?v=5';
import { reviewAuthor, reviewLikeControls } from './game-detail.js?v=15';
import { session } from '../../domain/session.js';
import { reportMenu } from '../report.js';

function reviewImage(review) {
  if (!review.image_url) return null;
  let url;
  try { url = new URL(review.image_url, apiBase); } catch { return null; }
  if (!['http:', 'https:'].includes(url.protocol)) return null;
  return el('img', { src: url.href, class: 'review-image', alt: 'Imagen de la reseña',
    loading: 'lazy', onerror: event => event.currentTarget.remove() });
}

async function feed({ get, query, request }, popular) {
  const route = popular ? 'popular' : 'recent';
  const result = data(await get(popular ? 'reviews/recent/popular' : 'reviews/recent', {
    page: pageNumber(query), limit: 20
  }));
  const authors = new Map();
  const cards = await Promise.all(result.reviews.map(async review => {
    if (!authors.has(review.auth_id)) {
      authors.set(review.auth_id, get('auth/users/' + segment(review.auth_id) + '/profile')
        .then(data).catch(() => null));
    }
    const author = await authors.get(review.auth_id);
    const game = review.game || { igdbId: review.igdb_id, name: 'Juego no disponible' };
    const date = new Date(review.created_at);
    return el('article', { class: 'game-review' },
      link([gameCover(game), el('h2', {}, game.name)], 'game?id=' + segment(review.igdb_id), 'feed-game'),
      el('div', { class: 'game-review-heading' }, reviewAuthor({ ...review, author }),
        el('div', { class: 'game-review-heading-actions' },
          el('span', { class: 'rating' }, review.rating + '/5'),
          !(review.auth_id && (session.user?.authId || session.user?._id || session.user?.id) &&
            String(review.auth_id) === String(session.user.authId || session.user._id || session.user.id)) &&
            reportMenu('REVIEW', review.id, request))),
      review.title && el('h3', {}, review.title),
      el('p', { class: 'feed-content' }, review.content),
      reviewImage(review),
      Number.isFinite(date.getTime()) && el('time', { datetime: date.toISOString(), class: 'muted' }, date.toLocaleString('es-MX')),
      reviewLikeControls(review, request),
      link((review.comments_count || 0) + ' comentarios · Ver juego', 'game?id=' + segment(review.igdb_id)));
  }));
  return el('section', { class: 'review-feed' },
    title(popular ? 'Popular' : 'Reciente'),
    muted(popular ? 'Reseñas de las últimas 24 horas, ordenadas por cantidad de likes.' :
      'Reseñas de las últimas 24 horas, de la más nueva a la más antigua.'),
    cards.length ? el('div', { class: 'game-reviews' }, cards) : muted('No hay reseñas en esta página.'),
    pagination(result.pagination, route));
}

export const popularReviews = context => feed(context, true);
export const recentReviews = context => feed(context, false);
