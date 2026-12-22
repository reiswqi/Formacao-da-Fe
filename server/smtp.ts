// Client SMTP minimal, sans dépendance : TLS implicite (port 465) ou STARTTLS (port 587),
// authentification PLAIN ou LOGIN, message texte UTF-8 encodé en base64.
// Le texte en clair n’est autorisé que vers localhost (tests et relais local).
import { connect as netConnect, type Socket } from 'node:net';
import { connect as tlsConnect, type TLSSocket } from 'node:tls';
import { randomUUID } from 'node:crypto';

export interface SmtpOptions {
  host: string;
  port: number;
  /** 'tls' : TLS dès la connexion (465) ; 'starttls' : passage en TLS après EHLO (587). */
  security: 'tls' | 'starttls';
  user?: string;
  pass?: string;
  /** Nom annoncé dans EHLO. */
  clientName?: string;
  timeoutMs?: number;
  /** Uniquement pour les tests : accepte un certificat non vérifié. */
  insecureTls?: boolean;
}

export interface SmtpMessage { from: string; to: string; subject: string; text: string }

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);

/** Extrait l’adresse de « Nom <adresse> » ou renvoie la chaîne telle quelle. */
export function addressOf(s: string): string {
  const m = /<([^<>\s]+)>\s*$/.exec(s);
  return (m ? m[1] : s).trim();
}

function assertNoLineBreak(label: string, v: string): void {
  if (/[\r\n]/.test(v)) throw new Error(`SMTP : ${label} contient un retour à la ligne`);
}

/** Encodage d’en-tête RFC 2047 si nécessaire (texte non ASCII). */
export function encodeHeader(v: string): string {
  // eslint-disable-next-line no-control-regex
  if (/^[\x20-\x7e]*$/.test(v)) return v;
  return `=?UTF-8?B?${Buffer.from(v, 'utf8').toString('base64')}?=`;
}

function encodeFrom(from: string): string {
  const m = /^\s*(.*?)\s*<([^<>\s]+)>\s*$/.exec(from);
  if (!m || !m[1]) return addressOf(from);
  return `${encodeHeader(m[1].replace(/^"|"$/g, ''))} <${m[2]}>`;
}

export function buildMessage(msg: SmtpMessage, domain: string): string {
  const body = Buffer.from(msg.text.replace(/\r?\n/g, '\r\n'), 'utf8').toString('base64').replace(/.{1,76}/g, '$&\r\n');
  const headers = [
    `From: ${encodeFrom(msg.from)}`,
    `To: ${addressOf(msg.to)}`,
    `Subject: ${encodeHeader(msg.subject)}`,
    `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${randomUUID()}@${domain}>`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
  ];
  return `${headers.join('\r\n')}\r\n\r\n${body}`;
}

/** Lecteur de réponses SMTP (gère les réponses multilignes « 250-… » / « 250 … »). */
class Conversation {
  private buf = '';
  private waiters: ((line: { code: number; text: string } | Error) => void)[] = [];
  private lines: string[] = [];
  socket: Socket | TLSSocket;
  constructor(socket: Socket | TLSSocket) { this.socket = socket; this.attach(socket); }

  attach(socket: Socket | TLSSocket): void {
    this.socket = socket;
    socket.setEncoding('utf8');
    socket.on('data', (d: string) => { this.buf += d; this.drain(); });
    socket.on('error', (e) => this.fail(e));
    socket.on('close', () => this.fail(new Error('SMTP : connexion fermée par le serveur')));
  }

  private fail(e: Error): void { const w = this.waiters.splice(0); w.forEach((f) => f(e)); }

  private drain(): void {
    let i: number;
    while ((i = this.buf.indexOf('\n')) >= 0) {
      const line = this.buf.slice(0, i).replace(/\r$/, '');
      this.buf = this.buf.slice(i + 1);
      this.lines.push(line);
      if (/^\d{3} /.test(line) || /^\d{3}$/.test(line)) {
        const text = this.lines.map((l) => l.slice(4)).join('\n');
        const code = Number(line.slice(0, 3));
        this.lines = [];
        const w = this.waiters.shift();
        if (w) w({ code, text });
      }
    }
  }

