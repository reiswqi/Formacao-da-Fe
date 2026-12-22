// Adaptateur d’envoi. En démonstration, les messages sont écrits dans data/outbox
// et consultables sur /demo/courriels. Avec MAIL_TRANSPORT=smtp, ils partent par le serveur SMTP configuré
// (server/smtp.ts). Aucun e-mail réel n’est envoyé sans cette configuration explicite.
import { mkdirSync, writeFileSync, readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { config } from './config.ts';
import { sendSmtp } from './smtp.ts';

export interface Mail { to: string; subject: string; text: string; html?: string }

export async function sendMail(m: Mail): Promise<void> {
  if (config.mailTransport === 'outbox') {
    mkdirSync(config.outboxDir, { recursive: true });
    const id = `${Date.now()}-${randomUUID().slice(0, 8)}`;
    writeFileSync(join(config.outboxDir, `${id}.json`), JSON.stringify({ ...m, at: new Date().toISOString() }, null, 2));
    return;
  }
  if (config.mailTransport === 'smtp') {
    await sendSmtp(
      { host: config.smtp.host, port: config.smtp.port, security: config.smtp.security, user: config.smtp.user || undefined, pass: config.smtp.pass || undefined,
        clientName: new URL(config.publicUrl).hostname },
      { from: config.mailFrom, to: m.to, subject: m.subject, text: m.text },
    );
    return;
  }
  throw new Error(`Transport d’e-mail inconnu : ${config.mailTransport}`);
}

export function readOutbox(): (Mail & { id: string; at: string })[] {
  if (!existsSync(config.outboxDir)) return [];
  return readdirSync(config.outboxDir).filter((f) => f.endsWith('.json')).sort().reverse()
    .map((f) => ({ id: f.replace(/\.json$/, ''), ...JSON.parse(readFileSync(join(config.outboxDir, f), 'utf8')) }));
}
