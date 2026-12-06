import { el, link } from './components.js';

export function pageNumber(query) {
  const page = Number(query.get('page') || 1);
  return Number.isSafeInteger(page) && page > 0 ? page : 1;
}

export function pagination(meta, route) {
  if (!meta) return null;
  return el('nav', { class: 'pagination', 'aria-label': 'Paginación' },
    meta.hasPreviousPage && link('Anterior', route + '?page=' + meta.previousPage, 'secondary'),
    el('span', {}, meta.totalPages ? `Página ${meta.page} de ${meta.totalPages} · ${meta.total} resultados` : '0 resultados'),
    meta.hasNextPage && link('Siguiente', route + '?page=' + meta.nextPage, 'secondary'));
}
