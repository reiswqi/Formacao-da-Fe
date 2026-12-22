// Connexion par lien temporaire, sessions par cookie HttpOnly, protection CSRF.
import { randomBytes, createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { getDb, now } from './db.ts';
import { config } from './config.ts';
import { sendMail } from './mail.ts';
import { attachPurchasesToUser } from './purchases.ts';

export const TOKEN_TTL_MIN = 20;
export const RESEND_WAIT_SEC = Number(process.env.LOGIN_RESEND_WAIT_SEC ?? 60);
const SESSION_DAYS = 60;

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

export interface User {
  id: string; email: string; display_name: string | null; role: 'eleve' | 'admin' | 'editeur';
  prefs: string; onboarding: string | null; timezone: string; created_at: string;
}
export interface Session { id_hash: string; user_id: string; csrf: string; created_at: string; last_seen_at: string; user_agent: string | null }

export function normalizeEmail(e: string): string { return e.trim().toLowerCase(); }
export function isEmail(e: string): boolean { return /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(e) && e.length <= 254; }

/**
 * Demande de lien. Réponse toujours neutre pour l’appelant (ne révèle pas l’existence du compte).
 * Renvoie 'attendre' si un lien a été envoyé il y a moins de RESEND_WAIT_SEC secondes.
 */
export async function requestLoginLink(rawEmail: string, nextPath = '/accueil'): Promise<'envoye' | 'attendre' | 'invalide' | 'echec'> {
  const email = normalizeEmail(rawEmail);
  if (!isEmail(email)) return 'invalide';
  const db = getDb();
  const last = db.prepare('SELECT created_at FROM login_tokens WHERE email = ? ORDER BY created_at DESC LIMIT 1').get(email) as { created_at: string } | undefined;
  if (last && Date.now() - Date.parse(last.created_at) < RESEND_WAIT_SEC * 1000) return 'attendre';
  const token = randomBytes(32).toString('base64url');
  const t = new Date();
  db.prepare('INSERT INTO login_tokens(token_hash, email, created_at, expires_at) VALUES (?,?,?,?)')
    .run(sha256(token), email, t.toISOString(), new Date(t.getTime() + TOKEN_TTL_MIN * 60_000).toISOString());
  const safeNext = nextPath.startsWith('/') && !nextPath.startsWith('//') ? nextPath : '/accueil';
  const link = `${config.publicUrl}/connexion/verifier?jeton=${token}&suite=${encodeURIComponent(safeNext)}`;
  try {
    await sendMail({
    to: email,
    subject: 'Votre lien de connexion — Formation pour affermir la foi',
    text: `Bonjour,\n\nVoici votre lien de connexion à votre espace de formation. Il est valable ${TOKEN_TTL_MIN} minutes et ne peut servir qu’une fois :\n\n${link}\n\nSi vous n’avez pas demandé ce lien, ignorez simplement ce message : aucun accès ne sera ouvert.\n\nL’équipe de la formation${config.supportEmail ? `\nAide : ${config.supportEmail}` : ''}`,
    });
  } catch (e) {
    // Le jeton inutilisable est retiré, pour que la personne puisse redemander un lien tout de suite.
    db.prepare('DELETE FROM login_tokens WHERE token_hash = ?').run(sha256(token));
    console.error(`Envoi du lien de connexion impossible : ${(e as Error).message}`);
    return 'echec';
  }
  return 'envoye';
}

export type VerifyResult = { ok: true; user: User } | { ok: false; reason: 'expire' | 'utilise' | 'inconnu' };

export function verifyLoginToken(token: string): VerifyResult {
  const db = getDb();
  const row = db.prepare('SELECT * FROM login_tokens WHERE token_hash = ?').get(sha256(token)) as { email: string; expires_at: string; used_at: string | null } | undefined;
  if (!row) return { ok: false, reason: 'inconnu' };
  if (row.used_at) return { ok: false, reason: 'utilise' };
  if (Date.parse(row.expires_at) < Date.now()) return { ok: false, reason: 'expire' };
  db.prepare('UPDATE login_tokens SET used_at = ? WHERE token_hash = ?').run(now(), sha256(token));
  const user = upsertUser(row.email);
  attachPurchasesToUser(user.id, user.email);
  return { ok: true, user };
}

export function upsertUser(email: string): User {
  const db = getDb();
  let u = db.prepare('SELECT * FROM users WHERE email = ?').get(email) as unknown as User | undefined;
  if (!u) {
    const t = now();
    db.prepare('INSERT INTO users(id, email, created_at, updated_at, timezone) VALUES (?,?,?,?,?)').run(randomUUID(), email, t, t, config.defaultTimezone);
    u = db.prepare("SELECT * FROM users WHERE email = ?").get(email) as unknown as User;
  }
  return u;
}

export function createSession(userId: string, userAgent: string | undefined): { cookie: string; csrf: string } {
  const sid = randomBytes(32).toString('base64url');
  const csrf = randomBytes(24).toString('base64url');
  const t = new Date();
  getDb().prepare('INSERT INTO sessions(id_hash, user_id, csrf, user_agent, created_at, last_seen_at, expires_at) VALUES (?,?,?,?,?,?,?)')
    .run(sha256(sid), userId, csrf, (userAgent ?? '').slice(0, 200), t.toISOString(), t.toISOString(), new Date(t.getTime() + SESSION_DAYS * 86400_000).toISOString());
  return { cookie: sid, csrf };
}

export function sessionCookieHeader(sid: string, maxAgeSec = SESSION_DAYS * 86400): string {
  const secure = config.publicUrl.startsWith('https://') ? '; Secure' : '';
  return `sid=${sid}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${secure}`;
}

export function loadSession(sid: string | undefined): { user: User; session: Session } | null {
  if (!sid) return null;
  const db = getDb();
  const s = db.prepare('SELECT * FROM sessions WHERE id_hash = ?').get(sha256(sid)) as (Session & { expires_at: string }) | undefined;
  if (!s || Date.parse(s.expires_at) < Date.now()) return null;
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(s.user_id) as unknown as User | undefined;
  if (!user) return null;
  if (Date.now() - Date.parse(s.last_seen_at) > 5 * 60_000) db.prepare('UPDATE sessions SET last_seen_at = ? WHERE id_hash = ?').run(now(), s.id_hash);
  return { user, session: s };
}

export function destroySession(sid: string | undefined): void {
  if (sid) getDb().prepare('DELETE FROM sessions WHERE id_hash = ?').run(sha256(sid));
}

export function checkCsrf(session: Session, provided: string | undefined): boolean {
  if (!provided) return false;
  const a = Buffer.from(session.csrf); const b = Buffer.from(provided);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function newId(): string { return randomUUID(); }
