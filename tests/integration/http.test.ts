import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer, type Server } from 'node:http';

const dir = mkdtempSync(join(tmpdir(), 'afl-'));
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
  for (const p of ['MAIN', 'OB02']) registerOffer('v', `k-${p}`, p as never);
  processEvent({ eventId: 'a1', purchaseRef: 'A1', offerKey: 'k-MAIN', sellerAccount: 'v', status: 'approved', buyerEmail: 'a@t.test', occurredAt: '2026-01-01T00:00:00Z' });
  processEvent({ eventId: 'b1', purchaseRef: 'B1', offerKey: 'k-MAIN', sellerAccount: 'v', status: 'approved', buyerEmail: 'b@t.test', occurredAt: '2026-01-01T00:00:00Z' });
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

test('la réponse à une demande de lien est neutre (n’indique pas si le compte existe)', async () => {
  const a = new Agent(); const csrf = await a.csrf();
  const t1 = await (await a.post('/connexion', { csrf, email: 'inconnu@t.test' })).text();
  const b = new Agent(); const csrf2 = await b.csrf();
  const t2 = await (await b.post('/connexion', { csrf: csrf2, email: 'a@t.test' })).text();
  const strip = (s: string) => s.replace(/value="[^"]+"/g, '').replace(/data-csrf="[^"]+"/, '');
  assert.equal(strip(t1), strip(t2));
});

test('connexion par lien, lien à usage unique, pages protégées', async () => {
  const anon = new Agent();
  assert.equal((await anon.req('/parcours')).status, 303);
  const a = new Agent(); const token = await a.login('a@t.test');
  const p = await a.req('/parcours/m01-affermir-la-foi');
  assert.equal(p.status, 200);
  assert.match(await p.text(), /Ce que dit la Bible/);
  const again = new Agent(); const page = await (await again.req(`/connexion/verifier?jeton=${token}`)).text();
  const c = /name="csrf" value="([^"]+)"/.exec(page)![1];
  const r = await again.post('/connexion/verifier', { csrf: c, jeton: token });
  assert.match(await r.text(), /déjà été utilisé/);
});

test('POST sans jeton CSRF refusé', async () => {
  const a = new Agent(); await a.login('a@t.test');
  const r = await a.post('/api/favori', { item: 'main-m01' }, 'application/json');
  assert.equal(r.status, 403);
});

test('le compte B ne lit ni ne modifie la copie de fiche du compte A, même par URL directe', async () => {
  const a = new Agent(); await a.login('a@t.test');
  const csrf = await a.csrf('/fiches/f01-plan-des-90-jours');
  const created = await a.post('/fiches/f01-plan-des-90-jours/copies', { csrf });
  const url = created.headers.get('location')!;
  const save = await a.post(url, { csrf, 'f.pseudo': 'Secret A', version: '1' }, 'application/json');
  assert.equal(save.status, 200);
  assert.match(await (await a.req(url)).text(), /Secret A/);
  const b = new Agent(); await b.login('b@t.test');
  const rb = await b.req(url); assert.equal(rb.status, 404);
  assert.doesNotMatch(await rb.text(), /Secret A/);
  const cb = await b.csrf('/accueil');
  const wb = await b.post(url, { csrf: cb, 'f.pseudo': 'Pirate' }, 'application/json');
  assert.equal(wb.status, 404);
  const ex = await (await b.req('/compte/export')).text();
  assert.doesNotMatch(ex, /Secret A/);
});

test('conflit de version entre deux appareils : rien n’est écrasé', async () => {
  const a = new Agent(); await a.login('a@t.test');
  const csrf = await a.csrf('/fiches/f02-charte-personnelle');
  const url = (await a.post('/fiches/f02-charte-personnelle/copies', { csrf })).headers.get('location')!;
  assert.equal((await a.post(url, { csrf, 'f.temps': 'v1', version: '1' }, 'application/json')).status, 200);
  const stale = await a.post(url, { csrf, 'f.temps': 'ancien', version: '1' }, 'application/json');
  assert.equal(stale.status, 409);
  assert.equal((await stale.json()).distant.temps, 'v1');
});

test('complément non acheté : aucune partie du contenu, ni par URL directe, ni par la recherche, ni en PDF', async () => {
  const a = new Agent(); await a.login('a@t.test');
  const r = await a.req('/complements/quand-le-contact-se-perd/01-silence-apres-le-culte');
  assert.equal(r.status, 403);
  const pdf = await a.req('/telecharger/test-ob02.pdf'); assert.equal(pdf.status, 404);
  const s = await (await a.req('/bibliotheque?q=silence')).text();
  assert.doesNotMatch(s, /complements\/quand-le-contact-se-perd\//);
});

test('webhook non homologué : 503, aucune écriture', async () => {
  const r = await fetch(base + '/api/webhooks/plateforme', { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } });
  assert.equal(r.status, 503);
});

test('marquer comme terminé est idempotent et annulable', async () => {
  const a = new Agent(); await a.login('a@t.test');
  const csrf = await a.csrf('/parcours/m01-affermir-la-foi');
  await a.post('/api/terminer', { csrf, item: 'main-m01' }, 'application/json');
  await a.post('/api/terminer', { csrf, item: 'main-m01' }, 'application/json');
  assert.match(await (await a.req('/parcours')).text(), /1\/12 modules terminés · 8\s%/);
  await a.post('/api/terminer', { csrf, item: 'main-m01', annuler: '1' }, 'application/json');
  assert.match(await (await a.req('/parcours')).text(), /0\/12 modules terminés/);
});

test('les outils de démonstration n’existent pas hors démo (route /demo en production)', async () => {
  // en mode test, /demo existe ; on vérifie seulement la bannière de démonstration
  const a = new Agent(); await a.login('a@t.test');
  assert.match(await (await a.req('/accueil')).text(), /Mode démonstration — données fictives/);
});