  read(): Promise<{ code: number; text: string }> {
    return new Promise((resolve, reject) => this.waiters.push((r) => (r instanceof Error ? reject(r) : resolve(r))));
  }

  async cmd(line: string, expect: number[], label = line.split(' ')[0]): Promise<{ code: number; text: string }> {
    this.socket.write(`${line}\r\n`);
    const r = await this.read();
    if (!expect.includes(r.code)) throw new Error(`SMTP : ${label} refusé (${r.code} ${r.text.split('\n')[0]})`);
    return r;
  }
}

export async function sendSmtp(opts: SmtpOptions, msg: SmtpMessage): Promise<void> {
  for (const [k, v] of Object.entries({ from: msg.from, to: msg.to, subject: msg.subject })) assertNoLineBreak(k, v);
  const plaintextOk = LOCAL_HOSTS.has(opts.host);
  const timeoutMs = opts.timeoutMs ?? 20_000;
  const clientName = opts.clientName ?? 'localhost';
  const tlsOpts = { host: opts.host, servername: LOCAL_HOSTS.has(opts.host) ? undefined : opts.host, rejectUnauthorized: !opts.insecureTls };

  const raw: Socket | TLSSocket = opts.security === 'tls'
    ? tlsConnect({ ...tlsOpts, port: opts.port })
    : netConnect({ host: opts.host, port: opts.port });
  const timer = setTimeout(() => raw.destroy(new Error('SMTP : délai dépassé')), timeoutMs);
  const c = new Conversation(raw);
  try {
    const greet = await c.read();
    if (greet.code !== 220) throw new Error(`SMTP : accueil inattendu (${greet.code})`);
    let ehlo = await c.cmd(`EHLO ${clientName}`, [250]);
    let secure = opts.security === 'tls';
    if (!secure) {
      if (/^STARTTLS\b/im.test(ehlo.text)) {
        await c.cmd('STARTTLS', [220]);
        const upgraded = tlsConnect({ ...tlsOpts, socket: c.socket as Socket });
        raw.removeAllListeners('data'); raw.removeAllListeners('close'); raw.removeAllListeners('error');
        await new Promise<void>((res, rej) => { upgraded.once('secureConnect', res); upgraded.once('error', rej); });
        c.attach(upgraded);
        secure = true;
        ehlo = await c.cmd(`EHLO ${clientName}`, [250]);
      } else if (!plaintextOk) {
        throw new Error('SMTP : le serveur ne propose pas STARTTLS ; envoi en clair refusé');
      }
    }
    if (opts.user) {
      if (!secure && !plaintextOk) throw new Error('SMTP : authentification refusée sans TLS');
      const auth = /^AUTH[ =](.*)$/im.exec(ehlo.text)?.[1].toUpperCase().split(/\s+/) ?? [];
      if (auth.includes('PLAIN') || !auth.includes('LOGIN')) {
        const token = Buffer.from(`\0${opts.user}\0${opts.pass ?? ''}`, 'utf8').toString('base64');
        await c.cmd(`AUTH PLAIN ${token}`, [235], 'AUTH');
      } else {
        await c.cmd('AUTH LOGIN', [334], 'AUTH');
        await c.cmd(Buffer.from(opts.user, 'utf8').toString('base64'), [334], 'AUTH (identifiant)');
        await c.cmd(Buffer.from(opts.pass ?? '', 'utf8').toString('base64'), [235], 'AUTH (mot de passe)');
      }
    }
    const fromAddr = addressOf(msg.from);
    await c.cmd(`MAIL FROM:<${fromAddr}>`, [250], 'MAIL FROM');
    await c.cmd(`RCPT TO:<${addressOf(msg.to)}>`, [250, 251], 'RCPT TO');
    await c.cmd('DATA', [354]);
    const data = buildMessage(msg, fromAddr.split('@')[1] || 'localhost').replace(/^\./gm, '..');
    await c.cmd(`${data}\r\n.`, [250], 'DATA (contenu)');
    c.socket.write('QUIT\r\n');
  } finally {
    clearTimeout(timer);
    c.socket.end();
  }
}
