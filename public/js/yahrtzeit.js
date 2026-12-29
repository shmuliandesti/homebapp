import { _t } from './i18n.js';
import { HDate, HebrewCalendar } from './household-vendor.js';
import { iso, parse, addDays } from './util.js';
export function deathDate(record) { if(record.hebrewYear && record.hebrewMonth && record.hebrewDay) { const day=Number(record.hebrewDay), month=Number(record.hebrewMonth), year=Number(record.hebrewYear);if(month>HDate.monthsInYear(year) || day>HDate.daysInMonth(month,year))throw new Error(_t('Invalid Hebrew date'));return new HDate(day,month,year); } if(!record.date)return null;return new HDate(parse(record.afterSunset ? addDays(record.date,1) : record.date)); }
export function nextYahrtzeit(record, today) { const original=deathDate(record);if(!original)return null;const current=new HDate(parse(today)).getFullYear();for(let year=Math.max(current,original.getFullYear()+1);year<current+3;year++){const next=HebrewCalendar.getYahrzeit(year,original);if(next && iso(next.greg())>=today)return { date:iso(next.greg()),heb:next.toString(),years:0 };}return null; }
export function confirmedHebrew(record) { const d=deathDate(record);return d ? { hebrewYear:d.getFullYear(),hebrewMonth:d.getMonth(),hebrewDay:d.getDate(),hebLabel:d.toString() }:null; }
