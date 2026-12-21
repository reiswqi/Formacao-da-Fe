// Traitement idempotent des événements d’achat et calcul de l’accès effectif.
import { getDb, now, tx } from './db.ts';
import { applyEvent, effectiveProducts, type NormalizedEvent, type GrantState, type PurchaseStatus } from '../lib/entitlements.ts';
import { type ProductId, isProductId } from '../lib/catalog.ts';
import { randomUUID } from 'node:crypto';

const STATUSES: PurchaseStatus[] = ['approved', 'refunded', 'chargeback', 'canceled', 'pending', 'expired'];

export function validateEvent(x: unknown): NormalizedEvent | null {
  if (!x || typeof x !== 'object') return null;
  const e = x as Record<string, unknown>;
  const s = (k: string) => (typeof e[k] === 'string' && (e[k] as string).length > 0 && (e[k] as string).length < 300 ? (e[k] as string) : null);
  const ev = { eventId: s('eventId'), purchaseRef: s('purchaseRef'), offerKey: s('offerKey'), sellerAccount: s('sellerAccount'), status: s('status'), buyerEmail: s('buyerEmail'), occurredAt: s('occurredAt') };
  if (Object.values(ev).some((v) => v === null)) return null;
  if (!STATUSES.includes(ev.status as PurchaseStatus)) return null;
  if (Number.isNaN(Date.parse(ev.occurredAt!))) return null;
  return ev as NormalizedEvent;
}

export function mapOffer(sellerAccount: string, offerKey: string): ProductId | null {
  const r = getDb().prepare('SELECT product_id FROM external_offer_map WHERE seller_account = ? AND offer_key = ?').get(sellerAccount, offerKey) as { product_id: string } | undefined;
  return r && isProductId(r.product_id) ? r.product_id : null;
}

export function registerOffer(sellerAccount: string, offerKey: string, productId: ProductId): void {
  getDb().prepare('INSERT OR REPLACE INTO external_offer_map(seller_account, offer_key, product_id, validated_at) VALUES (?,?,?,?)').run(sellerAccount, offerKey, productId, now());
}

export type ProcessOutcome = 'doublon' | 'offre-inconnue' | 'applique' | 'ignore';

/** Applique un événement normalisé dans une transaction atomique. Idempotent par eventId. */
export function processEvent(ev: NormalizedEvent, actor = 'webhook'): { outcome: ProcessOutcome; reason: string } {
  const db = getDb();
  return tx(() => {
    const seen = db.prepare('SELECT outcome FROM processed_events WHERE event_id = ?').get(ev.eventId) as { outcome: string } | undefined;
    if (seen) return { outcome: 'doublon' as const, reason: `déjà traité (${seen.outcome})` };
    const productId = mapOffer(ev.sellerAccount, ev.offerKey);
    if (!productId) {
      db.prepare('INSERT INTO review_queue(id, kind, payload, created_at) VALUES (?,?,?,?)').run(randomUUID(), 'offre-inconnue', JSON.stringify({ ...ev, buyerEmail: maskEmail(ev.buyerEmail) }), now());
      db.prepare('INSERT INTO processed_events(event_id, received_at, outcome) VALUES (?,?,?)').run(ev.eventId, now(), 'offre-inconnue');
      return { outcome: 'offre-inconnue' as const, reason: 'offre non validée : en attente d’analyse' };
    }
    const prevRow = db.prepare('SELECT * FROM purchases WHERE purchase_ref = ? AND product_id = ?').get(ev.purchaseRef, productId) as
      { purchase_ref: string; product_id: ProductId; status: PurchaseStatus; last_event_at: string; buyer_email: string } | undefined;
    const prev: GrantState | undefined = prevRow ? { purchaseRef: prevRow.purchase_ref, productId: prevRow.product_id, status: prevRow.status, lastEventAt: prevRow.last_event_at, buyerEmail: prevRow.buyer_email } : undefined;
    // Changement d’e-mail sur une transaction existante : jamais appliqué automatiquement.
    if (prev && prev.buyerEmail !== ev.buyerEmail.trim().toLowerCase()) {
      db.prepare('INSERT INTO review_queue(id, kind, payload, created_at) VALUES (?,?,?,?)').run(randomUUID(), 'email-different', JSON.stringify({ eventId: ev.eventId, purchaseRef: ev.purchaseRef, productId, status: ev.status }), now());
    }
    const { next, changed, reason } = applyEvent(prev, ev, productId);
    const t = now();
    if (!prev) {
      const user = db.prepare('SELECT id FROM users WHERE email = ?').get(next.buyerEmail) as { id: string } | undefined;
      db.prepare('INSERT INTO purchases(purchase_ref, product_id, buyer_email, user_id, status, last_event_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)')
        .run(next.purchaseRef, productId, next.buyerEmail, user?.id ?? null, next.status, next.lastEventAt, t, t);
    } else {
      db.prepare('UPDATE purchases SET status = ?, last_event_at = ?, updated_at = ? WHERE purchase_ref = ? AND product_id = ?').run(next.status, next.lastEventAt, t, next.purchaseRef, productId);
    }
    db.prepare('INSERT INTO processed_events(event_id, received_at, outcome) VALUES (?,?,?)').run(ev.eventId, t, changed ? 'applique' : 'ignore');
    db.prepare('INSERT INTO audit_log(at, actor, action, detail) VALUES (?,?,?,?)').run(t, actor, 'evenement-achat', JSON.stringify({ eventId: ev.eventId, purchaseRef: ev.purchaseRef, productId, status: ev.status, reason }));
    return { outcome: changed ? 'applique' as const : 'ignore' as const, reason };
  });
}

/** Rattache à un compte les achats faits avec son e-mail vérifié. */
export function attachPurchasesToUser(userId: string, email: string): void {
  getDb().prepare('UPDATE purchases SET user_id = ? WHERE buyer_email = ? AND user_id IS NULL').run(userId, email);
}

export function productsForUser(userId: string): Set<ProductId> {
  const rows = getDb().prepare('SELECT product_id AS productId, status FROM purchases WHERE user_id = ?').all(userId) as { productId: ProductId; status: PurchaseStatus }[];
  return effectiveProducts(rows);
}

export function purchaseHistory(userId: string): { product_id: string; status: string; created_at: string; updated_at: string; purchase_ref: string; source: string }[] {
  return getDb().prepare('SELECT product_id, status, created_at, updated_at, purchase_ref, source FROM purchases WHERE user_id = ? ORDER BY created_at').all(userId) as never;
}

/** Concession manuelle auditée (conciliation par un administrateur). */
export function manualGrant(adminId: string, email: string, productId: ProductId, note: string): void {
  const ref = `manuel-${randomUUID()}`;
  tx(() => {
    const db = getDb();
    const t = now();
    const user = db.prepare('SELECT id FROM users WHERE email = ?').get(email) as { id: string } | undefined;
    db.prepare('INSERT INTO purchases(purchase_ref, product_id, buyer_email, user_id, status, last_event_at, source, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)')
      .run(ref, productId, email, user?.id ?? null, 'approved', t, 'conciliation', t, t);
    db.prepare('INSERT INTO audit_log(at, actor, action, detail) VALUES (?,?,?,?)').run(t, adminId, 'concession-manuelle', JSON.stringify({ email: maskEmail(email), productId, note: note.slice(0, 300) }));
  });
}

export function maskEmail(e: string): string {
  const [u, d] = e.split('@');
  return `${(u ?? '').slice(0, 2)}***@${d ?? ''}`;
}
