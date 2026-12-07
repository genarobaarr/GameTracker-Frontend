import { reasons } from '../report.js?v=3';
import { accountActions, chooseAction, suspensionField } from './account-actions.js?v=3';
import { loadProtectedImage, profileImagePath, releaseObjectUrl } from '../profile-image.js';
import { statsDashboard } from './admin-stats.js?v=5';
import { confirmDialog, el, field, form, link, muted, panel, ratingStars, title } from '../components.js?v=4';

const labels = {
  DISMISS_REPORT: 'Descartar reporte', SUSPEND_USER: 'Suspender usuario', BAN_USER: 'Banear usuario',
  DELETE_REVIEW: 'Eliminar reseña', DELETE_COMMENT: 'Eliminar comentario',
  REMOVE_PROFILE_IMAGE: 'Quitar foto de perfil', REMOVE_REVIEW_IMAGE: 'Quitar imagen de reseña',
  REMOVE_COMMENT_IMAGE: 'Quitar imagen de comentario', PENDING: 'Pendientes', ALL: 'Todos',
  ACTION_TAKEN: 'Con medidas aplicadas', DISMISSED: 'Descartados'
};
const path = params => 'admin?' + new URLSearchParams(params);
const jump = (label, params) => link(label, path(params), 'menu-link');
const heading = text => el('h2', {}, text);
const reasonNames = Object.fromEntries(reasons);
const targets = { USER: 'Perfil', REVIEW: 'Reseña', COMMENT: 'Comentario' };
const states = { PENDING: 'Pendiente de revisión', ACTION_TAKEN: 'Con medidas aplicadas', DISMISSED: 'Descartado' };

function reportDate(value) {
  const date = new Date(value);
  return value && !Number.isNaN(date.getTime()) ? date.toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' }) : null;
}

function initials(user) {
  return (user?.name?.trim() || user?.username?.trim() || '?').split(/\s+/).slice(0, 2)
    .map(part => part[0]).join('').toUpperCase();
}

async function loadAdminUser(get, id, fallback = {}) {
  if (!id) return fallback;
  try {
    return (await get('auth/users/admin/users/' + encodeURIComponent(id))).data || fallback;
  } catch {
    return fallback;
  }
}

async function personCard(get, id, fallback, label) {
  const user = await loadAdminUser(get, id, fallback);
  const avatar = el('span', { class: 'admin-person-avatar', 'aria-hidden': 'true' }, initials(user));
  const imageUrl = await loadProtectedImage(profileImagePath(user));
  if (imageUrl) avatar.replaceChildren(el('img', { src: imageUrl, alt: '', onload: () => releaseObjectUrl(imageUrl), onerror: () => releaseObjectUrl(imageUrl) }));
  const identity = user.username
    ? link('@' + user.username, 'profile?username=' + encodeURIComponent(user.username))
    : el('span', {}, user.name || 'Cuenta no disponible');
  return el('div', { class: 'admin-person' }, avatar,
    el('div', { class: 'admin-person-copy' }, el('span', { class: 'admin-person-label' }, label),
      el('strong', {}, user.name || 'Usuario'), identity, !user.username && user.authId && el('small', { class: 'muted' }, 'ID: ' + user.authId)));
}

