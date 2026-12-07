import { session } from '../../domain/session.js';
import { action, confirmDialog, el, field, form, link, muted, panel, title } from '../components.js?v=3';
import { IMAGE_UPLOAD_HELP, isAllowedProfileImage, isImageTooLarge, loadProtectedImage, profileImagePath } from '../profile-image.js';

function initials(user) {
  return (user.name?.trim() || user.username?.trim() || '?').split(/\s+/).slice(0, 2)
    .map(part => part[0]).join('').toUpperCase();
}

async function accountHeader() {
  const avatar = el('div', { class: 'settings-avatar', 'aria-hidden': 'true' }, initials(session.user));
  const imageUrl = await loadProtectedImage(profileImagePath(session.user));
  if (imageUrl) avatar.prepend(el('img', { src: imageUrl, alt: '' }));
  return el('div', { class: 'settings-account' }, avatar,
    el('strong', {}, session.user.name || session.user.username),
    session.user.username && el('span', { class: 'muted' }, '@' + session.user.username));
}

function password(label, name, autocomplete = 'current-password') {
  return field(label, name, { type: 'password', minlength: 8, maxlength: 30, autocomplete, required: true });
}

function editor(label, content) {
  return el('details', { class: 'settings-editor' }, el('summary', {}, label), content);
}

function photoForm(request, go) {
  const message = el('p', { class: 'message', role: 'status', 'aria-live': 'polite' });
  const input = el('input', { name: 'image', type: 'file', accept: 'image/jpeg,image/png', required: true });
  const submit = el('button', { type: 'submit' }, 'Actualizar fotografía');
  const remove = action('Eliminar fotografía', async () => {
    if (!await confirmDialog('¿Seguro que quieres eliminar tu fotografía de perfil?')) return;
    remove.disabled = true;
    try { await request('auth/me/profile-image', { method: 'DELETE' }); go('settings?updated=' + Date.now()); }
    catch (error) { message.className = 'message error'; message.textContent = error.message; remove.disabled = false; }
  }, 'secondary');
  return el('form', { class: 'profile-photo-form', onsubmit: async event => {
    event.preventDefault();
    const file = new FormData(event.currentTarget).get('image');
    if (!(file instanceof File) || !file.size) { message.className = 'message error'; message.textContent = 'Selecciona una imagen antes de continuar.'; return; }
    if (!isAllowedProfileImage(file)) { message.className = 'message error'; message.textContent = 'La imagen debe estar en formato JPG o PNG.'; return; }
    if (isImageTooLarge(file)) { message.className = 'message error'; message.textContent = 'La imagen no puede superar los 5 MB.'; return; }
    const body = new FormData(); body.append('image', file); submit.disabled = true; remove.disabled = true;
    try { const result = await request('auth/me/profile', { method: 'PATCH', body }); if (result.user) session.user = result.user; go('settings?updated=' + Date.now()); }
    catch (error) { message.className = 'message error'; message.textContent = error.message; submit.disabled = false; remove.disabled = false; }
  } }, el('label', { class: 'field' }, 'Selecciona una imagen', input), muted(IMAGE_UPLOAD_HELP), el('div', { class: 'actions' }, submit, remove), message);
}

export async function settings({ request, go }) {
  const usernameForm = form('Actualizar username', async ({ username }) => {
    const result = await request('auth/username', { method: 'PUT', body: { username } });
    if (result.user) session.user = result.user;
    go('settings?updated=' + Date.now());
    return 'Username actualizado correctamente.';
  }, field('Nombre de usuario', 'username', {
    value: session.user.username,
    autocomplete: 'username', minlength: 3, maxlength: 25, required: true
  }));
  const verification = session.user.emailVerified
    ? muted('Tu correo ya está verificado.')
    : el('div', {}, muted('Ingresa el código enviado a ' + session.user.email + '.'),
      form('Verificar', async values => { await request('auth/email-verification/verify', { method: 'POST', body: values }); session.user = (await request('auth/me')).user; go('settings'); },
        field('Código de seis dígitos', 'code', { autocomplete: 'one-time-code', inputmode: 'numeric', pattern: '[0-9]{6}', maxlength: 6, required: true })),
      form('Reenviar código', async () => (await request('auth/email-verification/resend', { method: 'POST' })).message));
  const passwordChange = form('Cambiar contraseña', async ({ newPassword, confirmation, currentPassword }) => {
    if (newPassword !== confirmation) throw new Error('Las contraseñas deben coincidir.');
    return (await request('auth/change-password', { method: 'PUT', body: { currentPassword, newPassword } })).message || 'Contraseña actualizada.';
  }, password('Contraseña actual', 'currentPassword'), password('Nueva contraseña', 'newPassword', 'new-password'), password('Confirmar contraseña', 'confirmation', 'new-password'));
  const currentImage = await loadProtectedImage(profileImagePath(session.user));
  const currentPhoto = currentImage
    ? el('img', { class: 'settings-current-photo', src: currentImage, alt: 'Fotografía de perfil actual' })
    : el('p', { class: 'settings-current-value' }, 'No tienes una fotografía de perfil configurada.');
  return el('article', { class: 'settings-page' }, link('Volver al catálogo', 'home'), panel(title('Configuración'),
    await accountHeader(),
    el('section', { class: 'profile-section' }, el('h2', {}, 'Nombre de usuario'),
      session.user.username && el('p', { class: 'settings-current-value' }, '@' + session.user.username),
      editor('Editar nombre de usuario', usernameForm)),
    el('section', { class: 'profile-section' }, el('h2', {}, 'Fotografía de perfil'),
      currentPhoto,
      editor('Editar fotografía', photoForm(request, go))),
    el('section', { class: 'profile-section' }, el('h2', {}, 'Verificar correo electrónico'), verification),
    el('section', { class: 'profile-section' }, el('h2', {}, 'Cambiar contraseña de acceso'),
      el('p', { class: 'settings-current-value' }, 'Mantén tu cuenta protegida con una contraseña segura.'),
      editor('Cambiar contraseña', passwordChange))));
}
