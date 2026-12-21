// Données de démonstration (fictives). Refuse de s’exécuter en production.
import { readFileSync } from 'node:fs';
import { config, isDemo } from '../server/config.ts';
import { openDb, getDb } from '../server/db.ts';
import { registerOffer, processEvent } from '../server/purchases.ts';
import { upsertUser } from '../server/auth.ts';
import type { ProductId } from '../lib/catalog.ts';

if (!isDemo()) { console.error('Refusé : APP_MODE doit valoir demo.'); process.exit(1); }
openDb(config.databasePath);
const demo = JSON.parse(readFileSync(new URL('../config/offers.json', import.meta.url), 'utf8')).demo;
for (const [k, pid] of Object.entries(demo.offers as Record<string, string>)) registerOffer(demo.sellerAccount, k, pid as ProductId);

const accounts: [string, ProductId[], string?][] = [
  ['marie.formation@exemple.test', ['MAIN']],
  ['paul.complements@exemple.test', ['MAIN', 'OB01', 'OB08']],
  ['jeanne.jeunes@exemple.test', ['OB03']],
  ['tout.inclus@exemple.test', ['MAIN', 'OB01', 'OB02', 'OB03', 'OB04', 'OB05', 'OB06', 'OB07', 'OB08']],
  ['sans.acces@exemple.test', []],
  ['admin.demo@exemple.test', ['MAIN'], 'admin'],
];
let n = 0;
for (const [email, products, role] of accounts) {
  const u = upsertUser(email);
  getDb().prepare("UPDATE users SET onboarding = COALESCE(onboarding, '{}'), role = ? WHERE id = ?").run(role ?? 'eleve', u.id);
  for (const p of products) {
    processEvent({ eventId: `seed-${email}-${p}`, purchaseRef: `SEED-${email.split('@')[0].toUpperCase()}-${p}`, offerKey: `demo-${p.toLowerCase()}`, sellerAccount: demo.sellerAccount, status: 'approved', buyerEmail: email, occurredAt: '2026-01-15T10:00:00.000Z' }, 'seed-demo');
    n++;
  }
}
getDb().prepare('UPDATE purchases SET user_id = (SELECT id FROM users WHERE users.email = purchases.buyer_email) WHERE user_id IS NULL').run();
console.log(`Démonstration : ${accounts.length} comptes fictifs, ${n} concessions.`);