async function reportDetail(report, get) {
  const snapshot = report.target_snapshot || {};
  const kind = targets[report.target_type] || 'Contenido';
  async function person(id) {
    if (!id) return 'Cuenta no disponible';
    try {
      const { data } = await get('auth/users/admin/users/' + encodeURIComponent(id));
      if (data.username) return link('@' + data.username, 'profile?username=' + encodeURIComponent(data.username));
    } catch { /* Keep the evidence readable even if the account no longer exists. */ }
    return 'Cuenta no disponible';
  }
  const [reporter, author, reviewer] = await Promise.all([
    person(report.reporter_auth_id), snapshot.username ? link('@' + snapshot.username, 'profile?username=' + encodeURIComponent(snapshot.username)) : person(snapshot.authId),
    report.reviewed_by_auth_id && person(report.reviewed_by_auth_id)
  ]);
  const imagePath = snapshot.imageUrl || snapshot.profileImage;
  let evidence;
  if (imagePath) {
    const url = imagePath.startsWith('/api/') && await loadProtectedImage(imagePath);
    evidence = url ? el('img', { class: 'report-evidence', alt: 'Imagen del contenido reportado', src: url,
      onload: () => releaseObjectUrl(url), onerror: () => releaseObjectUrl(url) }) : muted('La imagen ya no está disponible.');
  }
  const section = (name, ...children) => el('section', { class: 'report-section' }, el('h3', {}, name), children);
  const created = reportDate(report.created_at);
  const reviewed = reportDate(report.reviewed_at);
  return el('article', { class: 'report-case' },
    section('Personas involucradas', el('div', { class: 'admin-people-row' },
      await personCard(get, report.reporter_auth_id, {}, 'Reportado por'),
      await personCard(get, snapshot.authId, snapshot, kind === 'Perfil' ? 'Perfil reportado' : 'Autor del contenido'))),
    el('header', {}, muted([states[report.status], created].filter(Boolean).join(' · ')),
      heading((reasonNames[report.reason] || 'Otro motivo') + ' · ' + kind)),
    section('Denuncia', await personCard(get, report.reporter_auth_id, {}, 'Reportado por'), el('p', {}, report.description || 'No se añadió una descripción.')),
    section('Contenido reportado', await personCard(get, snapshot.authId, snapshot, kind === 'Perfil' ? 'Perfil reportado' : 'Publicado por'), el('p', {}, kind === 'Perfil' ? 'Perfil de ' : 'Publicado por ', author),
      el('p', { class: 'reported-content-type' }, el('strong', {}, 'Tipo: '), kind),
      snapshot.name && el('p', {}, el('strong', {}, 'Nombre del perfil: '), snapshot.name), snapshot.title && el('p', {}, el('strong', {}, 'Título de la reseña: '), snapshot.title),
      snapshot.content && el('div', { class: 'reported-content' }, el('strong', {}, kind === 'Comentario' ? 'Texto del comentario' : 'Texto de la reseña'), el('blockquote', {}, snapshot.content)),
      snapshot.rating != null && el('p', {}, 'Calificación: ', ratingStars(snapshot.rating)), evidence,
      imagePath && !evidence && muted('Imagen del contenido no disponible.'),
      !Object.keys(snapshot).length && muted('Este reporte no conserva una copia del contenido.'),
      snapshot.igdbId && link('Abrir la reseña', 'game?id=' + encodeURIComponent(snapshot.igdbId) + '&review=' + encodeURIComponent(report.target_id))),
    report.status !== 'PENDING' && section('Resolución', el('p', {}, states[report.status], reviewer && ' por ', reviewer, reviewed && ' · ' + reviewed),
      el('p', {}, report.admin_note || 'Sin nota de moderación.')) );
}

async function reportPreview(report, get) {
  const snapshot = report.target_snapshot || {};
  const kind = targets[report.target_type] || 'Contenido';
  const reason = reasonNames[report.reason] || 'Otro motivo';
  const date = reportDate(report.created_at);
  const subject = snapshot.username ? '@' + snapshot.username : snapshot.title || snapshot.name;
  return el('article', { class: 'case-preview' },
    el('div', { class: 'case-meta' }, el('span', {}, ['Reporte #' + report.id, date].filter(Boolean).join(' · ')),
      el('strong', { class: 'case-status', 'data-state': report.status }, states[report.status] || 'Estado no disponible')),
    el('h3', {}, kind + (subject ? ': ' + subject : ' #' + report.target_id)),
    el('div', { class: 'admin-people-row' },
      await personCard(get, report.reporter_auth_id, {}, 'Reporta'),
      await personCard(get, snapshot.authId, snapshot, 'Reportado')),
    el('p', {}, el('strong', {}, 'Motivo: '), reason),
    el('p', { class: 'case-excerpt' }, el('strong', {}, 'Denuncia: '), report.description?.trim() || 'Sin descripción adicional.'),
    snapshot.content && el('blockquote', { class: 'case-excerpt' }, snapshot.content),
    report.status !== 'PENDING' && report.admin_note && el('p', { class: 'case-excerpt' }, el('strong', {}, 'Nota de moderación: '), report.admin_note),
    link('Ver reporte #' + report.id + ' →', path({ report: report.id }), 'case-open'));
}

