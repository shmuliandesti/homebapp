import { _t } from './i18n.js';
// Brain Dump pictures (Dec 27). A parent takes or chooses a picture and says what it is for; the picture
// is sent once to the assistant to be read, and what it finds comes back as proposals to tick and save.
// Rules here are plain data and functions so a native app can mirror them; only prepareScan touches the page.
export const PURPOSES = [
  { key: 'events', label: _t('School or events'), hint: _t('Add dated events from a notice or school calendar'), ask: _t('Add the dated events in this picture to the calendar.') },
  { key: 'meals', label: _t('Meal plan'), hint: _t('Plan the dishes in this picture'), ask: _t('Plan meals from this picture.') },
  { key: 'recipe', label: _t('New recipe'), hint: _t('Save the recipe in this picture'), ask: _t('Save the recipe in this picture.') },
  { key: 'inventory', label: _t('Fridge or pantry'), hint: _t('Add the visible food to Inventory'), ask: _t('Add the visible food in this picture to Inventory.') },
  { key: 'coupon', label: _t('Coupon'), hint: _t('Add this coupon to Coupons'), ask: _t('Add the coupon in this picture.') },
];
export const purposeOf = (key) => PURPOSES.find((p) => p.key === key) || null;
/** The words sent with the picture: what the person typed, else the purpose's own request. */
export const askText = (key, typed) => String(typed || '').trim() || (purposeOf(key) ? purposeOf(key).ask : '');
/** School notices keep only printed end times, not the usual event duration fallback. */
export const eventEnd = (a) => a.allDay ? '' : (a.end || (a.printedEndOnly ? '' : null));

export const SCAN_MAX_BYTES = 15 * 1024 * 1024;   // the file picked on the phone
export const SCAN_EDGE = 1600;                    // longest side sent, enough to read small print
export function scanFileError(file) {
  if (!file) return _t('Choose a picture.');
  if (!/^image\//.test(file.type || '')) return _t('Choose a picture file.');
  if (file.size > SCAN_MAX_BYTES) return _t('That picture is too large. Try taking it again.');
  return '';
}
/** The size to draw a picture at so its longest side is at most SCAN_EDGE (never enlarged). */
export function fitSize(w, h, edge = SCAN_EDGE) {
  const k = Math.min(1, edge / Math.max(w, h, 1));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}
/** A saved coupon is still good on a day when it has no expiry or the expiry has not passed. */
export const couponActive = (c, today) => !c.expires || c.expires >= today;
export const sortCoupons = (rows) => [...rows].sort((a, b) => (a.expires || '9999') < (b.expires || '9999') ? -1 : (a.expires || '9999') > (b.expires || '9999') ? 1 : (a.updatedAt || 0) - (b.updatedAt || 0));

export async function prepareScan(file) {
  const error = scanFileError(file); if (error) throw new Error(error);
  const url = URL.createObjectURL(file);
  try {
    const image = new Image(); image.src = url; await image.decode();
    if (!image.naturalWidth || !image.naturalHeight) throw new Error(_t('This picture could not be opened.'));
    const { w, h } = fitSize(image.naturalWidth, image.naturalHeight);
    const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d'); if (!ctx) throw new Error(_t('This device could not prepare the picture.'));
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); ctx.drawImage(image, 0, 0, w, h);
    const blob = await new Promise((done) => canvas.toBlob(done, 'image/jpeg', 0.82));
    if (!blob) throw new Error(_t('This device could not prepare the picture.'));
    return blob;
  } finally { URL.revokeObjectURL(url); }
}
