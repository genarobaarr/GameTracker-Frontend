export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.flat(Infinity).filter(child => child != null && child !== false));
  return node;
}

export const link = (label, path, className) => el('a', { href: '#/' + path, class: className }, label);
export const muted = text => el('p', { class: 'muted' }, text);
export const title = text => el('h1', {}, text);
export const panel = (...children) => el('section', { class: 'panel' }, children);

export function ratingStars(value, className = 'rating-stars') {
  const rating = Math.max(0, Math.min(5, Math.round(Number(value) || 0)));
  return el('span', { class: className, role: 'img', 'aria-label': rating + ' de 5 estrellas' },
    el('span', { 'aria-hidden': 'true' }, '★'.repeat(rating) + '☆'.repeat(5 - rating)));
}

export function confirmDialog(message, { title = 'Confirmar acción', confirmLabel = 'Confirmar', cancelLabel = 'Cancelar' } = {}) {
  return new Promise(resolve => {
    const cancel = el('button', { type: 'button', class: 'secondary' }, cancelLabel);
    const confirm = el('button', { type: 'button' }, confirmLabel);
    const close = value => {
      document.removeEventListener('keydown', onKeydown);
      dialog.remove();
      resolve(value);
    };
    const onKeydown = event => {
      if (event.key === 'Escape') close(false);
    };
    cancel.addEventListener('click', () => close(false));
    confirm.addEventListener('click', () => close(true));
    const dialog = el('div', { class: 'confirm-dialog-backdrop' },
      el('section', { class: 'confirm-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'confirm-dialog-title' },
        el('h2', { id: 'confirm-dialog-title' }, title),
        el('p', {}, message),
        el('div', { class: 'confirm-dialog-actions' }, cancel, confirm)));
    dialog.addEventListener('click', event => {
      if (event.target === dialog) close(false);
    });
    document.addEventListener('keydown', onKeydown);
    document.body.append(dialog);
    confirm.focus();
  });
}

function buttonIcon(label) {
  if (typeof label !== 'string') return;
  if (label === 'Buscar') return 'search';

  if (/^Eliminar(?: |$)/.test(label)) return 'delete';
}

export const action = (label, onclick, className = 'secondary') =>
  el('button', { type: 'button', class: className, 'data-icon': buttonIcon(label), onclick },
    label === 'Cerrar sesión' && el('img', { class: 'logout-icon', src: './src/resources/cerrarSesion.png', alt: '', width: 24, height: 24 }), label);

export function field(label, name, attrs = {}) {
  return el('label', { class: 'field' }, label, el('input', { name, ...attrs }));
}

export function form(label, submit, ...fields) {
  const message = el('p', { class: 'message', role: 'status', 'aria-live': 'polite' });
  const button = el('button', { type: 'submit', 'data-icon': buttonIcon(label) }, label);
  return el('form', { onsubmit: async event => {
    event.preventDefault();
    if (button.disabled) return;
    button.disabled = true;
    button.textContent = 'Procesando…';
    message.textContent = '';
    try {
      const feedback = await submit(Object.fromEntries(new FormData(event.currentTarget)));
      if (feedback) {
        message.className = 'message success';
        message.textContent = feedback;
      }
    } catch (error) {
      message.className = 'message error';
      message.textContent = error.message;
    } finally {
      button.disabled = false;
      button.textContent = label;
    }
  } }, fields, button, message);
}
