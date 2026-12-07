import { confirmDialog, el, field, form } from '../components.js?v=3';

export function chooseAction(options, renderForm) {
  if (!options.length) return null;
  const fields = el('div', {});
  const picker = el('select', { onchange: () => {
    fields.replaceChildren();
    const option = options.find(([value]) => value === picker.value);
    if (option) fields.append(renderForm(...option));
  } }, el('option', { value: '' }, 'Selecciona una acción'),
  options.map(([value, label]) => el('option', { value }, label)));
  return el('section', {}, el('label', { class: 'field' }, 'Acción de moderación', picker), fields);
}

const suspensionDays = { '1_DAY': 1, '3_DAYS': 3, '7_DAYS': 7, '30_DAYS': 30 };

export function suspensionField(durations = Object.keys(suspensionDays)) {
  return el('label', { class: 'field' }, 'Duración de la suspensión',
    el('select', { name: 'duration', required: true },
      el('option', { value: '' }, 'Selecciona la duración'),
      durations.map(value => {
        const days = Number.parseInt(value, 10);
        return el('option', { value }, days === 1 ? '1 día' : days + ' días');
      })));
}

export function accountActions(id, username, request, refresh) {
  const base = 'auth/admin/users/' + encodeURIComponent(id);
  const commands = [['suspend','Suspender temporalmente'], ['ban','Banear permanentemente'], ['unban','Retirar sanción'], ['profile-photo','Eliminar foto de perfil']];
  return chooseAction(commands, (cmd, label) =>
    form(label, async ({ reason, duration }) => {
      const days = suspensionDays[duration];
      if (cmd === 'suspend' && !days) throw new Error('Selecciona la duración de la suspensión.');
      const period = days ? ' por ' + days + (days === 1 ? ' día' : ' días') : '';
      if (!await confirmDialog(label + ': @' + username + period + '?')) return;
      await request(base + '/' + cmd, { method: cmd === 'profile-photo' ? 'DELETE' : 'PATCH',
        body: { reason, suspendedUntil: days && new Date(Date.now() + days * 86400000).toISOString() } });
      refresh();
    }, cmd === 'suspend' && suspensionField(),
    ['ban','suspend'].includes(cmd) && field('Motivo opcional', 'reason', { maxlength: 2000 })));
}
