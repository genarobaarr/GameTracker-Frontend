import { test } from 'node:test';
import assert from 'node:assert/strict';
import { popularReviews, recentReviews } from '../src/ui/views/review-feed.js';
import { home } from '../src/ui/views/games.js';
import { session } from '../src/domain/session.js';

// Minimal DOM adapter: tests exercise views and API contracts without a browser.
class Element {
  constructor(tag) { this.tag = tag; this.attrs = {}; this.children = []; this.events = {}; }
  setAttribute(key, value) { this.attrs[key] = value; }
  append(...children) { this.children.push(...children); }
  prepend(...children) { this.children.unshift(...children); }
  addEventListener(event, callback) { this.events[event] = callback; }
}
globalThis.document = { createElement: tag => new Element(tag) };
function all(node) { return node instanceof Element ? [node, ...node.children.flatMap(all)] : []; }
function text(node) { return node instanceof Element ? node.children.map(text).join(' ') : String(node); }
const meta = { page: 2, total: 41, totalPages: 3, hasPreviousPage: true, previousPage: 1, hasNextPage: true, nextPage: 3 };
const review = { id: 8, auth_id: 'user', igdb_id: 42, rating: 5, title: 'Título', content: '<script>texto</script>',
  created_at: '2026-12-05T12:00:00Z', likes_count: 7, comments_count: 3, game: { igdbId: 42, name: 'Juego' } };

for (const [view, endpoint, route] of [[popularReviews, 'reviews/recent/popular', 'popular'], [recentReviews, 'reviews/recent', 'recent']]) {
  test(route + ' requests server pagination, preserves order and reuses author requests', async () => {
    const calls = [];
    const node = await view({ query: new URLSearchParams('page=2'), request: async () => {}, get: async (path, params) => {
      calls.push([path, params]);
      return path === endpoint ? { data: { reviews: [review, { ...review, id: 9, title: 'Segundo' }], pagination: meta } } : { data: { username: 'autor' } };
    } });
    assert.deepEqual(calls[0], [endpoint, { page: 2, limit: 20 }]);
    assert.equal(calls.length, 2);
    assert.ok(text(node).indexOf('Título') < text(node).indexOf('Segundo'));
    assert.ok(text(node).includes(review.content));
    assert.ok(all(node).some(n => n.attrs.href === '#/' + route + '?page=3'));
    assert.ok(all(node).some(n => n.attrs.href === '#/' + route + '?page=1'));
    assert.ok(all(node).some(n => n.attrs.href === '#/game?id=42'));
  });
}

test('missing game and failed author do not discard the review', async () => {
  const node = await recentReviews({ query: new URLSearchParams('page=invalid'), request: async () => {}, get: async (path, params) => {
    if (!path.startsWith('reviews/')) throw new Error('unavailable');
    assert.equal(params.page, 1);
    return { data: { reviews: [{ ...review, game: null }], pagination: meta } };
  } });
  assert.match(text(node), /Juego no disponible/);
  assert.match(text(node), /Título/);
});

test('empty page keeps the previous-page link', async () => {
  const node = await recentReviews({ query: new URLSearchParams('page=2'), get: async () => ({ data: { reviews: [], pagination: { ...meta, hasNextPage: false } } }) });
  assert.match(text(node), /No hay reseñas/);
  assert.ok(all(node).some(n => n.attrs.href === '#/recent?page=1'));
  assert.ok(!all(node).some(n => n.attrs.href === '#/recent?page=3'));
});

test('home uses internal review counts even when external featured games fail', async () => {
  session.user = { emailVerified: true };
  const nodes = await home({ query: new URLSearchParams('page=2'), get: async (path, params) => {
    if (path === 'games/popular') throw new Error('IGDB unavailable');
    assert.equal(path, 'reviews/games/popular');
    assert.deepEqual(params, { page: 2, limit: 20 });
    return { data: { games: [{ igdb_id: 42, reviews_count: 17, game: review.game }], pagination: meta } };
  } });
  assert.match(nodes.map(text).join(' '), /17 reseñas/);
  assert.ok(nodes.flatMap(all).some(n => n.attrs.href === '#/home?page=3'));
});

test('feed errors propagate to the router retry UI', async () => {
  await assert.rejects(recentReviews({ query: new URLSearchParams(), get: async () => { throw new Error('falló'); } }), /falló/);
});

test('home shows genre shelves, favorites, unsaved suggestions and recent review links', async () => {
  session.user = { _id: 'viewer', emailVerified: true };
  const seed = { igdbId: 42, name: 'Mi juego', genres: [{ name: 'Adventure' }] };
  const other = { igdbId: 99, name: 'Juego recomendado' };
  const responses = {
    'reviews/games/popular': { data: { games: [], pagination: meta } },
    'games/dashboard': { byGenre: { Action: [seed] } },
    favorites: { data: [{ igdb_id: 42 }] },
    'games/42': seed,
    'reviews/user/viewer': { data: { reviews: [] } },
    'achievements/me': { data: { achievements: [{ name: 'Crítico', metric: 'reviews', progress: 4, threshold: 5 }] } },
    friends: { data: [{ friend_auth_id: 'friend' }] },
    'favorites/user/friend': { data: [{ igdb_id: 33 }] },
    'games/33': { igdbId: 33, name: 'Favorito de mi amiga' },
    'auth/users/friend/profile': { data: { username: 'amiga' } },
    'auth/users/user/profile': { data: { username: 'autor' } },
    'games/by-genre/Adventure': { results: [seed, other] },
    'reviews/recent': { data: { reviews: [review] } }
  };
  const nodes = await home({ query: new URLSearchParams(), get: async path => responses[path] });
  const titles = nodes.flatMap(all).filter(n => n.tag === 'h2').map(text);
  for (const title of ['Explorar por género', 'Mis favoritos', 'Porque guardaste Mi juego', 'La comunidad está reseñando', 'Pendientes de reseñar', 'Tu próximo logro', 'Favoritos de tus amigos']) {
    assert.ok(titles.includes(title));
  }
  assert.ok(nodes.flatMap(all).some(n => n.attrs.href === '#/game?id=42&compose=1'));
  assert.ok(nodes.flatMap(all).some(n => n.attrs.href === '#/profile?username=autor'));
  assert.doesNotMatch(nodes.map(text).join(' '), /@amiga/);
  assert.ok(!all(nodes.find(n => text(n).includes('Favoritos de tus amigos'))).some(n => n.tag === 'select'));
  assert.match(nodes.map(text).join(' '), /Favorito de mi amiga/);
  assert.match(nodes.map(text).join(' '), /Te faltan: 1/);
  const suggestions = nodes.find(n => text(n).includes('Porque guardaste'));
  assert.deepEqual(all(suggestions).filter(n => n.tag === 'a').map(n => n.attrs.href), ['#/game?id=99']);
  assert.ok(nodes.flatMap(all).some(n => n.attrs.href === '#/game?id=42&review=8'));
});

test('home hides friends favorites when no friend has saved games', async () => {
  for (const friends of [[], [{ friend_auth_id: 'a' }, { friend_auth_id: 'b' }]]) {
    const checked = [];
    const nodes = await home({ query: new URLSearchParams(), get: async path => {
      if (path === 'friends') return { data: friends };
      if (path.startsWith('favorites/user/')) checked.push(path);
      return { data: [] };
    } });
    assert.equal(new Set(checked).size, friends.length);
    assert.doesNotMatch(nodes.map(text).join(' '), /Favoritos de tus amigos/);
  }
});
