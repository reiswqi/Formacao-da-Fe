import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer, type Server } from 'node:http';

const dir = mkdtempSync(join(tmpdir(), 'afl-crawl-'));
process.env.APP_MODE = 'test';
process.env.LOGIN_RESEND_WAIT_SEC = '0';
process.env.OUTBOX_DIR = join(dir, 'outbox');
process.env.PDF_DIR = join(dir, 'pdf');
process.env.PUBLIC_URL = 'http://localhost';
mkdirSync(process.env.PDF_DIR, { recursive: true });
writeFileSync(join(process.env.PDF_DIR, 'test-ob02.pdf'), '%PDF-1.4 test');
writeFileSync(join(process.env.PDF_DIR, 'manifest.json'), JSON.stringify({ files: [{ id: 't', file: 'test-ob02.pdf', title: 't', zone: 'OB02', productId: 'OB02', pages: 1, kind: 'volume' }] }));

const { openDb } = await import('../../server/db.ts');
const { handle } = await import('../../server/app.ts');
const { registerOffer, processEvent } = await import('../../server/purchases.ts');
const { readOutbox } = await import('../../server/mail.ts');

let server: Server; let base = '';
before(async () => {
  openDb(join(dir, 'db.sqlite'));
  const all = ['MAIN', 'OB01', 'OB02', 'OB03', 'OB04', 'OB05', 'OB06', 'OB07', 'OB08'];
  for (const p of all) registerOffer('v', `k-${p}`, p as never);
  all.forEach((p, k) => processEvent({ eventId: `t${k}`, purchaseRef: `T${k}`, offerKey: `k-${p}`, sellerAccount: 'v', status: 'approved', buyerEmail: 'tout@t.test', occurredAt: '2026-01-01T00:00:00Z' }));
  processEvent({ eventId: 'm1', purchaseRef: 'M1', offerKey: 'k-MAIN', sellerAccount: 'v', status: 'approved', buyerEmail: 'main@t.test', occurredAt: '2026-01-01T00:00:00Z' });
  server = createServer((q, s) => { void handle(q, s); });
  await new Promise<void>((r) => server.listen(0, r));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
after(() => { server.close(); rmSync(dir, { recursive: true, force: true }); });

class Agent {
  jar = new Map<string, string>();
  cookie() { return [...this.jar].map(([k, v]) => `${k}=${v}`).join('; '); }
  async req(path: string, init: RequestInit = {}) {
    const r = await fetch(base + path, { ...init, redirect: 'manual', headers: { ...(init.headers as Record<string, string> ?? {}), cookie: this.cookie() } });
    for (const c of r.headers.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); this.jar.set(kv.slice(0, i), kv.slice(i + 1)); }
    return r;
  }
  async csrf(path = '/connexion') { const h = await (await this.req(path)).text(); return /name="csrf" value="([^"]+)"/.exec(h)?.[1] ?? /data-csrf="([^"]+)"/.exec(h)![1]; }
  async post(path: string, data: Record<string, string>, accept = 'text/html') {
    return this.req(path, { method: 'POST', body: new URLSearchParams(data), headers: { 'content-type': 'application/x-www-form-urlencoded', accept } });
  }
  async login(email: string) {
    const csrf = await this.csrf();
    const r = await this.post('/connexion', { csrf, email, suite: '/accueil' });
    assert.equal(r.status, 200);
    const mail = readOutbox().find((m) => m.to === email)!;
    const token = /jeton=([^&\s]+)/.exec(mail.text)![1];
    const page = await (await this.req(`/connexion/verifier?jeton=${token}`)).text();
    const c2 = /name="csrf" value="([^"]+)"/.exec(page)![1];
    const v = await this.post('/connexion/verifier', { csrf: c2, jeton: token, suite: '/accueil' });
    assert.equal(v.status, 303);
    return token;
  }
}

const { loadRegistry, urlFor } = await import('../../lib/content.ts');

const SUSPECT = /\bundefined\b|\[object |\bNaN\b|[Ll]orem ipsum/;

test('chaque contenu du catalogue s’affiche sans erreur pour un compte qui possède tout', async () => {
  const a = new Agent(); await a.login('tout@t.test');
  const items = loadRegistry().items;
  const urls = new Set<string>(['/accueil', '/parcours', '/bibliotheque', '/ecole', '/complements', '/suivi', '/favoris', '/plus', '/aide', '/compte', '/appel', '/bibliotheque?q=priere']);
  for (const it of items) {
    urls.add(urlFor(it));
    if (it.type === 'fiche') urls.add(`${urlFor(it)}/vierge`);
    if (it.type === 'rencontre') urls.add(`${urlFor(it)}?version=participant`);
  }
  const bad: string[] = [];
  for (const u of urls) {
    const r = await a.req(u);
    const t = await r.text();
    if (r.status !== 200) bad.push(`${u} → ${r.status}`);
    else if (SUSPECT.test(t.replace(/<script[\s\S]*?<\/script>/g, ''))) bad.push(`${u} → texte suspect « ${SUSPECT.exec(t)![0]} »`);
  }
  assert.deepEqual(bad, []);
  assert.ok(urls.size > 200, `seulement ${urls.size} pages visitées`);
});

test('un acheteur du parcours principal voit tout le parcours, les bonus et l’École, mais aucun complément', async () => {
  const a = new Agent(); await a.login('main@t.test');
  for (const it of loadRegistry().items) {
    const r = await a.req(urlFor(it)); await r.text();
    if (it.productId === 'MAIN') assert.equal(r.status, 200, urlFor(it));
    else if (it.type !== 'guide' || it.order !== 0) assert.notEqual(r.status, 200, `${urlFor(it)} ne devrait pas être lisible`);
  }
});

test('30 matins : terminer les jours 1 et 3 affiche 2/30 et propose le jour 2', async () => {
  const a = new Agent(); await a.login('tout@t.test');
  const csrf = await a.csrf('/accueil');
  await a.post('/api/terminer', { csrf, item: 'ob01-j01' }, 'application/json');
  await a.post('/api/terminer', { csrf, item: 'ob01-j03' }, 'application/json');
  const t = await (await a.req('/complements/30-matins-avec-dieu/ma-meditation-du-jour')).text();
  assert.match(t, /2\/30 méditations terminées/);
  assert.match(t, /Jour 2 · Être d’abord aimé/);
});

test('cahier d’exercices : la réponse « pour mon plan » d’une unité remonte dans le plan personnel', async () => {
  const a = new Agent(); await a.login('tout@t.test');
  const page = await (await a.req('/complements/cahier-d-exercices/unite-01')).text();
  const ids = [...page.matchAll(/data-field="(ob08-u01:r\d+)"/g)].map((m) => m[1]);
  assert.ok(ids.length >= 4);
  const last = ids.sort().pop()!;
  const csrf = await a.csrf('/accueil');
  const r = await a.post('/api/champ', { csrf, champ: last, valeur: 'Accompagner une personne à la fois.' }, 'application/json');
  assert.ok(r.status < 300, `statut ${r.status}`);
  const plan = await (await a.req('/complements/cahier-d-exercices/mon-plan-personnel')).text();
  assert.match(plan, /Accompagner une personne à la fois\./);
});