async function reports({ query, get, request, go }) {
  const root = 'moderation/admin/reports';
  const id = query.get('report');
  if (id) {
    const endpoint = root + '/' + encodeURIComponent(id);
    const { data } = await get(endpoint);
    const { availableActions, suspensionDurations, ...record } = data;
    return panel(heading('Reporte #' + id), jump('Volver a reportes', { status: record.status }), await reportDetail(record, get), availableActions.length > 0 && heading('Acciones disponibles'), chooseAction(availableActions.map(type => [type, labels[type]]), type =>
      form(labels[type], async ({ note, duration }) => {
        if (!await confirmDialog(labels[type] + ' en el reporte #' + id + '?')) return;
        await request(endpoint + (type === 'DISMISS_REPORT' ? '/dismiss' : '/actions'),
          { method: 'POST', body: { actionType: type, note, duration } });
        go(path({ report: id }));
      }, type === 'SUSPEND_USER' && suspensionField(suspensionDurations),
      field('Nota opcional', 'note', { maxlength: 2000 }))));
  }
  const status = query.get('status') || 'PENDING';
  const { data } = await get(root, { status, page: query.get('page') || 1 });
  return panel(heading('Reportes'), el('nav', { class: 'admin-tabs', 'aria-label': 'Estado del reporte' }, ['PENDING','ACTION_TAKEN','DISMISSED','ALL'].map(s => el('a', { href: '#/' + path({ status: s }), 'aria-current': s === status ? 'page' : undefined }, labels[s]))),
    data.reports.length ? el('div', { class: 'case-list' }, await Promise.all(data.reports.map(report => reportPreview(report, get)))) : muted('No hay reportes.'),
    data.pagination.previousPage && jump('Anterior', { status, page: data.pagination.previousPage }),
    data.pagination.nextPage && jump('Siguiente', { status, page: data.pagination.nextPage }));
}

function accountState(account) {
  if (account.accountStatus === 'BANNED') return el('strong', {}, 'Cuenta baneada permanentemente');
  if (account.accountStatus === 'SUSPENDED') {
    const end = account.suspendedUntil;
    if (!end || new Date(end).getTime() > Date.now()) {
      return el('strong', {}, end ? 'Cuenta suspendida hasta el ' + reportDate(end) : 'Cuenta suspendida');
    }
    if (Number.isFinite(Date.parse(end))) return muted('Cuenta activa · Suspensión finalizada');
  }
  return muted(account.accountStatus === 'ACTIVE' ? 'Cuenta activa' : 'Estado no disponible');
}

