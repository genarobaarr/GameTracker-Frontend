import { el, link, muted } from '../components.js';
import { reasons } from '../report.js?v=2';

const numbers = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 1 });
const format = value => value == null ? '—' : numbers.format(value);
const percent = (part, total) => total > 0 ? format(100 * part / total) + ' %' : '—';

function metrics(entries) {
  return el('dl', { class: 'stat-metrics' }, entries.map(([label, value]) =>
    el('div', {}, el('dt', {}, label), el('dd', {}, typeof value === 'string' ? value : format(value)))));
}

function bars(title, entries) {
  const max = Math.max(1, ...entries.map(([, count]) => count));
  return el('section', { class: 'stat-breakdown' }, el('h3', {}, title),
    entries.length ? entries.map(([label, count]) => el('div', { class: 'stat-row' },
      el('span', {}, label), el('strong', {}, format(count)),
      el('progress', { 'aria-label': label, value: count, max }))) : muted('Sin datos para mostrar.'));
}

const sections = [
  ['moderation', 'Cola de moderación', d => [
    metrics([['Pendientes', d.pendingReports], ['Resueltos', d.resolvedReports], ['Porcentaje resuelto', percent(d.resolvedReports, d.totalReports)]]),
    d.pendingReports > 0 && link('Revisar reportes pendientes →', 'admin?status=PENDING'),
    bars('Resultado de los reportes', [['Con medidas', d.actionTakenReports], ['Descartados', d.dismissedReports]]),
    bars('Motivos más reportados', d.reportsByReason.map(r => [Object.fromEntries(reasons)[r.reason] || 'Otro', r.count]))
  ]],
  ['auth', 'Crecimiento de usuarios', d => [
    metrics([['Usuarios registrados', d.totalUsers], ['Altas hoy', d.newUsers.today], ['Altas en 7 días', d.newUsers.last7Days], ['Altas en 30 días', d.newUsers.last30Days], ['Correo verificado', percent(d.byEmailVerification.verified, d.totalUsers)]]),
    bars('Estado de las cuentas', [['Activas', d.byStatus.ACTIVE], ['Suspendidas', d.byStatus.SUSPENDED], ['Baneadas', d.byStatus.BANNED]])
  ]],
  ['reviews', 'Actividad de la comunidad', d => [
    muted('Las gráficas muestran los últimos 7 días. Los totales son históricos.'),
    metrics([['Reseñas publicadas', d.totals.reviews], ['Comentarios', d.totals.comments], ['Me gusta', d.totals.likes], ['Me gusta por reseña', d.ratios.reviewLikesPerReview]]),
    ...[['Reseñas', d.reviewsPerDay, 'count'], ['Me gusta', d.likesPerDay, 'total_likes']].map(([label, days, key]) =>
      bars(label + ' por día · últimos 7 días', days.map(row => [new Date(row.day).toLocaleDateString('es-MX', { day:'numeric', month:'short', timeZone:'UTC' }), Number(row[key])]))),
  ]],
  ['games', 'Catálogo de juegos', d => [
    metrics([['Juegos en catálogo', d.totalGames], ['Sin calificar', d.unratedGames], ['Con calificación', percent(d.ratedGames, d.totalGames)]]),
    bars('Géneros con más juegos', d.byGenre.map(g => [g.genre, g.count]))
  ]],
  ['friends', 'Conexiones entre jugadores', d => [
    metrics([['Jugadores con amistades', d.usersWithFriendships], ['Solicitudes totales', d.totalRequests]]),
    bars('Estado de las solicitudes', [['Aceptadas', d.acceptedFriendships], ['Pendientes', d.pendingRequests], ['Rechazadas', d.rejectedRequests]])
  ]],
  ['favorites', 'Juegos favoritos', d => [
    metrics([['Favoritos guardados', d.totalFavorites], ['Añadidos hoy', d.favoritesToday], ['Añadidos en 30 días', d.favoritesLast30Days],
      ['Jugadores con favoritos', d.usersWithFavorites], ['Juegos distintos', d.gamesInFavorites],
      ['Favoritos por jugador con favoritos', d.usersWithFavorites ? d.totalFavorites / d.usersWithFavorites : null]])
  ]]
];

export async function statsDashboard(get) {
  const cards = await Promise.all(sections.map(async ([service, title, render]) => {
    let content;
    try {
      const { data } = await get(service + '/admin/stats', service === 'reviews' ? { days: 7, limit: 5 } : undefined);
      content = render(service === 'auth' ? data.users ?? data : data);
    } catch (error) {
      content = muted('No se pudo cargar esta sección: ' + error.message);
    }
    return el('section', { class: 'panel stat-card' }, el('h2', {}, title), content);
  }));
  return el('div', { class: 'stat-dashboard' }, cards);
}
