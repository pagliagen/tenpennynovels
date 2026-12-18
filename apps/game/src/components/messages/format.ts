import { gameYearOf } from '@/components/sidebar/DateDisplay';

const pad = (n: number): string => String(n).padStart(2, '0');

const timeFmt = new Intl.DateTimeFormat('it-IT', { hour: '2-digit', minute: '2-digit' });
const dayFmt = new Intl.DateTimeFormat('it-IT', { day: '2-digit', month: 'short' });

export const hhmm = (ms: number): string => (Number.isFinite(ms) ? timeFmt.format(ms) : '');
export const dayKey = (ms: number): string => (Number.isFinite(ms) ? dayFmt.format(ms) : '');

/** ON = tempo di gioco (anno fisso), OFF = data reale */
export function fullDate(ms: number, inGame: boolean): string {
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${inGame ? gameYearOf(d) : d.getFullYear()}`;
}

export const stampOf = (ms: number, inGame: boolean): string => `${fullDate(ms, inGame)} ${hhmm(ms)}`;

/** Nel registro OFF si mostra solo il nome proprio */
export const firstName = (name: string): string => name.trim().split(/\s+/)[0] ?? name;
