import { data, segment } from '../../domain/api.js?v=9';
import { session } from '../../domain/session.js';
import { action, confirmDialog, el, link, muted, title } from '../components.js?v=3';
import { loadProtectedImage, profileImagePath } from '../profile-image.js';

function initials(user) {
  const value = user.name?.trim() || user.username?.trim() || '?';
  return value.split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
}

async function profileAvatar(user, className = 'profile-avatar') {
  const imageUrl = await loadProtectedImage(profileImagePath(user));
  const avatar = el('div', { class: className, 'aria-hidden': 'true' }, initials(user));
  if (imageUrl) avatar.prepend(el('img', { src: imageUrl, alt: '' }));
  return avatar;
}

function section(heading, content) {
  return el('section', { class: 'profile-section' }, el('h2', {}, heading), content);
}

async function friendCard(friend) {
  const card = el('article', { class: 'profile-friend' },
    await profileAvatar(friend, 'profile-friend-avatar'),
    el('div', {},
      el('strong', {}, friend.name || 'Usuario'),
      friend.username ? el('p', { class: 'muted' }, '@' + friend.username) :
        el('p', { class: 'muted' }, 'Perfil no disponible')));
  return friend.username ?
    link(card, 'profile?username=' + segment(friend.username), 'profile-friend-link') : card;
}

function requestId(request) {
  return request?.id ?? request?.requestId;
}

function requestUserId(request, direction) {
  return direction === 'incoming'
    ? request.requester_auth_id || request.requesterAuthId
    : request.receiver_auth_id || request.receiverAuthId;
}

async function loadRequestProfiles(get, requests, direction) {
  return Promise.all(requests.map(async request => {
    const authId = requestUserId(request, direction);
    if (!authId) return null;
    try {
      return {
        ...data(await get('auth/users/' + segment(authId) + '/profile')),
        request,
        requestDirection: direction
      };
    } catch {
      return { authId, request, requestDirection: direction };
    }
  })).then(results => results.filter(Boolean));
}

function operationButton(label, task, go, message, path = 'friends', className = 'secondary', confirmation) {
  const button = action(label, async () => {
    if (confirmation && !await confirmDialog(confirmation)) return;
    button.disabled = true;
    message.textContent = '';
    message.className = 'message profile-action-message';
    try {
      await task();
      go(path);
    } catch (error) {
      button.disabled = false;
      message.className = 'message error profile-action-message';
      message.textContent = error.message;
    }
  }, className);
  return button;
}

async function requestCard(user, request, direction, requestApi, go) {
  const message = el('p', { class: 'message profile-action-message', role: 'status', 'aria-live': 'polite' });
  const authId = requestUserId(request, direction);
  const id = requestId(request);
  const buttons = direction === 'incoming' ? [
    operationButton('Aceptar', () => requestApi('friends/requests/' + encodeURIComponent(id) + '/accept', { method: 'PUT' }), go, message),
    operationButton('Rechazar', () => requestApi('friends/requests/' + encodeURIComponent(id) + '/reject', { method: 'PUT' }), go, message, 'friends', 'secondary', '¿Seguro que quieres rechazar esta solicitud de amistad?')
  ] : [
    operationButton('Cancelar solicitud', () => requestApi('friends/requests/' + encodeURIComponent(id), { method: 'DELETE' }), go, message, 'friends', 'secondary', '¿Seguro que quieres cancelar esta solicitud de amistad?')
  ];
  return el('article', { class: 'profile-request' },
    await profileAvatar(user, 'profile-friend-avatar'),
    el('div', { class: 'profile-request-copy' },
      el('strong', {}, user.name || 'Usuario'),
      user.username ? el('p', { class: 'muted' }, '@' + user.username) :
        el('p', { class: 'muted' }, authId ? 'Usuario de GameTracker' : 'Perfil no disponible')),
    el('div', { class: 'profile-request-actions' }, buttons),
    message);
}

async function loadFriendProfiles(get, friends) {
  const ids = friends.map(friend => friend.friend_auth_id || friend.friendAuthId).filter(Boolean);
  return (await Promise.all(ids.map(async authId => {
    try {
      return data(await get('auth/users/' + segment(authId) + '/profile'));
    } catch {
      return { authId };
    }
  }))).filter(Boolean);
}

export async function friends({ get, request, go }) {
  const profile = data(await get('auth/users/' + segment(session.user.username)));
  const friendResult = await get('friends/user/' + encodeURIComponent(profile.authId) + '/');
  const friendRecords = data(friendResult);
  const [incomingResult, outgoingResult] = await Promise.allSettled([
    request('friends/requests/incoming', { query: { page: 1, limit: 50 } }),
    request('friends/requests/outgoing', { query: { page: 1, limit: 50 } })
  ]);
  const incoming = incomingResult.status === 'fulfilled' ? data(incomingResult.value) : [];
  const outgoing = outgoingResult.status === 'fulfilled' ? data(outgoingResult.value) : [];
  const [incomingProfiles, outgoingProfiles, friendProfiles] = await Promise.all([
    loadRequestProfiles(get, incoming, 'incoming'),
    loadRequestProfiles(get, outgoing, 'outgoing'),
    loadFriendProfiles(get, friendRecords)
  ]);
  const unavailable = incomingResult.status === 'rejected' || outgoingResult.status === 'rejected';

  return el('article', { class: 'friends-page' },
    link('Volver al perfil', 'profile'),
    title('Amistades'),
    muted('Administra tus solicitudes y consulta los perfiles de tus amigos.'),
    unavailable && el('p', { class: 'message error' }, 'No se pudieron cargar todas las solicitudes de amistad.'),
    section('Amigos', friendProfiles.length ?
      el('div', { class: 'profile-friends' }, await Promise.all(friendProfiles.map(friendCard))) :
      muted('TodavÃ­a no tienes amistades aceptadas.')),
    section('Solicitudes recibidas', incomingProfiles.length ?
      el('div', { class: 'profile-requests' }, await Promise.all(incomingProfiles.map(item =>
        requestCard(item, item.request, 'incoming', request, go)))) :
      muted('No tienes solicitudes recibidas.')),
    section('Solicitudes enviadas', outgoingProfiles.length ?
      el('div', { class: 'profile-requests' }, await Promise.all(outgoingProfiles.map(item =>
        requestCard(item, item.request, 'outgoing', request, go)))) :
      muted('No tienes solicitudes enviadas.')),
    );
}
