import { existsSync, readFileSync } from 'node:fs';

// Chargement minimal de .env (sans dépendance). Les variables déjà définies priment.
const envFile = new URL('../.env', import.meta.url).pathname;
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^"(.*)"$/, '$1');
  }
}

export type AppMode = 'demo' | 'production' | 'test';

export const config = {
  mode: (process.env.APP_MODE ?? 'production') as AppMode,
  port: Number(process.env.PORT ?? 3000),
  publicUrl: process.env.PUBLIC_URL ?? 'http://localhost:3000',
  databasePath: process.env.DATABASE_PATH ?? new URL('../data/app.sqlite', import.meta.url).pathname,
  supportEmail: process.env.SUPPORT_EMAIL ?? '',
  mailTransport: process.env.MAIL_TRANSPORT ?? 'outbox',
  mailFrom: process.env.MAIL_FROM ?? 'Formation pour affermir la foi <no-reply@example.org>',
  smtp: {
    host: process.env.SMTP_HOST ?? '',
    port: Number(process.env.SMTP_PORT ?? 587),
    security: (process.env.SMTP_SECURITY ?? (process.env.SMTP_PORT === '465' ? 'tls' : 'starttls')) as 'tls' | 'starttls',
    user: process.env.SMTP_USER ?? '',
    pass: process.env.SMTP_PASS ?? '',
  },
  hottok: process.env.HOTMART_HOTTOK ?? '',
  defaultTimezone: process.env.DEFAULT_TIMEZONE ?? 'Europe/Paris',
  outboxDir: process.env.OUTBOX_DIR ?? new URL('../data/outbox/', import.meta.url).pathname,
  sitePassword: process.env.SITE_PASSWORD ?? '',
  pdfDir: process.env.PDF_DIR ?? new URL('../storage/pdf/', import.meta.url).pathname,
};

export const isDemo = () => config.mode === 'demo' || config.mode === 'test';

/** Erreurs de configuration bloquantes au démarrage (sans jamais afficher de secret). */
export function configProblems(): string[] {
  const p: string[] = [];
  if (!['outbox', 'smtp'].includes(config.mailTransport)) p.push(`MAIL_TRANSPORT inconnu : ${config.mailTransport} (attendu : outbox ou smtp)`);
  if (config.mailTransport === 'smtp') {
    if (!config.smtp.host) p.push('MAIL_TRANSPORT=smtp mais SMTP_HOST est vide');
    if (!Number.isInteger(config.smtp.port) || config.smtp.port <= 0) p.push('SMTP_PORT invalide');
    if (!['tls', 'starttls'].includes(config.smtp.security)) p.push('SMTP_SECURITY doit valoir tls ou starttls');
    if (config.smtp.user && !config.smtp.pass) p.push('SMTP_USER est défini mais SMTP_PASS est vide');
    if (/example\.org/.test(config.mailFrom)) p.push('MAIL_FROM doit être une adresse de votre domaine (actuellement example.org)');
  }
  if (config.mode === 'production' && config.mailTransport !== 'smtp') p.push('En production, MAIL_TRANSPORT doit valoir smtp : sans envoi réel, personne ne peut se connecter');
  return p;
}
