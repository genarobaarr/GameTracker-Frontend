import { apiBase } from '../../config.js';
import { session } from '../domain/session.js';

const allowedImageTypes = new Set(['image/jpeg', 'image/png']);
export const MAX_IMAGE_UPLOAD_BYTES = 5 * 1024 * 1024;
export const IMAGE_UPLOAD_HELP = 'Máximo 5 MB. Formatos permitidos: JPG o PNG.';

export function isAllowedProfileImage(file) {
  return Boolean(file?.size && allowedImageTypes.has(file.type));
}

export function isImageTooLarge(file) {
  return Boolean(file?.size > MAX_IMAGE_UPLOAD_BYTES);
}

export async function loadProtectedImage(path) {
  if (!path) return null;

  try {
    const url = new URL(path, apiBase);
    // The API returns the same URL after an update. Avoid showing a cached
    // previous image (or cached 404) when the profile was just changed.
    url.searchParams.set('_gt', Date.now().toString());
    const response = await fetch(url, {
      headers: { Authorization: 'Bearer ' + session.token },
      cache: 'no-store'
    });
    if (!response.ok) return null;

    const blob = await response.blob();
    return blob.size ? URL.createObjectURL(blob) : null;
  } catch {
    return null;
  }
}

export function profileImagePath(user) {
  return user?.profileImage || null;
}

export function releaseObjectUrl(url) {
  if (url?.startsWith('blob:')) URL.revokeObjectURL(url);
}