async function users({ query, get, request, go }) {
  const tab = query.get('tab');
  const id = query.get('id');
  const search = form('Buscar', ({ q }) => { go(path({ tab, q })); }, field('Nombre de usuario', 'q', { required: true, value: query.get('q') }));
  if (tab === 'notifications' && query.get('broadcast') === '1') {
    return panel(heading('Notificación para todos los usuarios'),
      jump('Enviar a un usuario', { tab }),
      form('Enviar a todos', async body => {
        if (!await confirmDialog('¿Seguro que quieres enviar esta notificación a todos los usuarios?')) return;
        const result = await request('notifications/broadcast', { method: 'POST', body: { ...body, type: 'ADMIN' } });
        const recipients = result?.data?.recipients ?? 0;
        return 'Notificación enviada a ' + recipients + ' usuario' + (recipients === 1 ? '' : 's') + '.';
      },
      field('Título', 'title', { required: true, maxlength: 140 }),
      field('Mensaje', 'body', { required: true, maxlength: 1000 })));
  }
  if (!id) {
    const rows = query.has('q') ? (await get('auth/users/admin/search', { q: query.get('q') })).data : [];
    const cards = rows.map(user => {
      const avatar = el('span', { class: 'user-avatar', 'aria-hidden': 'true' }, (user.name || user.username).trim().charAt(0).toUpperCase());
      loadProtectedImage(profileImagePath(user)).then(url => {
        if (!url) return;
        const release = () => releaseObjectUrl(url);
        avatar.replaceChildren(el('img', { src: url, alt: '', onload: release, onerror: () => {
          release();
          avatar.textContent = user.username.charAt(0).toUpperCase();
        } }));
      });
      const identity = link(el('span', { class: 'user-card' }, avatar,
        el('span', { class: 'user-card-copy' }, el('strong', {}, user.name || user.username), el('span', { class: 'muted' }, '@' + user.username))),
        path({ tab, id: user.authId, q: query.get('q') }), 'user-card-link');
      if (tab === 'notifications') return identity;
      return el('article', { class: 'admin-account-result' }, identity, accountState(user));
    });
    return panel(heading(tab === 'notifications' ? 'Seleccionar destinatario' : 'Usuarios'),
      tab === 'notifications' && link('Enviar a todos los usuarios →', path({ tab, broadcast: 1 }), 'menu-link'),
      search, el('div', { class: 'admin-user-results' }, cards),
      query.has('q') && !rows.length && muted('No se encontraron usuarios.'));
  }
  const base = 'auth/admin/users/' + encodeURIComponent(id);
  const [user, status] = await Promise.all([get('auth/users/admin/users/' + encodeURIComponent(id)), get(base + '/status')]);
  if (tab === 'notifications') {
    return panel(heading('Notificación para @' + user.data.username), jump('Cambiar destinatario', { tab, q: query.get('q') || user.data.username }),
      form('Enviar notificación', async body => {
        await request('notifications', { method: 'POST', body: { ...body, type: 'ADMIN', recipientAuthId: id } });
        return 'Notificación enviada a @' + user.data.username;
      },
      field('Título', 'title', { required: true, maxlength: 140 }), field('Mensaje', 'body', { required: true, maxlength: 1000 })));
  }
  const account = user.data;
  const state = { ...account, ...status.data };
  const profilePath = 'profile?username=' + encodeURIComponent(account.username);
  return panel(jump('Volver a la búsqueda', { tab, q: query.get('q') || account.username }),
    heading(link(account.name || account.username, profilePath)), link('@' + account.username, profilePath),
    el('section', { class: 'report-section' }, el('h3', {}, 'Cuenta'),
      accountState(state), el('p', {}, account.role === 'ADMIN' ? 'Administrador' : 'Usuario'),
      account.email && el('p', {}, account.email, account.emailVerified ? ' · Correo verificado' : ' · Correo sin verificar'),

      state.moderationReason && el('p', {}, 'Motivo registrado: ' + state.moderationReason)),
    account.role === 'ADMIN' ? muted('Las cuentas de administrador no se pueden sancionar.') : accountActions(id, account.username, request, () => go(path({ tab, id, q: query.get('q') || account.username }))));
}

export async function admin(ctx) {
  const tabs = { reports: 'Reportes', users: 'Usuarios', notifications: 'Notificaciones', stats: 'Estadísticas' };
  const tab = ctx.query.get('tab') || 'reports';
  let view;
  if (tab === 'users' || tab === 'notifications') view = await users(ctx);
  else if (tab === 'stats') view = await statsDashboard(ctx.get);
  else view = await reports(ctx);
  return [title('Panel de administración'), el('nav', { class: 'admin-tabs', 'aria-label': 'Administración' },
    Object.entries(tabs).map(([key,label]) => el('a', { href: '#/' + path({ tab: key }), 'aria-current': key === tab ? 'page' : undefined }, label))), view];
}
