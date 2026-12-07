import { api, segment } from '../domain/api.js?v=9';
import { session } from '../domain/session.js';
import { action, confirmDialog, el, link, muted, panel, title } from '../ui/components.js?v=3';
import { forgot, login, register, reset, verify } from '../ui/views/auth.js?v=4';
import { home } from '../ui/views/games.js?v=13';
import { gameDetail } from '../ui/views/game-detail.js?v=30';
import { popularReviews, recentReviews } from '../ui/views/review-feed.js?v=4';
import { profile } from '../ui/views/profile.js?v=26';
import { friends } from '../ui/views/friends.js?v=2';
import { leaderboards } from '../ui/views/leaderboards.js?v=5';

import { themeToggle } from '../ui/theme.js';
import { settings } from '../ui/views/settings.js?v=4';
import { notifications } from '../ui/views/notifications.js?v=4';
import { gameCover } from '../ui/views/games.js?v=12';
import { achievements } from '../ui/views/achievements.js?v=4';

function notificationTarget(item) {
  const metadata = item?.metadata || {};
  const type = item?.type;
  const direct = metadata.path || metadata.url || metadata.href;
  if (typeof direct === 'string') return direct.startsWith('#/') ? direct.slice(2) : direct.startsWith('/') ? direct.slice(1) : null;
  if (type?.startsWith('friend.')) return 'friends';
  if (type === 'achievement.unlocked') return 'achievements';
  if (type === 'user.email_verified' || type?.startsWith('account.') || type?.startsWith('moderation.')) return 'settings';
  const gameId = metadata.igdbId ?? metadata.igdb_id;
  const reviewId = metadata.reviewId ?? metadata.review_id;
  if (gameId && reviewId) return 'game?id=' + encodeURIComponent(gameId) + '&review=' + encodeURIComponent(reviewId);
  return gameId ? 'game?id=' + encodeURIComponent(gameId) : null;
}

function notificationText(value, fallback) {
  return value == null || (typeof value === 'string' && (!value.trim() || value.trim().toLowerCase() === 'null')) ? fallback : value;
}

function notificationTitle(item) {
  if (notificationText(item?.title, '')) return item.title;
  if (item?.type === 'achievement.unlocked') return 'Logro desbloqueado';
  if (item?.type === 'user.email_verified') return 'Correo verificado';
  return 'Notificación';
}

function notificationBody(item) {
  if (notificationText(item?.body, '')) return item.body;
  if (item?.type === 'friend.request_received') return 'Tienes una nueva solicitud de amistad.';
  if (item?.type === 'achievement.unlocked') return 'Has desbloqueado un logro.';
  if (item?.type === 'user.email_verified') return 'Tu correo electrónico fue verificado.';
  return '';
}

const routes = new Map([
  ['login', ['Iniciar sesión', login, false]],
  ['register', ['Crear cuenta', register, false]],
  ['forgot', ['Recuperar contraseña', forgot, false]],
  ['reset', ['Restablecer contraseña', reset, false]],
  ['verify', ['Verificar correo', verify, true]],
  ['home', ['Inicio', home, true]],
  ['popular', ['Popular', popularReviews, true]],
  ['recent', ['Reciente', recentReviews, true]],
  ['game', ['Detalle del juego', gameDetail, true]],
  ['profile', ['Mi perfil', profile, true]],
  ['admin', ['Administración', async ctx => (await import('../ui/views/admin.js?v=20')).admin(ctx), true]],
  ['settings', ['Configuración', settings, true]],
  ['friends', ['Amistades', friends, true]],
  ['leaderboards', ['Marcadores', leaderboards, true]],
  ['notifications', ['Notificaciones', notifications, true]],
  ['achievements', ['Mis logros', achievements, true]]
]);

