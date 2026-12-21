// Source unique du plan des 90 jours : utilisée par F01, le bonus 6 et la page Suivi.
import { readFileSync } from 'node:fs';

export interface PlanWeek { week: number; title: string; focus: string; tasks: { id: string; text: string }[]; observe: string[]; record: string; refer: string }

let cache: PlanWeek[] | null = null;
export function plan90(): PlanWeek[] {
  if (!cache) cache = JSON.parse(readFileSync(new URL('../content/fr/b06/plan90.json', import.meta.url), 'utf8')).weeks as PlanWeek[];
  return cache;
}
