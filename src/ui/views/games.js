import { data, items, segment } from '../../domain/api.js?v=9';
import { session } from '../../domain/session.js';
import { action, el, link, muted, ratingStars } from '../components.js';
import { loadProtectedImage, profileImagePath, releaseObjectUrl } from '../profile-image.js';
import { achievementCard, loadAchievements } from './achievements.js';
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
  return link([gameCover(game),
    el('h3', {}, game.name || 'Juego ' + game.igdbId),
    game.reviewsCount != null && el('span', { class: 'muted' }, game.reviewsCount + ' reseñas')], 'game?' + params, 'game-card');
}

export function shelf(heading, games, term) {
  if (heading.toLowerCase().includes('populares')) return popularCarousel(heading, games);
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

function popularCarousel(heading, games) {
  if (games.searchFailed) return el('section', { class: 'shelf' }, el('h2', {}, heading), muted('No se pudo consultar el servicio de juegos.'));
  if (!games.length) return el('section', { class: 'shelf' }, el('h2', {}, heading), muted('No se encontraron juegos.'));

  const track = el('div', { class: 'popular-carousel-track', tabindex: 0, 'aria-label': heading },
    games.map(game => link([gameCover(game), el('div', { class: 'popular-game-copy' },
      el('h3', {}, game.name || 'Juego ' + game.igdbId),
      game.reviewsCount != null && el('span', { class: 'muted' }, game.reviewsCount + ' reseñas'))],
      'game?id=' + encodeURIComponent(game.igdbId), 'popular-game-card')));
  const scroll = direction => track.scrollBy({ left: direction * track.clientWidth * 0.82, behavior: 'smooth' });
  const previous = action('‹', () => scroll(-1), 'shelf-arrow');
  const next = action('›', () => scroll(1), 'shelf-arrow');
  previous.setAttribute('aria-label', 'Juego popular anterior');
  next.setAttribute('aria-label', 'Siguiente juego popular');

  let timer = null;
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const stop = () => { if (timer) { clearInterval(timer); timer = null; } };
  const start = () => {
    if (reduceMotion || timer) return;
    timer = setInterval(() => {
      if (!track.isConnected) return stop();
      const atEnd = track.scrollLeft + track.clientWidth >= track.scrollWidth - 8;
      if (atEnd) track.scrollTo({ left: 0, behavior: 'smooth' });
      else scroll(1);
    }, 4500);
  };
  track.addEventListener('mouseenter', stop);
  track.addEventListener('mouseleave', start);
  track.addEventListener('focusin', stop);
  track.addEventListener('focusout', event => {
    if (!track.contains(event.relatedTarget)) start();
  });
  track.addEventListener('touchstart', stop, { passive: true });
  track.addEventListener('touchend', start, { passive: true });
  start();

  return el('section', { class: 'shelf popular-carousel' }, el('h2', {}, heading),
    el('div', { class: 'shelf-controls' }, previous, track, next));
}

function initials(user) {
  const value = user.name?.trim() || user.username?.trim() || '?';
  return value.split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
}

async function userCard(user) {
  const imageUrl = await loadProtectedImage(profileImagePath(user));
  const avatar = el('div', { class: 'user-avatar', 'aria-hidden': 'true' }, initials(user));
  if (imageUrl) avatar.prepend(el('img', { src: imageUrl, alt: '', onload: () => releaseObjectUrl(imageUrl), onerror: event => { releaseObjectUrl(imageUrl); event.currentTarget.remove(); } }));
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
  const unavailable = (name, message) => el('section', { class: 'shelf' }, el('h2', {}, name), muted(message));
  const [popular, genres, library, recent, achievement, friends] = await Promise.all([
    get('reviews/games/popular', { page: pageNumber(query), limit: 20 }).then(({ data }) => [
      shelf('Más populares en GameTracker', data.games.map(entry => ({
        ...entry.game, igdbId: entry.igdb_id, reviewsCount: entry.reviews_count
      }))), pagination(data.pagination, 'home')
    ]).catch(() => unavailable('Más populares en GameTracker', 'No se pudo cargar el ranking.')),
    genreExplorer(get).catch(() => unavailable('Explorar por género', 'No se pudieron cargar los géneros.')),
    personalShelves(get).catch(() => unavailable('Mis favoritos', 'No se pudieron cargar tus favoritos.')),
    communityReviews(get).catch(() => unavailable('La comunidad está reseñando', 'No se pudieron cargar las reseñas.')),
    nextAchievement(get).catch(() => unavailable('Tu próximo logro', 'No se pudo consultar tu progreso.')),
    friendFavorites(get).catch(() => unavailable('Favoritos de tus amigos', 'No se pudieron cargar tus amistades.'))
  ]);
  return [heading, recent, popular, genres, library, achievement, friends].flat();
}

async function genreExplorer(get) {
  const labels = { Shooter: 'Shooter', Adventure: 'Aventura', RPG: 'RPG', Strategy: 'Estrategia' };
  const defaultGenre = 'RPG';
  const genres = Object.keys(labels);
  const { byGenre } = await get('games/dashboard', { genres: genres.join(','), limit: 12 });
  const show = genre => shelf(labels[genre], byGenre[genre] || []);
  const results = el('div', {}, show(defaultGenre));
  const buttons = genres.map((genre, index) => el('button', {
    type: 'button', class: 'secondary', 'aria-pressed': String(genre === defaultGenre),
    onclick: () => {
      buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
      results.replaceChildren(show(genre));
    }
  }, labels[genre]));
  return el('section', { class: 'shelf' }, el('h2', {}, 'Explorar por género'),
    el('div', { class: 'genre-switch', role: 'group', 'aria-label': 'Géneros' }, buttons), results);
}

async function personalShelves(get) {
  const saved = new Set();
  let page = 1;
  while (page) {
    const response = await get('favorites', { page, limit: 50 });
    for (const favorite of response.data) saved.add(String(favorite.igdb_id ?? favorite.igdbId));
    page = response.pagination?.nextPage;
  }
  if (!saved.size) return el('section', { class: 'shelf' }, el('h2', {}, 'Mis favoritos'),
    muted('Los juegos que marques como favoritos aparecerán aquí.'));
  const favorites = await Promise.all([...saved].slice(0, 12).map(id =>
    get('games/' + segment(id)).catch(() => ({ igdbId: id, name: 'Juego ' + id }))));
  const shelves = [shelf('Mis favoritos', favorites)];
  const userId = session.user.authId || session.user._id || session.user.id;
  if (userId) {
    const pending = await pendingReviews(get, userId, saved, favorites).catch(() => muted('No se pudieron consultar los juegos pendientes de reseñar.'));
    if (pending) shelves.push(el('section', { class: 'shelf' }, el('h2', {}, 'Pendientes de reseñar'), pending));
  }
  const seed = favorites.find(game => game.genres?.[0]?.name);
  if (seed) {
    const similar = await get('games/by-genre/' + segment(seed.genres[0].name), { limit: 24 }).catch(() => null);
    const suggestions = items(similar).filter(game => !saved.has(String(game.igdbId))).slice(0, 12);
    if (suggestions.length) shelves.push(shelf('Porque guardaste ' + seed.name, suggestions));
  }
  return shelves;
}

async function pendingReviews(get, userId, saved, favorites) {
  const remaining = new Set(saved);
  let page = 1;
  while (page && remaining.size) {
    const response = data(await get('reviews/user/' + segment(userId), { page, limit: 50 }));
    for (const review of response.reviews) remaining.delete(String(review.igdb_id ?? review.igdbId));
    page = response.pagination?.nextPage;
  }
  if (!remaining.size) return null;
  const cards = await Promise.all([...remaining].slice(0, 3).map(async id => {
    const game = favorites.find(item => String(item.igdbId) === id) ||
      await get('games/' + segment(id)).catch(() => ({ name: 'Juego ' + id }));
    return el('article', { class: 'panel' }, gameCover(game), el('h3', {}, game.name),
      link('Escribir reseña', 'game?id=' + segment(id) + '&compose=1', 'case-open'));
  }));
  return el('div', { class: 'home-reviews home-review-picks' }, cards);
}

async function nextAchievement(get) {
  const summary = await loadAchievements(get, null, true);
  const target = item => Number(item.metric === 'account_age' ? item.durationSeconds : item.threshold);
  const candidates = summary.achievements.filter(item => !item.unlocked && target(item) > 0);
  candidates.sort((a, b) => b.progress / target(b) - a.progress / target(a));
  const item = candidates[0];
  const left = item && Math.max(0, target(item) - item.progress);
  return el('section', { class: 'shelf' }, el('h2', {}, 'Tu próximo logro'),
    item ? [achievementCard(item), el('progress', { 'aria-label': item.name, value: item.progress, max: target(item) }),
      muted(item.metric === 'account_age' ? 'Tiempo restante: ' + Math.ceil(left / 86400) + ' días' : 'Te faltan: ' + left)] :
      muted('No tienes logros pendientes.'), link('Ver mis logros', 'achievements'));
}

async function friendFavorites(get) {
  const friends = [];
  let page = 1;
  while (page) {
    const response = await get('friends', { page, limit: 50 });
    friends.push(...data(response));
    page = response.pagination?.nextPage;
  }
  if (!friends.length) return null;

  const favoriteResponses = await Promise.all(friends.map(async friend => {
    const id = friend.friend_auth_id ?? friend.friendAuthId;
    if (!id) return [];
    try {
      return data(await get('favorites/user/' + segment(id), { page: 1, limit: 12 }));
    } catch {
      return [];
    }
  }));
  const favoriteIds = [...new Set(favoriteResponses.flat()
    .map(row => row.igdb_id ?? row.igdbId)
    .filter(Boolean)
    .map(String))].slice(0, 12);
  if (!favoriteIds.length) return null;

  const games = await Promise.all(favoriteIds.map(id =>
    get('games/' + segment(id)).catch(() => ({ igdbId: id, name: 'Juego ' + id }))));
  return shelf('Favoritos de tus amigos', games);
}

async function communityReviews(get) {
  const { data: result } = await get('reviews/recent', { page: 1, limit: 3 });
  const cards = await Promise.all(result.reviews.map(async review => {
    const id = review.igdb_id;
    const [author, detail] = await Promise.all([
      get('auth/users/' + segment(review.auth_id) + '/profile').then(data).catch(() => null),
      review.game?.cover?.url ? review.game : get('games/' + segment(id)).catch(() => null)
    ]);
    const game = detail || review.game || {};
    return el('article', { class: 'panel' },
      link([gameCover(game), el('strong', {}, game.name || review.game?.name || 'Juego ' + id)],
        'game?id=' + segment(id) + '&review=' + segment(review.id), 'home-review-game'),
      await userCard(author || { name: 'Usuario de GameTracker' }),
      el('p', {}, ratingStars(review.rating), review.title && ' · ' + review.title),
      el('p', { class: 'case-excerpt' }, review.content));
  }));
  return el('section', { class: 'shelf' }, el('h2', {}, 'La comunidad está reseñando'),
    cards.length ? el('div', { class: 'home-reviews' }, cards) : muted('No hay reseñas en las últimas 24 horas.'),
    cards.length > 0 && link('Ver reseñas recientes', 'recent'));
}
