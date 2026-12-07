import { apiBase } from '../../config.js';
import { session } from './session.js';

export const segment = value => encodeURIComponent(value);

export async function api(path, { method = 'GET', body, signal, query, auth = true } = {}) {
  const url = new URL('/api/' + path, apiBase);
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== '') url.searchParams.set(key, value);
  }
  const headers = new Headers({ Accept: 'application/json' });
  if (auth && session.token) headers.set('Authorization', 'Bearer ' + session.token);
  if (body !== undefined) {
    const isMultipart = typeof FormData !== 'undefined' &&
      (body instanceof FormData || Object.prototype.toString.call(body) === '[object FormData]');
    if (isMultipart) {
      // El navegador agrega automáticamente el boundary del multipart.
    } else {
      headers.set('Content-Type', 'application/json');
      body = JSON.stringify(body);
    }
  }
  let response;
  try {
    response = await fetch(url, { method, headers, body, signal });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('No se pudo conectar con GameTracker. Comprueba que el API Gateway esté disponible.');
  }
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    if ([401, 403].includes(response.status) && headers.has('Authorization')) {
      session.clear();
      session.setNotice('Por favor, vuelve a iniciar sesión.');
      location.hash = '#/login';
    }
    throw Object.assign(new Error(result?.message || 'La solicitud falló (' + response.status + ').'), {
      status: response.status
    });
  }
  return result;
}

export const items = result => result?.results ?? [];

export const data = result => result?.data ?? [];
