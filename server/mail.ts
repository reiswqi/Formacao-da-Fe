// Adaptateur d’envoi. En démonstration, les messages sont écrits dans data/outbox
// et consultables sur /demo/courriels. Aucun e-mail réel n’est envoyé sans configuration SMTP explicite.
import { mkdirSync, writeFileSync, readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { config } from './config.ts';

export interface Mail { to: string; subject: string; text: string; html?: string }

export async function sendMail(m: Mail): Promise<void> {
  if (config.mailTransport === 'outbox') {
    mkdirSync(config.outboxDir, { recursive: true });
    const id = `${Date.now()}-${randomUUID().slice(0, 8)}`;
    writeFileSync(join(config.outboxDir, `${id}.json`), JSON.stringify({ ...m, at: new Date().toISOString() }, null, 2));
    return;
  }
  // Production : brancher ici un fournisseur SMTP ou transactionnel après validation du propriétaire.
  throw new Error('Transport d’e-mail non configuré. Voir docs/publication.md.');
}

export function readOutbox(): (Mail & { id: string; at: string })[] {
  if (!existsSync(config.outboxDir)) return [];
  return readdirSync(config.outboxDir).filter((f) => f.endsWith('.json')).sort().reverse()
    .map((f) => ({ id: f.replace(/\.json$/, ''), ...JSON.parse(readFileSync(join(config.outboxDir, f), 'utf8')) }));
}
