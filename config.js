const configuredApiBase = globalThis.__GAMETRACKER_API_BASE__;
const hostname = typeof location !== 'undefined' ? location.hostname : 'localhost';
const protocol = typeof location !== 'undefined' ? location.protocol : 'http:';
const isLocalHost = !hostname || hostname === 'localhost' || hostname === '127.0.0.1';

// En local mantiene el Gateway del equipo. En una prueba LAN asume el mismo
// host que sirve el frontend y el puerto 8080 del Gateway. Producción puede
// sobrescribirlo antes de cargar los módulos con __GAMETRACKER_API_BASE__.
const defaultApiBase = isLocalHost
  ? 'http://127.0.0.1:8080'
  : `${protocol}//${hostname}:8080`;

export const apiBase = (configuredApiBase || defaultApiBase).replace(/\/+$/, '');
