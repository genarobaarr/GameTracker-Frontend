import { action, confirmDialog, el, muted } from './components.js?v=3';

export const reasons = [
  ['SPAM', 'Spam'],
  ['OFFENSIVE_CONTENT', 'Contenido ofensivo'],
  ['HARASSMENT', 'Acoso'],
  ['HATE_SPEECH', 'Discurso de odio'],
  ['SEXUAL_CONTENT', 'Contenido sexual'],
  ['VIOLENCE', 'Violencia'],
  ['SPOILER', 'Spoiler'],
  ['FAKE_PROFILE', 'Perfil falso'],
  ['INAPPROPRIATE_IMAGE', 'Imagen inapropiada'],
  ['OTHER', 'Otro']
];

export function reportMenu(targetType, targetId, request) {
  const message = el('p', { class: 'message', role: 'status', 'aria-live': 'polite' });
  const button = el('button', { type: 'submit' }, 'Enviar reporte');
  const form = el('form', { class: 'report-form', onsubmit: async event => {
    event.preventDefault();
    const submittedForm = event.currentTarget;
    const values = new FormData(submittedForm);
    if (!await confirmDialog(targetType === 'USER' ? '¿Seguro que quieres reportar este perfil?' : '¿Seguro que quieres reportar este contenido?')) return;
    button.disabled = true;
    try {
      await request('moderation/reports', { method: 'POST', body: {
        targetType, targetId: String(targetId), reason: values.get('reason'), description: values.get('description')?.trim() || undefined
      } });
      message.className = 'message success';
      message.textContent = 'Reporte enviado correctamente.';
      submittedForm.reset();
    } catch (error) {
      message.className = 'message error';
      message.textContent = error.message;
    } finally { button.disabled = false; }
  } },
    el('label', { class: 'field' }, 'Motivo', el('select', { name: 'reason', required: true },
      el('option', { value: '', disabled: true, selected: true }, 'Selecciona un motivo'),
      reasons.map(([value, label]) => el('option', { value }, label)))),
    el('label', { class: 'field' }, 'Descripción (opcional)', el('textarea', { name: 'description', rows: 3, maxlength: 2000 })),
    button, message);
  return el('details', { class: 'report-menu' },
    el('summary', { 'aria-label': targetType === 'USER' ? 'Reportar perfil' : 'Reportar contenido' }, targetType === 'USER' ? 'Reportar perfil' : '•••'),
    el('div', { class: 'report-menu-panel' }, form));
}
