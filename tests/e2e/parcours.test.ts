// Tests de bout en bout dans Chromium (Playwright préinstallé).
// Lancer : npm run test:e2e — produit aussi les captures dans storage/screenshots.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer, type Server } from 'node:http';
import { createRequire } from 'node:module';

const dir = mkdtempSync(join(tmpdir(), 'afl-e2e-'));
process.env.APP_MODE = 'test';
process.env.LOGIN_RESEND_WAIT_SEC = '0';
process.env.OUTBOX_DIR = join(dir, 'outbox');
process.env.PUBLIC_URL = 'http://localhost';
const SHOTS = join(process.cwd(), 'storage', 'screenshots');
mkdirSync(SHOTS, { recursive: true });

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const { openDb } = await import('../../server/db.ts');
const { handle } = await import('../../server/app.ts');
const { registerOffer, processEvent } = await import('../../server/purchases.ts');
const { readOutbox } = await import('../../server/mail.ts');

let server: Server; let base = ''; let browser: any;
before(async () => {
  openDb(join(dir, 'db.sqlite'));
  const all = ['MAIN', 'OB01', 'OB02', 'OB03', 'OB04', 'OB05', 'OB06', 'OB07', 'OB08'];
  for (const p of all) registerOffer('v', `k-${p}`, p as never);
  all.forEach((p, k) => processEvent({ eventId: `t${k}`, purchaseRef: `T${k}`, offerKey: `k-${p}`, sellerAccount: 'v', status: 'approved', buyerEmail: 'tout@t.test', occurredAt: '2026-01-01T00:00:00Z' }));
  processEvent({ eventId: 'm1', purchaseRef: 'M1', offerKey: 'k-MAIN', sellerAccount: 'v', status: 'approved', buyerEmail: 'marie@t.test', occurredAt: '2026-01-01T00:00:00Z' });
  server = createServer((q, s) => { void handle(q, s); });
  await new Promise<void>((r) => server.listen(0, r));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  browser = await chromium.launch();
});
after(async () => { await browser?.close(); server.close(); rmSync(dir, { recursive: true, force: true }); });

async function clickNav(page: any, target: any) {
  await Promise.all([page.waitForNavigation({ timeout: 15000 }), target.click()]);
}

async function login(page: any, email: string) {
  await page.goto(base + '/connexion');
  await page.fill('input[name="email"]', email);
  await clickNav(page, page.locator('button[type="submit"]').first());
  const mail = readOutbox().find((m) => m.to === email)!; // le plus récent en premier
  const url = /(https?:\/\/\S+jeton=[^\s]+)/.exec(mail.text)![1].replace('http://localhost', base);
  await page.goto(url);
  await clickNav(page, page.getByRole('button', { name: 'Ouvrir mon espace' }));
  for (let k = 0; k < 4 && page.url().includes('/bienvenue'); k++) await clickNav(page, page.getByRole('button', { name: 'Passer cette étape' }).first());
  assert.match(page.url(), /\/accueil/);
}

async function noOverflow(page: any): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

test('parcours vertical : connexion, lecture, fiche, sauvegarde, rechargement, terminé et annulation', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const errors: string[] = []; page.on('pageerror', (e: Error) => errors.push(e.message));
  await page.goto(base + '/connexion');
  await page.screenshot({ path: join(SHOTS, 'mobile-connexion.png') });
  await login(page, 'marie@t.test');
  await page.screenshot({ path: join(SHOTS, 'mobile-accueil.png'), fullPage: false });
  assert.ok(await page.getByText('Je dois appeler quelqu’un').first().isVisible());
  await page.goto(base + '/parcours/m01-affermir-la-foi');
  await page.screenshot({ path: join(SHOTS, 'mobile-lecteur.png') });
  await clickNav(page, page.getByRole('button', { name: /Marquer comme terminé/ }));
  assert.ok(await page.getByText('Vous avez marqué ce contenu comme terminé.').isVisible());
  await clickNav(page, page.getByRole('button', { name: /Annuler « terminé »/ }));
  assert.ok(await page.getByRole('button', { name: /Marquer comme terminé/ }).isVisible());
  // Fiche F07 : remplir, attendre l’enregistrement, recharger
  await page.goto(base + '/fiches/f07-arbre-d-orientation');
  const remplir = page.getByRole('button', { name: /Remplir|Nouvelle copie|Commencer/ }).first();
  if (await remplir.count()) await clickNav(page, remplir);
  const champ = page.locator('input[type="text"]').nth(1);
  await champ.fill('Service d’écoute vérifié avec le pasteur');
  await page.waitForFunction(() => /Enregistré/.test(document.body.innerText), null, { timeout: 8000 });
  await page.screenshot({ path: join(SHOTS, 'mobile-fiche.png') });
  await page.reload();
  assert.equal(await page.locator('input[type="text"]').nth(1).inputValue(), 'Service d’écoute vérifié avec le pasteur');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('les compléments non achetés restent verrouillés dans le navigateur', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await login(page, 'marie@t.test');
  const r = await page.goto(base + '/complements/30-matins-avec-dieu/jour-01-avant-de-commencer');
  assert.notEqual(r.status(), 200);
  assert.ok(!(await page.content()).includes('Psaumes 5'));
  await ctx.close();
});

