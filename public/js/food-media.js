import { _t } from './i18n.js';
// Prepare Food Dump media locally. Videos never leave the device: a few clear frames are sent instead.
import { prepareScan, fitSize } from './brain-photo.js';

export const FOOD_VIDEO_MAX_BYTES = 80 * 1024 * 1024;
export const FOOD_MEDIA_SOURCES = [
  { key: 'camera', label: _t('Take picture'), icon: 'camera', accept: 'image/*', capture: 'environment' },
  { key: 'video', label: _t('Record video'), icon: 'video', accept: 'video/*', capture: 'environment' },
  { key: 'upload', label: _t('Upload'), icon: 'upload', accept: 'image/*,video/*', capture: '' },
];
const blobJpeg = (canvas) => new Promise((done) => canvas.toBlob(done, 'image/jpeg', 0.82));
const eventOnce = (el, name) => new Promise((resolve, reject) => { el.addEventListener(name, resolve, { once: true }); el.addEventListener('error', () => reject(new Error(_t('This video could not be opened.'))), { once: true }); });

async function frameAt(video, time) {
  if (video.duration && Math.abs(video.currentTime - time) > 0.05) {
    const waited = eventOnce(video, 'seeked'); video.currentTime = time; await waited;
  } else if (video.readyState < 2) await eventOnce(video, 'loadeddata');
  const { w, h } = fitSize(video.videoWidth || 1280, video.videoHeight || 720, 1280);
  const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d'); if (!ctx) throw new Error(_t('This device could not prepare the video.'));
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); ctx.drawImage(video, 0, 0, w, h);
  const blob = await blobJpeg(canvas); if (!blob) throw new Error(_t('This device could not prepare the video.'));
  return blob;
}

/** Return one prepared picture, or up to three JPEG frames for a video. */
export async function prepareFoodMedia(file) {
  if (file && /^image\//.test(file.type || '')) return [await prepareScan(file)];
  if (!file || !/^video\//.test(file.type || '')) throw new Error(_t('Choose a picture or video.'));
  if (file.size > FOOD_VIDEO_MAX_BYTES) throw new Error(_t('That video is too large. Choose a shorter one.'));
  const url = URL.createObjectURL(file); const video = document.createElement('video');
  video.preload = 'auto'; video.muted = true; video.playsInline = true; video.src = url;
  try {
    await eventOnce(video, 'loadedmetadata');
    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1;
    const times = [...new Set([0.1, duration / 2, Math.max(0.1, duration - 0.2)].map((t) => Math.min(Math.max(0, t), Math.max(0, duration - 0.1)).toFixed(2)))].map(Number);
    const frames = [];
    for (const time of times) frames.push(await frameAt(video, time));
    return frames;
  } finally { video.removeAttribute('src'); video.load(); URL.revokeObjectURL(url); }
}
