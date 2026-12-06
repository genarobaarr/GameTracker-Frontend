import { data } from '../../domain/api.js?v=8';
import { el, muted, title } from '../components.js';

function formatDate(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium' }).format(date);
}

function progressText(item) {
  if (item.unlocked) return item.unlockedAt ? 'Desbloqueado el ' + formatDate(item.unlockedAt) : 'Desbloqueado';
  if (item.metric === 'account_age') return 'Sigue usando GameTracker para desbloquearlo.';
  return 'Progreso: ' + (item.progress || 0) + (item.threshold ? ' / ' + item.threshold : '');
}

export function achievementCard(item) {
  return el('article', { class: 'achievement-card' + (item.unlocked ? ' unlocked' : ' locked') },
    el('div', { class: 'achievement-icon', 'aria-hidden': 'true' }, item.unlocked ? '★' : '🔒'),
    el('div', { class: 'achievement-copy' },
      el('h3', {}, item.name || item.code),
      item.description && el('p', {}, item.description),
      el('small', { class: 'muted' }, progressText(item))));
}

export async function loadAchievements(get, authId, mine = false) {
  const result = await get(mine ? 'achievements/me' : 'achievements/users/' + encodeURIComponent(authId));
  return data(result);
}

export async function achievements({ get, query }) {
  const authId = query?.get('user');
  const summary = await loadAchievements(get, authId, !authId);
  const items = Array.isArray(summary?.achievements) ? summary.achievements : [];
  const unlocked = items.filter(item => item.unlocked).length;
  let profileName = query?.get('name') || query?.get('username');
  if (authId && !profileName) {
    try {
      const profile = data(await get('auth/users/' + encodeURIComponent(authId) + '/profile'));
      profileName = profile?.name || profile?.username;
    } catch { /* keep the generic title if the profile is unavailable */ }
  }
  return el('article', { class: 'achievements-page' },
    title(authId ? 'Logros de ' + (profileName || 'este usuario') : 'Mis logros'),
    muted(unlocked + ' de ' + items.length + ' logros desbloqueados.'),
    items.length ? el('div', { class: 'achievements-grid' }, items.map(achievementCard)) : muted('Todavía no hay logros disponibles.'));
}
