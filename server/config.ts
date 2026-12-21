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
  hottok: process.env.HOTMART_HOTTOK ?? '',
  defaultTimezone: process.env.DEFAULT_TIMEZONE ?? 'Europe/Paris',
  outboxDir: process.env.OUTBOX_DIR ?? new URL('../data/outbox/', import.meta.url).pathname,
  sitePassword: process.env.SITE_PASSWORD ?? '',
  pdfDir: process.env.PDF_DIR ?? new URL('../storage/pdf/', import.meta.url).pathname,
};

export const isDemo = () => config.mode === 'demo' || config.mode === 'test';
