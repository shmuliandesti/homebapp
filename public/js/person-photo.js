import { _t } from './i18n.js';
// Small photos stay in the existing encrypted member record, never at a public URL.
export const PHOTO_MAX_BYTES = 8 * 1024 * 1024;
export const PHOTO_MAX_LENGTH = 64 * 1024;
export function safePhoto(value) {
  return typeof value === 'string' && value.length <= PHOTO_MAX_LENGTH && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value) ? value : '';
}
export function photoFileError(file) {
  if (!file || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return _t('Choose a JPG, PNG or WebP picture.');
  if (file.size > PHOTO_MAX_BYTES) return _t('Choose a picture smaller than 8 MB.');
  return '';
}
export async function preparePhoto(file) {
  const error = photoFileError(file); if (error) throw new Error(error);
  const url = URL.createObjectURL(file);
  try {
    const image = new Image(); image.src = url; await image.decode();
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 192;
    const ctx = canvas.getContext('2d'); if (!ctx) throw new Error(_t('This device could not prepare the picture.'));
    const edge = Math.min(image.naturalWidth, image.naturalHeight);
    if (!edge) throw new Error(_t('This picture could not be opened.'));
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 192, 192);
    ctx.drawImage(image, (image.naturalWidth - edge) / 2, (image.naturalHeight - edge) / 2, edge, edge, 0, 0, 192, 192);
    const result = safePhoto(canvas.toDataURL('image/jpeg', .8));
    if (!result) throw new Error(_t('Choose a simpler or smaller picture.'));
    return result;
  } finally { URL.revokeObjectURL(url); }
}

export const photosEnabled = (family) => family?.photoIcons === true;
export const canManagePhotos = (viewer) => viewer?.role === 'parent';
export const visiblePhoto = (member, family) => photosEnabled(family) ? safePhoto(member?.photo) : '';
