// Tests du client SMTP contre un faux serveur local (aucun e-mail réel n’est envoyé).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer as netServer, type Socket, type AddressInfo } from 'node:net';
import { createServer as tlsServer, TLSSocket, createSecureContext } from 'node:tls';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sendSmtp, buildMessage, encodeHeader, addressOf } from '../../server/smtp.ts';

interface Capture { commands: string[]; data: string; tls: boolean }
interface FakeOpts { starttls?: boolean; auth?: string; rejectRcpt?: boolean; implicitTls?: boolean }

function makeCert(): { key: Buffer; cert: Buffer } | null {
  const dir = mkdtempSync(join(tmpdir(), 'smtp-cert-'));
  try {
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=localhost',
      '-keyout', join(dir, 'k.pem'), '-out', join(dir, 'c.pem')], { stdio: 'ignore' });
    return { key: readFileSync(join(dir, 'k.pem')), cert: readFileSync(join(dir, 'c.pem')) };
  } catch { return null; } finally { rmSync(dir, { recursive: true, force: true }); }
}
const CERT = makeCert();

function serve(opts: FakeOpts): Promise<{ port: number; cap: Capture; close: () => void }> {
  const cap: Capture = { commands: [], data: '', tls: !!opts.implicitTls };
  const session = (sock: Socket) => {
    let buf = ''; let inData = false; let loginSteps = 0;
    const w = (l: string) => sock.write(`${l}\r\n`);
    const onData = (d: Buffer) => {
      buf += d.toString('utf8');
      let i: number;
      while ((i = buf.indexOf('\r\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 2);
        if (inData) {
          if (line === '.') { inData = false; w('250 OK queued'); } else cap.data += `${line}\n`;
          continue;
        }
        cap.commands.push(line);
        if (loginSteps > 0) { loginSteps -= 1; w(loginSteps === 0 ? '235 Authenticated' : '334 UGFzc3dvcmQ6'); continue; }
        const verb = line.split(' ')[0].toUpperCase();
        if (verb === 'EHLO') {
          const ext = ['250-fake.local'];
          if (opts.starttls && !cap.tls) ext.push('250-STARTTLS');
          if (opts.auth) ext.push(`250-AUTH ${opts.auth}`);
          ext.push('250 8BITMIME');
          sock.write(ext.join('\r\n') + '\r\n');
        } else if (verb === 'STARTTLS') {
          w('220 Go ahead');
          sock.removeListener('data', onData);
          const secure = new TLSSocket(sock, { isServer: true, secureContext: createSecureContext({ key: CERT!.key, cert: CERT!.cert }) });
          cap.tls = true;
          secure.on('data', onData);
          sock = secure as unknown as Socket;
        } else if (verb === 'AUTH') {
          if (/^AUTH LOGIN$/i.test(line)) { loginSteps = 2; w('334 VXNlcm5hbWU6'); } else w('235 Authenticated');
        } else if (verb === 'MAIL') w('250 OK');
        else if (verb === 'RCPT') w(opts.rejectRcpt ? '550 No such user' : '250 OK');
        else if (verb === 'DATA') { inData = true; w('354 End with .'); }
        else if (verb === 'QUIT') { w('221 Bye'); sock.end(); }
        else w('502 Unknown');
      }
    };
    sock.on('data', onData);
    sock.on('error', () => {});
    w('220 fake.local ESMTP');
  };
  const srv = opts.implicitTls ? tlsServer({ key: CERT!.key, cert: CERT!.cert }, session) : netServer(session);
  return new Promise((res) => srv.listen(0, () => res({ port: (srv.address() as AddressInfo).port, cap, close: () => srv.close() })));
}

const MSG = { from: 'Formation pour affermir la foi <contact@exemple.fr>', to: 'personne@exemple.fr', subject: 'Votre lien de connexion — essai', text: 'Bonjour,\nVoici le lien.\n.\nFin.' };

function decodedBody(cap: Capture): string {
  const [, body] = cap.data.split('\n\n');
  return Buffer.from(body.replace(/\n/g, ''), 'base64').toString('utf8');
}

test('buildMessage : en-têtes encodés et corps en base64', () => {
  assert.equal(addressOf('Nom <a@b.fr>'), 'a@b.fr');
  assert.equal(encodeHeader('Hello'), 'Hello');
  assert.match(encodeHeader('Évènement'), /^=\?UTF-8\?B\?/);
  const raw = buildMessage(MSG, 'exemple.fr');
  assert.match(raw, /^From: Formation pour affermir la foi <contact@exemple\.fr>\r\n/);
  assert.match(buildMessage({ ...MSG, from: 'Équipe <contact@exemple.fr>' }, 'exemple.fr'), /^From: =\?UTF-8\?B\?[^?]+\?= <contact@exemple\.fr>\r\n/);
  assert.match(raw, /\r\nSubject: =\?UTF-8\?B\?/);
  assert.match(raw, /\r\nTo: personne@exemple\.fr\r\n/);
  assert.match(raw, /Content-Transfer-Encoding: base64/);
});

test('envoi en clair vers localhost avec AUTH PLAIN', async () => {
  const s = await serve({ auth: 'PLAIN LOGIN' });
  try {
    await sendSmtp({ host: 'localhost', port: s.port, security: 'starttls', user: 'u', pass: 'p' }, MSG);
    assert.ok(s.cap.commands.some((c) => c.startsWith('AUTH PLAIN ')));
    assert.ok(s.cap.commands.includes('MAIL FROM:<contact@exemple.fr>'));
    assert.ok(s.cap.commands.includes('RCPT TO:<personne@exemple.fr>'));
    assert.equal(decodedBody(s.cap), 'Bonjour,\r\nVoici le lien.\r\n.\r\nFin.');
  } finally { s.close(); }
});

test('AUTH LOGIN si le serveur ne propose que LOGIN', async () => {
  const s = await serve({ auth: 'LOGIN' });
  try {
    await sendSmtp({ host: 'localhost', port: s.port, security: 'starttls', user: 'u', pass: 'p' }, MSG);
    assert.ok(s.cap.commands.includes('AUTH LOGIN'));
  } finally { s.close(); }
});

test('STARTTLS : passage en TLS avant l’authentification', { skip: !CERT && 'openssl absent' }, async () => {
  const s = await serve({ starttls: true, auth: 'PLAIN' });
  try {
    await sendSmtp({ host: 'localhost', port: s.port, security: 'starttls', user: 'u', pass: 'p', insecureTls: true }, MSG);
    const iStart = s.cap.commands.indexOf('STARTTLS');
    const iAuth = s.cap.commands.findIndex((c) => c.startsWith('AUTH'));
    assert.ok(iStart >= 0 && iAuth > iStart, 'AUTH doit suivre STARTTLS');
    assert.equal(s.cap.tls, true);
    assert.equal(decodedBody(s.cap).startsWith('Bonjour'), true);
  } finally { s.close(); }
});

test('TLS implicite (port 465)', { skip: !CERT && 'openssl absent' }, async () => {
  const s = await serve({ implicitTls: true, auth: 'PLAIN' });
  try {
    await sendSmtp({ host: 'localhost', port: s.port, security: 'tls', user: 'u', pass: 'p', insecureTls: true }, MSG);
    assert.ok(s.cap.commands.includes('RCPT TO:<personne@exemple.fr>'));
  } finally { s.close(); }
});

test('refuse l’envoi en clair vers un hôte non local sans STARTTLS', async () => {
  const s = await serve({ auth: 'PLAIN' });
  try {
    await assert.rejects(sendSmtp({ host: '127.0.0.2', port: s.port, security: 'starttls', user: 'u', pass: 'p' }, MSG), /envoi en clair refusé/);
    assert.ok(!s.cap.commands.some((c) => c.startsWith('AUTH')), 'aucun mot de passe ne doit partir en clair');
  } finally { s.close(); }
});

test('refuse les retours à la ligne dans les en-têtes', async () => {
  await assert.rejects(sendSmtp({ host: 'localhost', port: 1, security: 'starttls' }, { ...MSG, subject: 'a\r\nBcc: x@y.fr' }), /retour à la ligne/);
});

test('remonte une erreur 5xx du serveur', async () => {
  const s = await serve({ rejectRcpt: true });
  try {
    await assert.rejects(sendSmtp({ host: 'localhost', port: s.port, security: 'starttls' }, MSG), /RCPT TO refusé \(550/);
  } finally { s.close(); }
});
