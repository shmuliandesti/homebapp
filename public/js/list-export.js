import { _t, RTL } from './i18n.js';
export function snapshot(name, rows, includeDone = false) { return { name, items: rows.filter(r => !r.deleted && (includeDone || !r.done)).map(r => ({ name: String(r.name || r.title || ''), group: String(r.group || ''), done: !!r.done, detail: [r.due, r.assignee, r.qty ? _t('Qty {0}', r.qty) : ''].filter(Boolean).join(' · ') })) }; }
export function textExport(lists) { return lists.map(l => { let group; return l.name + '\n' + l.items.map(i => { const head = i.group && i.group !== group ? '\n' + i.group + '\n' : ''; group = i.group; return head + (i.done ? '☑ ' : '☐ ') + i.name + (i.detail ? ' · ' + i.detail : ''); }).join('\n'); }).join('\n\n'); }
export function download(blob, filename) { const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href=url; a.download=filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url),30000); }
export async function deliver(blob, name) { const file = new File([blob], name, { type: blob.type }); if (navigator.canShare?.({ files:[file] })) { try { await navigator.share({ files:[file], title:name }); return; } catch(e) { if(e.name==='AbortError') return; } } download(blob,name); }
// PDF text is drawn left to right. A line with Hebrew letters is cut into runs, the runs are placed right to left,
// and each Hebrew run is left in reading order because the font engine turns it around itself.
const HEB = /[\u0590-\u05FF\uFB1D-\uFB4F]/;
export function runsOf(text) {
  const runs = text.match(/[\u0590-\u05FF\uFB1D-\uFB4F]+(?:[\s'"׳״.,:;!?&·/-]+[\u0590-\u05FF\uFB1D-\uFB4F]+)*|[^\u0590-\u05FF\uFB1D-\uFB4F]+/g) || [];
  const flip = { '(': ')', ')': '(', '[': ']', ']': '[' };
  return runs.flatMap((r) => { if (HEB.test(r)) return [r]; const m = /^([\s()[\]·,.:;-]*)(.*?)([\s()[\]·,.:;-]*)$/s.exec(r); return [...m[1], m[2], ...m[3]].filter(Boolean).map((x) => flip[x] || x); });
}
export async function pdfExport(lists, fontUrl) {
  const { PDFDocument, rgb, fontkit } = await import('./household-vendor.js'); const pdf=await PDFDocument.create(); pdf.registerFontkit(fontkit); const res=await fetch(fontUrl); if(!res.ok) throw new Error(_t('The export font could not load')); const font=await pdf.embedFont(await res.arrayBuffer(),{subset:true}); let page, y;
  const fresh = () => { page=pdf.addPage([595,842]); y=792; }; fresh();
  const supported=new Set(font.getCharacterSet()); const safe=s=>[...s.normalize('NFC').replace(/[\u0591-\u05BD\u05BF\u05C1\u05C2\u05C4-\u05C7]/g,'')].map(c=>supported.has(c.codePointAt(0))?c:'□').join('');
  const line = (text,size=11) => { if(y<50) fresh(); const color=rgb(.322,.420,.333); if(RTL || HEB.test(text)) { let x=551; for(const run of runsOf(text)) { x-=font.widthOfTextAtSize(run,size); page.drawText(run,{x,y,size,font,color}); } } else page.drawText(text,{x:44,y,size,font,color}); y-=size+7; };
  const wrap = (s,size) => { s=safe(s); let row=''; for(const word of s.split(/\s+/)) { if(font.widthOfTextAtSize(row+(row?' ':'')+word,size)>495 && row) { line(row,size); row=''; } if(font.widthOfTextAtSize(word,size)>495) { for(const ch of word) { if(font.widthOfTextAtSize(row+ch,size)>495) {line(row,size);row='';} row+=ch; } } else row+=(row?' ':'')+word; } if(row)line(row,size); };
  for(const l of lists) { if(y<100)fresh(); wrap(l.name,18); y-=6; let group; for(const i of l.items) { const estimated=Math.ceil(font.widthOfTextAtSize(safe(i.name+(i.detail?' · '+i.detail:'')),11)/470)*18+22;if(y<50+estimated+(i.group && i.group!==group?24:0))fresh(); if(i.group && i.group!==group) {wrap(i.group,13); group=i.group;} wrap((i.done?'☑ ':'☐ ')+i.name+(i.detail?' · '+i.detail:''),11); } y-=20; }
  return new Blob([await pdf.save()],{type:'application/pdf'});
}
