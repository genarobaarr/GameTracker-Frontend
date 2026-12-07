import { action, confirmDialog, el, link, muted, panel, title } from '../components.js?v=3';
import { gameCover } from './games.js?v=5';

const PAGE_SIZE = 20;
const idOf = item => item?.id ?? item?.notificationId;
const unread = item => !item?.read_at && !item?.readAt;
const dateOf = value => {
  const date = new Date(value);
  return value && !Number.isNaN(date.getTime()) ? new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short' }).format(date) : '';
};
const isEmptyText = value => value == null || (typeof value === 'string' && (!value.trim() || value.trim().toLowerCase() === 'null'));
const titleOf = item => {
  if (!isEmptyText(item?.title)) return item.title;
  if (item?.type?.startsWith('friend.')) return 'Notificación de amistad';
  if (item?.type === 'achievement.unlocked') return 'Logro desbloqueado';
  if (item?.type === 'user.email_verified') return 'Correo verificado';
  return 'Notificación';
};
const bodyOf = item => {
  if (!isEmptyText(item?.body)) return item.body;
  if (item?.type === 'friend.request_received') return 'Tienes una nueva solicitud de amistad.';
  if (item?.type === 'achievement.unlocked') return 'Has desbloqueado un logro.';
  if (item?.type === 'user.email_verified') return 'Tu correo electrónico fue verificado.';
  return '';
};

function targetOf(item) {
  const type = item?.type;
  const target = item?.metadata?.path || item?.metadata?.url || item?.metadata?.href;
  if (typeof target !== 'string') {
    if (type?.startsWith('friend.')) return 'friends';
    if (type === 'achievement.unlocked') return 'achievements';
    if (type === 'user.email_verified' || type?.startsWith('account.') || type?.startsWith('moderation.')) return 'settings';
    const gameId = item?.metadata?.igdbId ?? item?.metadata?.igdb_id;
    const reviewId = item?.metadata?.reviewId ?? item?.metadata?.review_id;
    if (gameId && reviewId) return 'game?id=' + encodeURIComponent(gameId) + '&review=' + encodeURIComponent(reviewId);
    if (gameId) return 'game?id=' + encodeURIComponent(gameId);
    return null;
  }
  if (target.startsWith('#/')) return target.slice(2);
  if (target.startsWith('/')) return target.slice(1);
  return null;
}

function filterLink(label, status, query) {
  const params = new URLSearchParams(query);
  params.delete('page');
  status === 'all' ? params.delete('status') : params.set('status', status);
  const suffix = params.toString() ? '?' + params : '';
  const active = query.get('status') === status || (status === 'all' && !query.has('status'));
  return link(label, 'notifications' + suffix, 'notification-filter' + (active ? ' active' : ''));
}

async function card(item, request, game) {
  const itemUnread = unread(item);
  const node = el('article', { class: 'notification-card' + (itemUnread ? ' unread' : '') });
  const feedback = el('p', { class: 'message notification-feedback', role: 'status', 'aria-live': 'polite' });
  const read = itemUnread && action('Marcar como leída', async () => {
    try {
      await request('notifications/' + encodeURIComponent(idOf(item)) + '/read', { method: 'PUT' });
      node.classList.remove('unread');
      read.remove();
      feedback.className = 'message success notification-feedback';
      feedback.textContent = 'Notificación marcada como leída.';
    } catch (error) {
      feedback.className = 'message error notification-feedback';
      feedback.textContent = error.message;
    }
  }, 'secondary notification-read-action');
  const target = targetOf(item);
  const targetLink = target && link('Ver', target);
  targetLink?.addEventListener('click', () => {
    if (itemUnread) request('notifications/' + encodeURIComponent(idOf(item)) + '/read', { method: 'PUT' }).catch(() => {});
  });
  if (game && target) node.append(link(gameCover(game), target, 'notification-game-cover'));
  node.append(
    el('div', { class: 'notification-card-heading' }, el('time', { class: 'muted', datetime: item.created_at || '' }, dateOf(item.created_at))),
    el('h2', {}, titleOf(item)), el('p', {}, bodyOf(item)),
    el('div', { class: 'notification-actions' }, targetLink, read,
      action('Eliminar', async () => {
        if (!await confirmDialog('¿Seguro que quieres eliminar esta notificación?')) return;
        try { await request('notifications/' + encodeURIComponent(idOf(item)), { method: 'DELETE' }); node.remove(); }
        catch (error) { feedback.className = 'message error notification-feedback'; feedback.textContent = error.message; }
      }, 'secondary')),
    feedback);
  return node;
}

