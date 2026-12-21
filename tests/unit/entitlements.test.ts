import { test, before } from 'node:test';
import assert from 'node:assert/strict';
process.env.APP_MODE = 'test';
const { openDb } = await import('../../server/db.ts');
const { registerOffer, processEvent, productsForUser, attachPurchasesToUser, validateEvent } = await import('../../server/purchases.ts');
const { upsertUser } = await import('../../server/auth.ts');
const { getDb } = await import('../../server/db.ts');

const SELLER = 'vendeur-test';
let n = 0;
function ev(email: string, product: string, status: string, ref: string, at: string, id?: string) {
  return processEvent({ eventId: id ?? `e${++n}`, purchaseRef: ref, offerKey: `k-${product}`, sellerAccount: SELLER, status: status as 'approved', buyerEmail: email, occurredAt: at });
}
function access(email: string) { const u = upsertUser(email); attachPurchasesToUser(u.id, u.email); return productsForUser(u.id); }

before(() => {
  openDb(':memory:');
  for (const p of ['MAIN', 'OB01', 'OB02', 'OB03', 'OB04', 'OB05', 'OB06', 'OB07', 'OB08']) registerOffer(SELLER, `k-${p}`, p as never);
});

test('MAIN seul : formation ouverte, huit compléments fermés', () => {
  ev('a@t.test', 'MAIN', 'approved', 'T1', '2026-01-01T10:00:00Z');
  const s = access('a@t.test');
  assert.deepEqual([...s], ['MAIN']);
});

test('MAIN + OB01 + OB08 : seulement ces deux compléments', () => {
  ev('b@t.test', 'MAIN', 'approved', 'T2', '2026-01-01T10:00:00Z');
  ev('b@t.test', 'OB01', 'approved', 'T3', '2026-01-01T10:00:00Z');
  ev('b@t.test', 'OB08', 'approved', 'T4', '2026-01-01T10:00:00Z');
  assert.deepEqual([...access('b@t.test')].sort(), ['MAIN', 'OB01', 'OB08']);
});

test('OB03 sans MAIN : uniquement OB03 (complément arrivé avant le principal)', () => {
  ev('c@t.test', 'OB03', 'approved', 'T5', '2026-01-01T10:00:00Z');
  assert.deepEqual([...access('c@t.test')], ['OB03']);
});

test('MAIN + les huit compléments', () => {
  for (const p of ['MAIN', 'OB01', 'OB02', 'OB03', 'OB04', 'OB05', 'OB06', 'OB07', 'OB08']) ev('d@t.test', p, 'approved', `T-d-${p}`, '2026-01-01T10:00:00Z');
  assert.equal(access('d@t.test').size, 9);
});

test('remboursement de OB01 : MAIN et OB08 restent actifs ; rejouer l’événement ne change rien', () => {
  const r1 = ev('b@t.test', 'OB01', 'refunded', 'T3', '2026-01-05T10:00:00Z', 'refund-1');
  assert.equal(r1.outcome, 'applique');
  assert.deepEqual([...access('b@t.test')].sort(), ['MAIN', 'OB08']);
  const r2 = ev('b@t.test', 'OB01', 'refunded', 'T3', '2026-01-05T10:00:00Z', 'refund-1');
  assert.equal(r2.outcome, 'doublon');
  assert.deepEqual([...access('b@t.test')].sort(), ['MAIN', 'OB08']);
});

test('ancienne approbation reçue après le remboursement : aucun rétablissement ; nouvelle transaction : accès rendu', () => {
  ev('b@t.test', 'OB01', 'approved', 'T3', '2026-01-01T09:00:00Z', 'late-old');
  assert.ok(!access('b@t.test').has('OB01'));
  ev('b@t.test', 'OB01', 'approved', 'T3', '2026-01-06T09:00:00Z', 'late-newer-same-ref');
  assert.ok(!access('b@t.test').has('OB01'), 'même transaction révoquée');
  ev('b@t.test', 'OB01', 'approved', 'T9-NOUVELLE', '2026-01-07T09:00:00Z');
  assert.ok(access('b@t.test').has('OB01'));
});

test('remboursement du principal : seul MAIN est retiré', () => {
  ev('d@t.test', 'MAIN', 'refunded', 'T-d-MAIN', '2026-02-01T10:00:00Z');
  const s = access('d@t.test');
  assert.ok(!s.has('MAIN')); assert.equal(s.size, 8);
});

test('paiement en attente, offre inconnue, données invalides : aucun accès', () => {
  ev('e@t.test', 'MAIN', 'pending', 'T10', '2026-01-01T10:00:00Z');
  assert.equal(access('e@t.test').size, 0);
  const r = processEvent({ eventId: 'x-unknown', purchaseRef: 'T11', offerKey: 'inconnue', sellerAccount: SELLER, status: 'approved', buyerEmail: 'e@t.test', occurredAt: '2026-01-01T10:00:00Z' });
  assert.equal(r.outcome, 'offre-inconnue');
  assert.equal(access('e@t.test').size, 0);
  const other = processEvent({ eventId: 'x-seller', purchaseRef: 'T12', offerKey: 'k-MAIN', sellerAccount: 'autre-vendeur', status: 'approved', buyerEmail: 'e@t.test', occurredAt: '2026-01-01T10:00:00Z' });
  assert.equal(other.outcome, 'offre-inconnue');
  assert.equal(validateEvent({ eventId: 'z', status: 'approved' }), null);
  assert.equal(validateEvent({ eventId: 'z', purchaseRef: 'r', offerKey: 'k', sellerAccount: 's', status: 'gratuit', buyerEmail: 'a@b.fr', occurredAt: '2026-01-01' }), null);
});

test('changement d’e-mail sur une transaction : pas de transfert d’accès, mise en file d’examen', () => {
  ev('f@t.test', 'MAIN', 'approved', 'T20', '2026-01-01T10:00:00Z');
  ev('autre@t.test', 'MAIN', 'approved', 'T20', '2026-01-02T10:00:00Z');
  assert.equal(access('autre@t.test').size, 0);
  assert.ok(access('f@t.test').has('MAIN'));
  const q = getDb().prepare("SELECT COUNT(*) AS n FROM review_queue WHERE kind = 'email-different'").get() as { n: number };
  assert.ok(q.n >= 1);
});
