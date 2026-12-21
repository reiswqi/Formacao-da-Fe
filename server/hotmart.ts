// Adaptateur de la plateforme de vente — À HOMOLOGUER.
// Ce module ne doit accorder aucun accès tant que les points suivants ne sont pas confirmés
// dans la documentation officielle en vigueur et avec le compte vendeur du propriétaire :
//   1. mécanisme d’authentification de l’origine (en-tête/secret partagé ou signature),
//   2. noms exacts des événements et des statuts,
//   3. chemins des champs : identifiant d’événement, transaction, offre, produit, e-mail, date,
//   4. comportement en cas de renvoi et d’ordre non garanti.
// Voir docs/homologation-paiement.md. Tant que HOTMART_ADAPTER_VERIFIED n’est pas « oui »,
// le point d’entrée répond 503 et n’écrit rien.
import { timingSafeEqual } from 'node:crypto';
import type { NormalizedEvent } from '../lib/entitlements.ts';

export const ADAPTER_VERIFIED = process.env.HOTMART_ADAPTER_VERIFIED === 'oui';

/** Compare le secret reçu au secret configuré, en temps constant. */
export function verifyOrigin(received: string | undefined, expected: string): boolean {
  if (!expected || !received) return false;
  const a = Buffer.from(received); const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Conversion du corps reçu vers l’événement normalisé.
 * La correspondance ci-dessous est volontairement vide : elle doit être écrite à partir de la
 * documentation officielle et de fixtures réelles anonymisées, puis couverte par des tests.
 */
export function normalizePlatformPayload(_body: unknown): NormalizedEvent | null {
  return null;
}
