const configuredApiBase = globalThis.__GAMETRACKER_API_BASE__;

// Nginx sirve el cliente y reenvía /api al Gateway. Se puede sobrescribir
// antes de cargar los módulos con __GAMETRACKER_API_BASE__.
const defaultApiBase = typeof location !== 'undefined'
  ? location.origin
  : 'http://127.0.0.1:8080';

export const apiBase = (configuredApiBase || defaultApiBase).replace(/\/+$/, '');