export function startRouter(header, content) {
  let controller;
  const go = path => {
    const hash = '#/' + path;
    if (location.hash === hash) render();
    else location.hash = hash;
  };

  function navigation(key, query) {
    const user = session.user;
    const search = user && el('form', { class: 'search', role: 'search', onsubmit: event => {
      event.preventDefault();
      const q = new FormData(event.currentTarget).get('q').trim();
      go(q ? 'home?q=' + segment(q) : 'home');
    } }, el('input', {
      name: 'q',
      type: 'search',
      value: key === 'home' ? query.get('q') || '' : '',
      placeholder: 'Buscar juegos o usuarios',
      'aria-label': 'Buscar juegos o usuarios',
      maxlength: 100
    }), el('button', { class: 'secondary', type: 'submit' }, 'Buscar'));

    const notificationBadge = user && el('span', { class: 'notification-badge', hidden: '' }, '0');
    const notificationPanel = user && el('div', { class: 'notification-menu-panel' }, muted('Abre la campanita para ver tus notificaciones.'));
    const notificationMenu = user && el('details', { class: 'notification-menu', ontoggle: async event => {
      if (!event.currentTarget.open || event.currentTarget.dataset.loaded) return;
      event.currentTarget.dataset.loaded = 'true';
      notificationPanel.replaceChildren(muted('Cargando notificaciones…'));
      try {
        const result = await api('notifications', { query: { page: 1, limit: 3, status: 'all' } });
        const list = Array.isArray(result?.data) ? result.data : [];
        const rows = await Promise.all(list.map(async item => {
          const reviewId = item?.metadata?.reviewId ?? item?.metadata?.review_id;
          let gameId = item?.metadata?.igdbId ?? item?.metadata?.igdb_id;
          if (!gameId && reviewId) {
            try {
              const review = await api('reviews/' + encodeURIComponent(reviewId));
              gameId = review?.data?.igdbId ?? review?.data?.igdb_id ?? review?.igdbId ?? review?.igdb_id;
            } catch { /* preview remains usable without game context */ }
          }
          let game = null;
          if (gameId) {
            try { game = await api('games/' + encodeURIComponent(gameId)); } catch { /* preview remains usable without cover */ }
          }
          const enrichedItem = gameId ? { ...item, metadata: { ...item.metadata, igdbId: gameId } } : item;
          const target = notificationTarget(enrichedItem);
          const row = el('article', { class: 'notification-preview' + (!item.read_at ? ' unread' : '') },
            game && target && link(gameCover(game), target, 'notification-preview-cover'),
            el('div', { class: 'notification-preview-copy' },
              el('strong', {}, notificationTitle(item)),
              el('p', {}, notificationBody(item))),
            target && link('Abrir', target, 'notification-preview-link'));
          if (!item.read_at) row.append(action('✓', async () => {
            try {
              await api('notifications/' + encodeURIComponent(item.id) + '/read', { method: 'PUT' });
              row.classList.remove('unread');
              row.querySelector('button')?.remove();
              const count = Math.max(0, Number(notificationBadge.textContent.replace('+', '')) - 1);
              notificationBadge.textContent = String(count);
              if (!count) notificationBadge.setAttribute('hidden', '');
            } catch { /* the full panel remains available if this request fails */ }
          }, 'notification-check'));
          return row;
        }));
        notificationPanel.replaceChildren(
          rows.length ? el('div', { class: 'notification-preview-list' }, rows) : muted('No tienes notificaciones.'),
          link('Ver todas las notificaciones', 'notifications', 'menu-link notification-see-all'));
      } catch {
        notificationPanel.replaceChildren(muted('No se pudieron cargar las notificaciones.'), link('Abrir panel completo', 'notifications', 'menu-link notification-see-all'));
      }
    } },
      el('summary', { class: 'notification-toggle', 'aria-label': 'Abrir notificaciones' }, el('span', { 'aria-hidden': 'true' }, '🔔'), notificationBadge),
      notificationPanel);
    if (user) api('notifications/unread-count').then(result => {
      const count = Number(result?.unreadCount || 0);
      if (!notificationBadge) return;
      notificationBadge.textContent = count > 99 ? '99+' : String(count);
      if (count) notificationBadge.removeAttribute('hidden');
      else notificationBadge.setAttribute('hidden', '');
    }).catch(() => {});

    const accountMenu = user && el('details', { class: 'account-menu' },
      el('summary', { class: 'account-menu-toggle', 'aria-label': 'Abrir menú de cuenta' }, '⋯'),
      el('div', { class: 'account-menu-panel' },
        el('p', { class: 'account-menu-user muted' }, user.username ? '@' + user.username : 'Cuenta'),
        user.role === 'ADMIN' && link('Panel de administración', 'admin', 'menu-link'),
        link('Mi perfil', 'profile', 'menu-link'),
        link('Configuración de perfil y cuenta', 'settings', 'menu-link'),
        link('Amistades', 'friends', 'menu-link'),
        link('Marcadores', 'leaderboards', 'menu-link'),
        link('Mis logros', 'achievements', 'menu-link'),
        themeToggle(),
        action('Cerrar sesión', async () => {
          if (!await confirmDialog('¿Seguro que quieres cerrar sesión?')) return;
          session.clear();
          go('login');
        })));

    const brand = link(el('img', {
      src: './src/resources/LogoGameTracker.png',
      alt: 'GameTracker',
      class: 'header-logo'
    }), user ? 'home' : 'login', 'brand');
    header.replaceChildren(el('div', { class: 'topbar' },
      brand,
      user && el('nav', { class: 'discovery-nav', 'aria-label': 'Explorar GameTracker' },
        [['leaderboards', 'Marcadores'], ['popular', 'Popular'], ['recent', 'Reciente']].map(([path, label]) =>
          el('a', { href: '#/' + path, class: 'header-link', 'aria-current': key === path ? 'page' : undefined }, label))),
      search,
      el('div', { class: 'header-account-actions' }, notificationMenu, accountMenu)));
  }

  async function render() {
    controller?.abort();
    controller = new AbortController();
    const { signal } = controller;
    const [path, search] = location.hash.slice(2).split('?');
    const key = path || (session.user ? 'home' : 'login');
    const route = routes.get(key);
    const query = new URLSearchParams(search);
    if (route?.[2] && !session.user) return go('login');
    if (route && !route[2] && session.user) return go('home');
    if (key === 'admin' && session.user?.role !== 'ADMIN') return go('home');
    navigation(key, query);
    document.title = route ? route[0] + ' | GameTracker' : 'Página desconocida | GameTracker';
    content.className = route && !['admin', 'home', 'game', 'profile', 'friends', 'leaderboards', 'popular', 'recent', 'notifications', 'achievements'].includes(key) ? 'auth-layout' : 'main-layout';
    if (!route) {
      content.replaceChildren(title('Página desconocida'), link('Volver', session.user ? 'home' : 'login'));
      return;
    }
    content.replaceChildren(el('p', { role: 'status', class: 'muted' }, 'Cargando…'));
    try {
      const nodes = await route[1]({
        query,
        go,
        get: (path, params) => api(path, { signal, query: params }),
        request: (path, options = {}) => api(path, { ...options, signal })
      });
      if (signal.aborted) return;
      content.replaceChildren(...[nodes].flat(Infinity).filter(Boolean));
    } catch (error) {
      if (signal.aborted) return;
      content.replaceChildren(panel(title(route[0]), muted(error.message),
        action('Reintentar', render), (key === 'game' || query.has('q')) && link('Volver al catálogo', 'home')));
    }
    const composer = key === 'game' && query.get('compose') === '1' && content.querySelector('.review-composer');
    if (composer) {
      composer.scrollIntoView({ block: 'start' });
      composer.querySelector('textarea, a, button')?.focus({ preventScroll: true });
    } else content.focus({ preventScroll: true });
  }

  window.addEventListener('hashchange', render);
  render();
}
