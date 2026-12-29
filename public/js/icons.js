// One line-icon set for the app's own UI (Lucide-style: 24px grid, 1.8 stroke, round caps, currentColor).
// Content emojis the family picks (chores, people, ⭐ stars) stay emojis.
const P = {
  clipboard: '<rect x="5" y="4.5" width="14" height="16.5" rx="2.5"/><path d="M9 3h6v3H9zM9 11h6M9 15h4"/>',
  basket: '<path d="M3.5 10h17l-1.6 9a1.5 1.5 0 0 1-1.5 1.2H6.6A1.5 1.5 0 0 1 5.1 19ZM8.5 10 11 4M15.5 10 13 4M9.5 13.5V17M12 13.5V17M14.5 13.5V17"/>',
  broom: '<path d="M19.5 3.5 13 11M10.2 9.4l4.4 4.4-1.2 1.4c-2.2 2.4-5.4 4.2-9 4.6 1.6-2.6 2-5.4 3.3-7.9ZM7.8 16.2l1.9 1.9M18.5 14.5v3M17 16h3"/>',
  leaf: '<path d="M5 19C5 11 10 6 19 6c0 9-5 13.5-12 13M4.5 21c1-5 4-8.5 8.5-10.5"/>',
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5"/>',
  calendar: '<rect x="3" y="4.5" width="18" height="16.5" rx="2.5"/><path d="M16 2.5v4M8 2.5v4M3 10h18"/>',
  'calendar-plus': '<rect x="3" y="4.5" width="18" height="16.5" rx="2.5"/><path d="M16 2.5v4M8 2.5v4M3 10h18M12 13v5.5M9.25 15.75h5.5"/>',
  cart: '<circle cx="9" cy="20" r="1.3"/><circle cx="18" cy="20" r="1.3"/><path d="M2.5 3h2.6l2.4 11.2a1.8 1.8 0 0 0 1.8 1.4h8.3a1.8 1.8 0 0 0 1.7-1.3L21.5 7H6"/>',
  utensils: '<path d="M4 2.5v6.5a3 3 0 0 0 3 3h0a3 3 0 0 0 3-3V2.5M7 2.5V21.5"/><path d="M20 15V2.5a5 5 0 0 0-5 5v5.5a2 2 0 0 0 2 2h3Zm0 0v6.5"/>',
  star: '<path d="M12 2.8l2.85 5.78 6.37.93-4.61 4.49 1.09 6.35L12 17.35l-5.7 3 1.09-6.35-4.61-4.49 6.37-.93Z"/>',
  wallet: '<path d="M19 7V5.5A1.5 1.5 0 0 0 17.5 4H5a2 2 0 0 0 0 4h14a1 1 0 0 1 1 1v3.5"/><path d="M3 6v12a2 2 0 0 0 2 2h14a1 1 0 0 0 1-1v-2.5"/><path d="M21.5 12.5v4H17a2 2 0 0 1 0-4Z"/>',
  gift: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/><path d="M7.5 8a2.5 2.5 0 0 1 0-5C10 3 12 8 12 8s2-5 4.5-5a2.5 2.5 0 0 1 0 5"/>',
  party: '<path d="M5.8 11.3 2 22l10.7-3.8"/><path d="M4 3h.01M22 8h.01M15 2h.01M22 20h.01"/><path d="m22 2-2.24.75a2.9 2.9 0 0 0-1.96 3.12c.1.86-.57 1.63-1.45 1.63h-.38c-.86 0-1.6.6-1.76 1.44L14 10"/><path d="m22 13-.82-.33c-.86-.34-1.82.2-1.98 1.11-.11.7-.72 1.22-1.43 1.22H17"/><path d="m11 2 .33.82c.34.86-.2 1.82-1.11 1.98-.7.1-1.22.72-1.22 1.43V7"/><path d="M11 13c1.93 1.93 2.83 4.17 2 5-.83.83-3.07-.07-5-2-1.93-1.93-2.83-4.17-2-5 .83-.83 3.07.07 5 2Z"/>',
  ticket: '<path d="M3 9a2.5 2.5 0 0 0 0 6v3a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-3a2.5 2.5 0 0 1 0-6V6a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1Z"/><path d="M14 5v2M14 11v2M14 17v2"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  edit: '<path d="M17 3a2.83 2.83 0 0 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/>',
  trash: '<path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  thought: '<path d="M7 16a4 4 0 0 1-3-6 4 4 0 0 1 4-6 4.5 4.5 0 0 1 8 0 4 4 0 0 1 4 6 4 4 0 0 1-3 6Z"/><circle cx="6" cy="19" r="1.5"/><circle cx="3" cy="22" r=".6"/>',
  camera: '<path d="M4 8.5h3l1.5-2.5h7L17 8.5h3a1.5 1.5 0 0 1 1.5 1.5v8.5A1.5 1.5 0 0 1 20 20H4a1.5 1.5 0 0 1-1.5-1.5V10A1.5 1.5 0 0 1 4 8.5z"/><circle cx="12" cy="14" r="3.5"/>',
  mic: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10v1a7 7 0 0 0 14 0v-1"/><path d="M12 18v4"/>',
  send: '<path d="M12 19V5"/><path d="m5 12 7-7 7 7"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  'check-circle': '<circle cx="12" cy="12" r="9"/><path d="m8.2 12.2 2.6 2.6 5-5.2"/>',
  pin: '<path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
  map: '<path d="M9 4 3 6.5v13L9 17l6 3 6-2.5v-13L15 7 9 4Z"/><path d="M9 4v13M15 7v13"/>',
  heart: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  chart: '<path d="M3 3v18h18"/><path d="M7 16v-4M12 16V8M17 16v-7"/>',
  bank: '<path d="M3 21h18M5 21V10M19 21V10M9.5 21V10M14.5 21V10M2 10l10-6 10 6Z"/>',
  receipt: '<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M8 8h8M8 12h8M8 16h5"/>',
  everyone: '<g fill="currentColor" stroke="none"><circle cx="12" cy="5" r="3.4"/><circle cx="4" cy="6" r="2.5"/><circle cx="20" cy="6" r="2.5"/><path d="M0 18v-2a6 6 0 0 1 7-5.9A9 9 0 0 0 3.5 18.8 14 14 0 0 1 0 18ZM24 18v-2a6 6 0 0 0-7-5.9 9 9 0 0 1 3.5 8.7A14 14 0 0 0 24 18Z"/><path d="M5 20v-2.5a7 7 0 0 1 14 0V20a19 19 0 0 1-14 0Z"/></g>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  key: '<circle cx="7.5" cy="15.5" r="4.5"/><path d="m10.7 12.3 9.8-9.8M17 6l3 3M14.5 8.5l2 2"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 16v-4.5M12 8h.01"/>',
  phone: '<rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M11 18h2"/>',
  book: '<path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2Z"/><path d="M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7Z"/>',
  list: '<path d="M9 6h12M9 12h12M9 18h12"/><path d="m3 6 1 1 2-2M3 12l1 1 2-2M3 18l1 1 2-2"/>',
  wand: '<path d="m15 4 5 5M13 6l5 5M3 21l9-9M5 3v4M3 5h4M19 16v5M16.5 18.5h5"/>',
  fridge: '<rect x="5" y="2.5" width="14" height="19" rx="2"/><path d="M5 10h14M8 5.5v2M8 13v3"/>',
  video: '<rect x="2.5" y="5" width="14" height="14" rx="2"/><path d="m16.5 10 5-3v10l-5-3"/>',
  link: '<path d="M10 13.5a4 4 0 0 0 5.7.3l2.5-2.5a4 4 0 0 0-5.7-5.7l-1.4 1.4"/><path d="M14 10.5a4 4 0 0 0-5.7-.3l-2.5 2.5a4 4 0 0 0 5.7 5.7l1.4-1.4"/>',
  sparkles: '<path d="M9.94 14.6A2 2 0 0 0 8.5 13.16L2.4 11.6a.5.5 0 0 1 0-.96L8.5 9.06a2 2 0 0 0 1.44-1.44L11.52 1.5a.5.5 0 0 1 .96 0l1.58 6.12a2 2 0 0 0 1.44 1.44l6.12 1.58a.5.5 0 0 1 0 .96l-6.12 1.58a2 2 0 0 0-1.44 1.44l-1.58 6.12a.5.5 0 0 1-.96 0Z"/>',
  rain: '<path d="M20 16.6A5 5 0 0 0 18 7h-1.26A8 8 0 1 0 4 15.25"/><path d="M8 19v2M8 13v2M16 19v2M16 13v2M12 21v2M12 15v2"/>',
  filter: '<path d="M3 5h18l-7 8.2V19l-4 2v-7.8Z"/>',
  locate: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/><circle cx="12" cy="12" r="7"/>',
  refresh: '<path d="M21 12a9 9 0 0 1-15.5 6.2L3 16M3 12a9 9 0 0 1 15.5-6.2L21 8"/><path d="M21 3v5h-5M3 21v-5h5"/>',
  external: '<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  flame: '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5Z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  chevron: '<path d="m9 5.5 6.5 6.5L9 18.5"/>',
  'chevron-left': '<path d="m15 5.5-6.5 6.5 6.5 6.5"/>',
  download: '<path d="M12 3.5v11.5M7 10.5l5 5 5-5M4.5 20h15"/>',
  share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 10.5 6.8-4M8.6 13.5l6.8 4"/>',
  upload: '<path d="M12 15.5V4M7 8.5l5-5 5 5M4.5 20h15"/>',
  cloud: '<path d="M17.5 19.5a4.5 4.5 0 0 0 .4-8.98A6.5 6.5 0 0 0 5.4 12 3.75 3.75 0 0 0 6.25 19.5Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/>',
  award: '<circle cx="12" cy="9" r="6"/><path d="m8.5 14-1.3 7.5L12 19l4.8 2.5L15.5 14"/>',
  'star-david': '<path d="M12 2.8 20.2 17H3.8Z"/><path d="M12 21.2 3.8 7h16.4Z"/>',
};
export const ICON_NAMES = Object.keys(P);
export function icon(name, size = 24, cls = '') {
  const body = P[name]; if (!body) return '';
  if (name === 'chevron' || name === 'chevron-left') cls = `lic-${name}${cls ? ' ' + cls : ''}`; // turned around in right-to-left languages
  return `<svg class="lic${cls ? ' ' + cls : ''}" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;
}

// Filled variants for the selected Menu Bar tab. `fill="currentColor"` parts are solid; `class="k"` parts are
// knock-out details drawn in the selected block's --sel-knock (styles.css, "selected Menu Bar tab").
const FC = 'fill="currentColor"';
const F = {
  clipboard: `<rect ${FC} x="5" y="4.5" width="14" height="16.5" rx="2.5"/><path ${FC} d="M9 3h6v3H9z"/><path class="k" d="M9 11h6M9 15h4"/>`,
  home: `<path ${FC} d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5L12 3.6Z"/><path d="M3 10.5 12 3l9 7.5"/>`,
  calendar: `<rect ${FC} x="3" y="4.5" width="18" height="16.5" rx="2.5"/><path d="M16 2.5v4M8 2.5v4"/><path class="k" d="M3.9 10h16.2M8 14h.01M12 14h.01M16 14h.01M8 17.5h.01M12 17.5h.01"/>`,
  cart: `<circle ${FC} cx="9" cy="20" r="1.6"/><circle ${FC} cx="18" cy="20" r="1.6"/><path ${FC} d="M6 7h15.5l-2.2 7.3a1.8 1.8 0 0 1-1.7 1.3H9.3a1.8 1.8 0 0 1-1.8-1.4Z"/><path d="M2.5 3h2.6l2.4 11.2"/>`,
  utensils: `<path ${FC} d="M4 2.5v6.5a3 3 0 0 0 6 0V2.5Z"/><path d="M7 11.5v10"/><path class="k" d="M5.9 3v4.2M8.1 3v4.2"/><path ${FC} d="M20 15V2.5a5 5 0 0 0-5 5v5.5a2 2 0 0 0 2 2h3Z"/><path d="M20 15v6.5"/>`,
  star: `<path ${FC} d="M12 2.8l2.85 5.78 6.37.93-4.61 4.49 1.09 6.35L12 17.35l-5.7 3 1.09-6.35-4.61-4.49 6.37-.93Z"/>`,
  wallet: `<path d="M19 7V5.5A1.5 1.5 0 0 0 17.5 4H5a2 2 0 0 0-2 2"/><path ${FC} d="M3 6a2 2 0 0 0 2 2h14a1 1 0 0 1 1 1v3.5h-3a2 2 0 0 0 0 4h3V19a1 1 0 0 1-1 1H5a2 2 0 0 1-2-2Z"/><path ${FC} d="M21.5 12.5v4H17a2 2 0 0 1 0-4Z"/><path class="k" d="M17.3 14.5h.01"/>`,
  party: `<path ${FC} d="M5.8 11.3 2 22l10.7-3.8Z"/><path ${FC} d="M11 13c1.93 1.93 2.83 4.17 2 5-.83.83-3.07-.07-5-2-1.93-1.93-2.83-4.17-2-5 .83-.83 3.07.07 5 2Z"/><path d="M4 3h.01M22 8h.01M15 2h.01M22 20h.01"/><path d="m22 2-2.24.75a2.9 2.9 0 0 0-1.96 3.12c.1.86-.57 1.63-1.45 1.63h-.38c-.86 0-1.6.6-1.76 1.44L14 10"/><path d="m22 13-.82-.33c-.86-.34-1.82.2-1.98 1.11-.11.7-.72 1.22-1.43 1.22H17"/><path d="m11 2 .33.82c.34.86-.2 1.82-1.11 1.98-.7.1-1.22.72-1.22 1.43V7"/>`,
  ticket: `<path ${FC} d="M3 9a2.5 2.5 0 0 0 0 6v3a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-3a2.5 2.5 0 0 1 0-6V6a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1Z"/><path class="k" d="M14 6.2v1.2M14 11.4v1.2M14 16.6v1.2"/>`,
};
export const FILLED_NAMES = Object.keys(F);
/** The selected-tab look: the filled variant when one exists, else the outline icon drawn solid. */
export function iconFilled(name, size = 24, cls = '') {
  const body = F[name] || P[name]; if (!body) return '';
  const solid = F[name] ? '' : ` ${FC}`;
  return `<svg class="lic solid${cls ? ' ' + cls : ''}" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${F[name] ? body : `<g${solid}>${body}</g>`}</svg>`;
}
