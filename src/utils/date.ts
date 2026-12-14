import type { LocalDate, Weekday } from '@/types';

const DAY_MS = 24 * 60 * 60 * 1000;

const pad = (n: number) => String(n).padStart(2, '0');

/** Data local AAAA-MM-DD (RN18: sempre usa o fuso do dispositivo). */
export function toLocalDate(d: Date | number = new Date()): LocalDate {
  const date = typeof d === 'number' ? new Date(d) : d;
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Converte AAAA-MM-DD em Date ao meio-dia local (evita problemas de horário de verão). */
export function parseLocalDate(s: LocalDate): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1, 12, 0, 0, 0);
}

export function isValidLocalDate(s: unknown): s is LocalDate {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = parseLocalDate(s);
  return toLocalDate(d) === s;
}

/** 0 = segunda … 6 = domingo. */
export function weekdayOf(date: LocalDate | Date): Weekday {
  const d = typeof date === 'string' ? parseLocalDate(date) : date;
  return ((d.getDay() + 6) % 7) as Weekday;
}

export function addDays(date: LocalDate, days: number): LocalDate {
  const d = parseLocalDate(date);
  d.setDate(d.getDate() + days);
  return toLocalDate(d);
}

/** Segunda-feira da semana da data. */
export function mondayOf(date: LocalDate): LocalDate {
  return addDays(date, -weekdayOf(date));
}

export function weekDates(date: LocalDate): LocalDate[] {
  const monday = mondayOf(date);
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

/** Diferença em dias de calendário (b - a). */
export function diffDays(a: LocalDate, b: LocalDate): number {
  return Math.round((parseLocalDate(b).getTime() - parseLocalDate(a).getTime()) / DAY_MS);
}

/**
 * Semana da fase (1, 2, 3…) contada por semanas de calendário iniciadas na segunda-feira.
 * Datas anteriores ao início retornam 1.
 */
export function phaseWeekNumber(phaseStartedAt: LocalDate, date: LocalDate): number {
  const weeks = Math.floor(diffDays(mondayOf(phaseStartedAt), mondayOf(date)) / 7);
  return Math.max(1, weeks + 1);
}

export function startOfMonth(date: LocalDate): LocalDate {
  return `${date.slice(0, 7)}-01`;
}

export function endOfMonth(date: LocalDate): LocalDate {
  const d = parseLocalDate(startOfMonth(date));
  d.setMonth(d.getMonth() + 1);
  d.setDate(0);
  return toLocalDate(d);
}

const dateFmt = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long' });
const dateFullFmt = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
const monthFmt = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' });
const timeFmt = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });
const dateTimeFmt = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

export const formatDayMonth = (date: LocalDate) => dateFmt.format(parseLocalDate(date));
export const formatShortDate = (date: LocalDate) => dateFullFmt.format(parseLocalDate(date));
export const formatMonthYear = (date: LocalDate) => {
  const s = monthFmt.format(parseLocalDate(date));
  return s.charAt(0).toUpperCase() + s.slice(1);
};
export const formatTime = (ts: number) => timeFmt.format(new Date(ts));
export const formatDateTime = (ts: number) => dateTimeFmt.format(new Date(ts));