test('École : version animateur, version participant, chronomètre et mode présentation', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await login(page, 'tout@t.test');
  await page.goto(base + '/ecole/rencontre-07-ecouter-prier-orienter');
  assert.ok(await page.getByText('Préparer cette rencontre').isVisible());
  await page.screenshot({ path: join(SHOTS, 'desktop-ecole.png') });
  const chrono = page.locator('.chrono').first();
  await chrono.getByRole('button', { name: 'Démarrer' }).click();
  await page.waitForTimeout(1300);
  await chrono.getByRole('button', { name: 'Pause' }).click();
  assert.notEqual(await chrono.locator('.chrono-temps').textContent(), '05:00');
  await chrono.getByRole('button', { name: 'Réinitialiser' }).click();
  assert.equal(await chrono.locator('.chrono-temps').textContent(), '05:00');
  await page.getByRole('button', { name: 'Mode présentation' }).click();
  assert.ok(await page.locator('.presentation').isVisible());
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.presentation').count(), 0);
  await page.goto(base + '/ecole/rencontre-07-ecouter-prier-orienter?version=participant');
  assert.equal(await page.getByText('Préparer cette rencontre').count(), 0);
  await ctx.close();
});

test('30 matins : jours 1 et 3 terminés donnent 2/30 ; captures du complément', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await login(page, 'tout@t.test');
  for (const j of ['jour-01-avant-de-commencer', 'jour-03-le-berger-qui-cherche']) {
    await page.goto(base + `/complements/30-matins-avec-dieu/${j}`);
    await clickNav(page, page.getByRole('button', { name: /Marquer comme terminé/ }));
  }
  await page.goto(base + '/complements/30-matins-avec-dieu/ma-meditation-du-jour');
  assert.ok(await page.getByText('2/30 méditations terminées', { exact: false }).isVisible());
  await page.screenshot({ path: join(SHOTS, 'desktop-complement-ob01.png') });
  await page.goto(base + '/accueil');
  await page.screenshot({ path: join(SHOTS, 'desktop-accueil.png') });
  await page.goto(base + '/parcours/m07-ecouter-prier-orienter');
  await page.screenshot({ path: join(SHOTS, 'desktop-lecteur.png') });
  await page.goto(base + '/fiches/f12-tableau-de-bord-mensuel');
  await page.screenshot({ path: join(SHOTS, 'desktop-fiche.png') });
  await ctx.close();
  const m = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const p2 = await m.newPage(); await login(p2, 'tout@t.test');
  await p2.goto(base + '/complements/30-matins-avec-dieu/ma-meditation-du-jour');
  await p2.screenshot({ path: join(SHOTS, 'mobile-complement-ob01.png') });
  await p2.goto(base + '/ecole/rencontre-07-ecouter-prier-orienter');
  await p2.screenshot({ path: join(SHOTS, 'mobile-ecole.png') });
  await m.close();
});

test('aucun défilement horizontal aux largeurs demandées, en paysage et à 200 %', async () => {
  const pages = ['/accueil', '/parcours/m06-six-lecons-fondamentales', '/fiches/f01-plan-des-90-jours', '/fiches/f06-six-cartes-de-lecon', '/bibliotheque', '/ecole/rencontre-01-affermir-la-foi', '/complements/apres-l-evenement/preparer-un-evenement', '/suivi'];
  const sizes: [number, number, number][] = [[320, 640, 1], [360, 740, 1], [390, 844, 1], [430, 932, 1], [768, 1024, 1], [1024, 768, 1], [1440, 900, 1], [844, 390, 1], [1280, 800, 2]];
  const bad: string[] = [];
  for (const [w, h, zoom] of sizes) {
    // Zoom 200 % : viewport CSS divisé par deux, comme un navigateur zoomé.
    const ctx = await browser.newContext({ viewport: { width: Math.round(w / zoom), height: Math.round(h / zoom) }, deviceScaleFactor: zoom });
    const page = await ctx.newPage();
    await login(page, 'tout@t.test');
    for (const p of pages) {
      const r = await page.goto(base + p);
      if (r.status() !== 200) { bad.push(`${p} ${r.status()}`); continue; }
      const over = await noOverflow(page);
      if (over > 1) bad.push(`${w}×${h}${zoom > 1 ? ' zoom 200 %' : ''} ${p} : +${over}px`);
    }
    await ctx.close();
  }
  assert.deepEqual(bad, []);
});

test('navigation au clavier : lien d’évitement et focus visible', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await login(page, 'tout@t.test');
  await page.goto(base + '/accueil');
  await page.keyboard.press('Tab');
  const first = await page.evaluate(() => ({ text: document.activeElement?.textContent?.trim(), outline: getComputedStyle(document.activeElement as Element).outlineStyle }));
  assert.match(first.text ?? '', /contenu/i);
  assert.notEqual(first.outline, 'none');
  await ctx.close();
});