function pageLink(label, page, query) {
  const params = new URLSearchParams(query); params.set('page', page);
  return link(label, 'notifications?' + params, 'secondary');
}

export async function notifications({ query, request, get, go }) {
  const status = ['all', 'read', 'unread'].includes(query.get('status')) ? query.get('status') : 'all';
  const page = Math.max(1, Number.parseInt(query.get('page') || '1', 10) || 1);
  const result = await request('notifications', { query: { page, limit: PAGE_SIZE, status } });
  const list = Array.isArray(result?.data) ? result.data : [];
  const pagination = result?.pagination || {};
  const feedback = el('p', { class: 'message notification-feedback', role: 'status', 'aria-live': 'polite' });
  const deleteRead = action('Eliminar leídas', async event => {
    if (!await confirmDialog('¿Eliminar todas las notificaciones leídas?')) return;
    const button = event.currentTarget;
    button.disabled = true;
    button.textContent = 'Eliminando…';
    try {
      let deleted = 0;
      while (true) {
        const readResult = await request('notifications', { query: { page: 1, limit: 100, status: 'read' } });
        const readItems = Array.isArray(readResult?.data) ? readResult.data : [];
        if (!readItems.length) break;
        await Promise.all(readItems.map(item => request('notifications/' + encodeURIComponent(idOf(item)), { method: 'DELETE' })));
        deleted += readItems.length;
      }
      feedback.className = 'message success notification-feedback';
      feedback.textContent = deleted ? deleted + ' notificación' + (deleted === 1 ? '' : 'es') + ' eliminada' + (deleted === 1 ? '' : 's') + '.' : 'No había notificaciones leídas para eliminar.';
      go('notifications?status=' + status);
    } catch (error) {
      feedback.className = 'message error notification-feedback';
      feedback.textContent = error.message;
      button.disabled = false;
      button.textContent = 'Eliminar leídas';
    }
  }, 'secondary');
  const cards = await Promise.all(list.map(async item => {
    const reviewId = item?.metadata?.reviewId ?? item?.metadata?.review_id;
    let gameId = item?.metadata?.igdbId ?? item?.metadata?.igdb_id;
    if (!gameId && reviewId && get) {
      try {
        const review = await get('reviews/' + encodeURIComponent(reviewId));
        gameId = review?.data?.igdbId ?? review?.data?.igdb_id ?? review?.igdbId ?? review?.igdb_id;
      } catch { /* notification remains usable without game context */ }
    }
    let game = null;
    if (gameId && get) {
      try { game = await get('games/' + encodeURIComponent(gameId)); } catch { /* notification remains usable without cover */ }
    }
    const enrichedItem = gameId ? { ...item, metadata: { ...item.metadata, igdbId: gameId } } : item;
    return card(enrichedItem, request, game);
  }));
  return el('article', { class: 'notifications-page' }, title('Notificaciones'),
    el('div', { class: 'notifications-toolbar' },
      el('nav', { class: 'notification-filters', 'aria-label': 'Filtrar notificaciones' }, filterLink('Todas', 'all', query), filterLink('Sin leer', 'unread', query), filterLink('Leídas', 'read', query)),
      action('Marcar todas como leídas', async event => {
        event.currentTarget.disabled = true;
        try { await request('notifications/read-all', { method: 'PUT' }); go('notifications?status=' + status); }
        catch (error) { feedback.className = 'message error notification-feedback'; feedback.textContent = error.message; event.currentTarget.disabled = false; }
      }, 'secondary'), deleteRead),
    feedback,
    list.length ? el('div', { class: 'notification-list' }, cards) : panel(muted(status === 'unread' ? 'No tienes notificaciones sin leer.' : 'No tienes notificaciones.')),
    el('nav', { class: 'pagination', 'aria-label': 'Paginación de notificaciones' }, pagination.hasPreviousPage && pageLink('Anterior', pagination.previousPage || page - 1, query), pagination.totalPages > 1 && muted('Página ' + (pagination.page || page) + ' de ' + pagination.totalPages), pagination.hasNextPage && pageLink('Siguiente', pagination.nextPage || page + 1, query)));
}
