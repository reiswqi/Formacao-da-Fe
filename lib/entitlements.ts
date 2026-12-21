// Règles pures d’accès. Aucune dépendance à la base : testables isolément.
// Une concession (grant) existe par origine d’achat et par produit. L’accès effectif
// est l’union des concessions actives. Un remboursement ne touche que sa propre origine.

import { type ProductId, type ZoneId, productOfZone } from './catalog.ts';

export type PurchaseStatus = 'approved' | 'refunded' | 'chargeback' | 'canceled' | 'pending' | 'expired';

/** Événement normalisé, indépendant de la plateforme de vente. */
export interface NormalizedEvent {
  eventId: string;           // identifiant unique fourni par la plateforme (idempotence)
  purchaseRef: string;       // référence de transaction
  offerKey: string;          // clé d’offre/produit côté plateforme
  sellerAccount: string;     // compte vendeur
  status: PurchaseStatus;
  buyerEmail: string;
  occurredAt: string;        // ISO 8601, instant où l’état est devenu vrai côté plateforme
}

export interface GrantState {
  purchaseRef: string;
  productId: ProductId;
  status: PurchaseStatus;
  lastEventAt: string;       // horodatage du dernier événement appliqué
  buyerEmail: string;
}

/** États qui ouvrent l’accès. */
export function isActive(status: PurchaseStatus): boolean {
  return status === 'approved';
}

/** États terminaux : un événement « approved » plus ancien ne doit jamais les annuler. */
const REVOKING: PurchaseStatus[] = ['refunded', 'chargeback', 'canceled', 'expired'];

/**
 * Applique un événement à l’état existant d’une concession (même purchaseRef + produit).
 * - Événement plus ancien que le dernier appliqué : ignoré (hors d’ordre).
 * - Approbation arrivant après une révocation pour la même transaction : ignorée,
 *   même si son horodatage est plus récent (une nouvelle transaction est nécessaire).
 */
export function applyEvent(prev: GrantState | undefined, ev: NormalizedEvent, productId: ProductId): { next: GrantState; changed: boolean; reason: string } {
  const candidate: GrantState = {
    purchaseRef: ev.purchaseRef, productId, status: ev.status, lastEventAt: ev.occurredAt, buyerEmail: ev.buyerEmail.trim().toLowerCase(),
  };
  if (!prev) return { next: candidate, changed: true, reason: 'nouvelle concession' };
  if (Date.parse(ev.occurredAt) < Date.parse(prev.lastEventAt)) {
    return { next: prev, changed: false, reason: 'événement antérieur ignoré' };
  }
  if (REVOKING.includes(prev.status) && (ev.status === 'approved' || ev.status === 'pending')) {
    return { next: prev, changed: false, reason: 'transaction déjà révoquée' };
  }
  if (prev.status === ev.status) return { next: { ...prev, lastEventAt: ev.occurredAt }, changed: false, reason: 'état inchangé' };
  return { next: { ...prev, status: ev.status, lastEventAt: ev.occurredAt }, changed: true, reason: 'transition' };
}

/** Produits accessibles = union des concessions actives. */
export function effectiveProducts(grants: Pick<GrantState, 'productId' | 'status'>[]): Set<ProductId> {
  const s = new Set<ProductId>();
  for (const g of grants) if (isActive(g.status)) s.add(g.productId);
  return s;
}

export function canAccessZone(products: Set<ProductId>, zone: ZoneId): boolean {
  return products.has(productOfZone(zone));
}
