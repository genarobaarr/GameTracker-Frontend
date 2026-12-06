import { api, segment } from '../domain/api.js?v=8';
import { session } from '../domain/session.js';
import { action, el, link, muted, panel, title } from '../ui/components.js';
import { forgot, login, register, reset, verify } from '../ui/views/auth.js';
import { home } from '../ui/views/games.js?v=7';
import { gameDetail } from '../ui/views/game-detail.js?v=15';
import { popularReviews, recentReviews } from '../ui/views/review-feed.js?v=4';
import { profile } from '../ui/views/profile.js?v=17';
import { friends } from '../ui/views/friends.js?v=2';
import { leaderboards } from '../ui/views/leaderboards.js?v=4';
import { themeToggle } from '../ui/theme.js';
import { settings } from '../ui/views/settings.js?v=2';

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
  ['settings', ['Configuración', settings, true]],
  ['friends', ['Amistades', friends, true]],
  ['leaderboards', ['Marcadores', leaderboards, true]]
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

    const accountMenu = user && el('details', { class: 'account-menu' },
      el('summary', { class: 'account-menu-toggle', 'aria-label': 'Abrir menú de cuenta' }, '⋯'),
      el('div', { class: 'account-menu-panel' },
        el('p', { class: 'account-menu-user muted' }, '@' + user.username),
        link('Mi perfil', 'profile', 'menu-link'),
        link('Configuración', 'settings', 'menu-link'),
        link('Amistades', 'friends', 'menu-link'),
        link('Marcadores', 'leaderboards', 'menu-link'),
        themeToggle(),
        action('Cerrar sesión', () => {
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
      accountMenu));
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
    navigation(key, query);
    document.title = route ? route[0] + ' | GameTracker' : 'Página desconocida | GameTracker';
    content.className = route && !['home', 'game', 'profile', 'friends', 'leaderboards', 'popular', 'recent'].includes(key) ? 'auth-layout' : 'main-layout';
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
    content.focus({ preventScroll: true });
  }

  window.addEventListener('hashchange', render);
  render();
}
