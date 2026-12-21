// Dates et fuseaux. Les instants sont stockés en UTC (ISO 8601), l’affichage est local.

export const DEFAULT_TZ = 'Europe/Paris';
const HOUR = 3600_000;

/** Échéance des 48 heures : 48 heures réelles écoulées à partir de l’instant de décision. */
export function deadline48h(decisionUtc: string): Date {
  return new Date(Date.parse(decisionUtc) + 48 * HOUR);
}

export function hoursRemaining(decisionUtc: string, now: Date): number {
  return (deadline48h(decisionUtc).getTime() - now.getTime()) / HOUR;
}

/** Composantes de date locale (année, mois, jour) dans un fuseau donné. */
export function localParts(d: Date, tz: string): { y: number; m: number; d: number; hh: number; mm: number } {
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, hh: +p.hour, mm: +p.minute };
}

/** Numéro de jour calendaire (jour 1 = jour local de la décision). */
export function dayNumber(decisionUtc: string, now: Date, tz: string): number {
  const a = localParts(new Date(decisionUtc), tz);
  const b = localParts(now, tz);
  const da = Date.UTC(a.y, a.m - 1, a.d);
  const db = Date.UTC(b.y, b.m - 1, b.d);
  return Math.round((db - da) / (24 * HOUR)) + 1;
}

/** Semaine 1–12 : sept jours chacune. Semaine 13 : jours 85 à 90. Au-delà : null (pas de jour 91). */
export function weekOfDay(day: number): number | null {
  if (day < 1 || day > 90) return null;
  return Math.min(13, Math.ceil(day / 7));
}

export function weekRange(week: number): { from: number; to: number } {
  if (week < 1 || week > 13) throw new RangeError('Semaine hors plage');
  return week === 13 ? { from: 85, to: 90 } : { from: (week - 1) * 7 + 1, to: week * 7 };
}

export function formatDateTimeFr(d: Date, tz: string): string {
  return new Intl.DateTimeFormat('fr-FR', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);
}

export function formatDateFr(d: Date, tz: string): string {
  return new Intl.DateTimeFormat('fr-FR', { timeZone: tz, day: 'numeric', month: 'long', year: 'numeric' }).format(d);
}

/**
 * Convertit une date et une heure locales saisies (« 2026-03-29 », « 10:30 ») en instant UTC
 * pour un fuseau donné, en tenant compte du changement d’heure.
 */
export function localToUtc(dateStr: string, timeStr: string, tz: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  let guess = Date.UTC(y, m - 1, d, hh, mm);
  for (let i = 0; i < 3; i++) {
    const p = localParts(new Date(guess), tz);
    const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.hh, p.mm);
    const diff = asUtc - Date.UTC(y, m - 1, d, hh, mm);
    if (diff === 0) break;
    guess -= diff;
  }
  return new Date(guess);
}

export function isValidTimeZone(tz: string): boolean {
  try { new Intl.DateTimeFormat('fr-FR', { timeZone: tz }); return true; } catch { return false; }
}
