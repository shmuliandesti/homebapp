// One record per device: editing a notification choice never rewrites family settings.
export const prefId = device => 'morning:' + device;
export function readMorning(doc, device, fallback = {}) { const r=(doc.notificationPrefs || []).find(r=>r.id===prefId(device) && !r.deleted);return r ? {on:!!r.on,time:r.time || '07:30'} : fallback; }
export function morningPatch(device,current,patch) { return {id:prefId(device),on:patch.on ?? current.on ?? false,time:patch.time ?? current.time ?? '07:30'}; }
