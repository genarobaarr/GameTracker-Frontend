import { data, items, segment } from '../../domain/api.js?v=8';
import { session } from '../../domain/session.js';
import { action, el, link, muted } from '../components.js';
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
  return [heading, popular, genres, library, recent, achievement, friends].flat();
}

async function genreExplorer(get) {
  const labels = { Action: 'Acción', Adventure: 'Aventura', RPG: 'RPG', Strategy: 'Estrategia' };
  const genres = Object.keys(labels);
  const { byGenre } = await get('games/dashboard', { genres: genres.join(','), limit: 12 });
  const show = genre => shelf(labels[genre], byGenre[genre] || []);
  const results = el('div', {}, show(genres[0]));
  const buttons = genres.map((genre, index) => el('button', {
    type: 'button', class: 'secondary', 'aria-pressed': String(index === 0),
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
    friends.push(...response.data);
    page = response.pagination?.nextPage;
  }
  const title = el('h2', {}, 'Favoritos de tus amigos');
  if (!friends.length) return el('section', { class: 'shelf' }, title, link('Buscar amistades', 'friends'));
  const initialIndex = Math.floor(Math.random() * friends.length);
  const options = await Promise.all(friends.map(async (friend, index) => {
    const id = friend.friend_auth_id ?? friend.friendAuthId;
    const user = await get('auth/users/' + segment(id) + '/profile').then(data).catch(() => null);
    return { id, label: user?.username ? '@' + user.username : 'Amigo ' + (index + 1) };
  }));
  async function favoritesFor(friend) {
    try {
      const response = await get('favorites/user/' + segment(friend.id), { page: 1, limit: 12 });
      const games = await Promise.all(response.data.map(row => {
        const id = row.igdb_id ?? row.igdbId;
        return get('games/' + segment(id)).catch(() => ({ igdbId: id, name: 'Juego ' + id }));
      }));
      return games.length ? shelf(friend.label, games) : muted(friend.label + ' aún no tiene favoritos.');
    } catch {
      return muted('No se pudieron cargar los favoritos de ' + friend.label + '.');
    }
  }
  const results = el('div', { 'aria-live': 'polite' }, await favoritesFor(options[initialIndex]));
  let version = 0;
  const picker = el('select', { onchange: async () => {
    const current = ++version;
    results.replaceChildren(muted('Cargando favoritos…'));
    const shelf = await favoritesFor(options[picker.selectedIndex]);
    if (current === version) results.replaceChildren(shelf);
  } }, options.map((friend, index) => el('option', { value: friend.id, selected: index === initialIndex }, friend.label)));
  return el('section', { class: 'shelf' }, title, el('label', { class: 'field' }, 'Amigo', picker), results);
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
      el('p', {}, el('strong', {}, review.rating + '/5'), review.title && ' · ' + review.title),
      el('p', { class: 'case-excerpt' }, review.content));
  }));
  return el('section', { class: 'shelf' }, el('h2', {}, 'La comunidad está reseñando'),
    cards.length ? el('div', { class: 'home-reviews' }, cards) : muted('No hay reseñas en las últimas 24 horas.'),
    cards.length > 0 && link('Ver reseñas recientes', 'recent'));
}