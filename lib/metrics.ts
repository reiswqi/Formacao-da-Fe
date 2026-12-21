// Calculs d’indicateurs agrégés (B07, OB04). Jamais de classement de bénévoles.

export interface Ratio { numerator: number; denominator: number; label: string }

export function formatRatio(r: Ratio): string {
  if (r.denominator <= 0) return 'Aucune donnée';
  const pct = Math.round((r.numerator / r.denominator) * 100);
  return `${pct} % (${r.numerator} sur ${r.denominator})`;
}

export interface EventPlanInput {
  volunteers: number;
  capacityPerVolunteer: number;
  authorizedContacts: number;
}

export interface EventPlanResult {
  places: number;      // places d’accompagnement disponibles
  assigned: number;    // contacts attribués sans dépasser la capacité
  pending: number;     // contacts en attente d’un accompagnateur
  perVolunteer: number[];
}

/** Répartit les contacts autorisés sans jamais dépasser la capacité déclarée. */
export function planEvent(i: EventPlanInput): EventPlanResult {
  const v = Math.max(0, Math.floor(i.volunteers));
  const cap = Math.max(0, Math.floor(i.capacityPerVolunteer));
  const contacts = Math.max(0, Math.floor(i.authorizedContacts));
  const places = v * cap;
  const assigned = Math.min(places, contacts);
  const perVolunteer: number[] = Array.from({ length: v }, () => 0);
  for (let k = 0; k < assigned; k++) perVolunteer[k % v]++;
  return { places, assigned, pending: contacts - assigned, perVolunteer };
}

export interface RetentionInput { present: number; eligible: number; unknown: number; declined: number; day: number }

/** Rétention observable : présents / éligibles au jour J. Inconnus et refus affichés à part. */
export function retention(i: RetentionInput): { text: string; ratio: Ratio } {
  const ratio: Ratio = { numerator: i.present, denominator: i.eligible, label: `Présents au jour ${i.day}` };
  return { ratio, text: `${formatRatio(ratio)} au jour ${i.day} · inconnus : ${i.unknown} · refus : ${i.declined}` };
}

/** Avancement d’une suite d’éléments : terminés / total. */
export function percent(done: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((done / total) * 100);
}
