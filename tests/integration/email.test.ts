// Parcours de connexion avec MAIL_TRANSPORT=smtp, contre un faux serveur SMTP local.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer as netServer, type Socket, type AddressInfo } from 'node:net';
import { createServer, type Server } from 'node:http';

const received: { rcpt: string; data: string }[] = [];
let failNext = false;
const smtp = netServer((sock: Socket) => {
  let buf = ''; let inData = false; let cur = { rcpt: '', data: '' };
  const w = (l: string) => sock.write(`${l}\r\n`);
  sock.on('data', (d) => {
    buf += d.toString();
    let i: number;
    while ((i = buf.indexOf('\r\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 2);
      if (inData) { if (line === '.') { inData = false; received.push(cur); cur = { rcpt: '', data: '' }; w('250 OK'); } else cur.data += `${line}\n`; continue; }
      const v = line.split(' ')[0].toUpperCase();
      if (v === 'EHLO') w('250 fake.local');
      else if (v === 'MAIL') w(failNext ? '451 Try later' : '250 OK');
      else if (v === 'RCPT') { cur.rcpt = line; w('250 OK'); }
      else if (v === 'DATA') { inData = true; w('354 Go'); }
      else if (v === 'QUIT') { w('221 Bye'); sock.end(); }
      else w('502 ?');
    }
  });
  sock.on('error', () => {});
  w('220 fake.local ESMTP');
});
await new Promise<void>((r) => smtp.listen(0, '127.0.0.1', r));

const dir = mkdtempSync(join(tmpdir(), 'afl-mail-'));
process.env.APP_MODE = 'test';
process.env.LOGIN_RESEND_WAIT_SEC = '0';
process.env.PUBLIC_URL = 'http://localhost';
process.env.MAIL_TRANSPORT = 'smtp';
process.env.MAIL_FROM = 'Formation <contact@exemple.fr>';
process.env.SMTP_HOST = 'localhost';
process.env.SMTP_PORT = String((smtp.address() as AddressInfo).port);
process.env.OUTBOX_DIR = join(dir, 'outbox');

const { openDb, getDb } = await import('../../server/db.ts');
const { handle } = await import('../../server/app.ts');
const { configProblems } = await import('../../server/config.ts');

let server: Server; let base = '';
before(async () => {
  openDb(join(dir, 'db.sqlite'));
  server = createServer((q, s) => { void handle(q, s); });
  await new Promise<void>((r) => server.listen(0, r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => { server.close(); smtp.close(); rmSync(dir, { recursive: true, force: true }); });

async function requestLink(email: string): Promise<Response> {
  const r1 = await fetch(`${base}/connexion`);
  const cookie = r1.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  const csrf = /name="csrf" value="([^"]+)"/.exec(await r1.text())![1];
  return fetch(`${base}/connexion`, { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ csrf, email, suite: '/accueil' }) });
}

test('la configuration SMTP est jugée complète', () => {
  assert.deepEqual(configProblems(), []);
});

test('le lien de connexion part par SMTP et fonctionne', async () => {
  const r = await requestLink('marie@exemple.fr');
  assert.equal(r.status, 200);
  const mail = received.at(-1)!;
  assert.equal(mail.rcpt, 'RCPT TO:<marie@exemple.fr>');
  const [, body] = mail.data.split('\n\n');
  const text = Buffer.from(body.replace(/\n/g, ''), 'base64').toString('utf8');
  const token = /jeton=([^&\s]+)/.exec(text)![1];
  const page = await fetch(`${base}/connexion/verifier?jeton=${token}`);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /name="jeton"/);
});

test('un échec SMTP affiche un message et ne bloque pas une nouvelle demande', async () => {
  failNext = true;
  const before = (getDb().prepare('SELECT COUNT(*) n FROM login_tokens').get() as { n: number }).n;
  const r = await requestLink('paul@exemple.fr');
  assert.equal(r.status, 503);
  assert.match(await r.text(), /n’a pas pu être envoyé/);
  const afterFail = (getDb().prepare('SELECT COUNT(*) n FROM login_tokens').get() as { n: number }).n;
  assert.equal(afterFail, before, 'le jeton non envoyé est supprimé');
  failNext = false;
  const r2 = await requestLink('paul@exemple.fr');
  assert.equal(r2.status, 200);
});
