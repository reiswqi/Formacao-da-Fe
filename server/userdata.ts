// Données personnelles de l’élève : progression, favoris, notes, champs, fiches, plans.
// Toutes les requêtes sont filtrées par user_id : un compte ne lit jamais les données d’un autre.
import { getDb, now, tx } from './db.ts';
import { randomUUID } from 'node:crypto';

export interface ProgressRow { item_id: string; status: 'en-cours' | 'termine'; last_anchor: string | null; updated_at: string; completed_at: string | null }

export function getProgress(userId: string): Map<string, ProgressRow> {
  const rows = getDb().prepare('SELECT item_id, status, last_anchor, updated_at, completed_at FROM progress WHERE user_id = ?').all(userId) as unknown as ProgressRow[];
  return new Map(rows.map((r) => [r.item_id, r]));
}

/** Enregistre la position de lecture. Ne change jamais un élément terminé en « en cours ». */
export function touchProgress(userId: string, itemId: string, anchor: string | null): void {
  const t = now();
  getDb().prepare(`INSERT INTO progress(user_id, item_id, status, last_anchor, started_at, updated_at) VALUES (?,?,'en-cours',?,?,?)
    ON CONFLICT(user_id, item_id) DO UPDATE SET last_anchor = COALESCE(excluded.last_anchor, progress.last_anchor), updated_at = excluded.updated_at`).run(userId, itemId, anchor, t, t);
}

/** Marque comme terminé (idempotent : un double clic ne change rien). */
export function completeItem(userId: string, itemId: string): void {
  const t = now();
  getDb().prepare(`INSERT INTO progress(user_id, item_id, status, started_at, completed_at, updated_at) VALUES (?,?,'termine',?,?,?)
    ON CONFLICT(user_id, item_id) DO UPDATE SET status = 'termine', completed_at = COALESCE(progress.completed_at, excluded.completed_at), updated_at = excluded.updated_at`).run(userId, itemId, t, t, t);
}

export function uncompleteItem(userId: string, itemId: string): void {
  getDb().prepare(`UPDATE progress SET status = 'en-cours', completed_at = NULL, updated_at = ? WHERE user_id = ? AND item_id = ?`).run(now(), userId, itemId);
}

export function lastRead(userId: string): ProgressRow | undefined {
  return getDb().prepare('SELECT item_id, status, last_anchor, updated_at, completed_at FROM progress WHERE user_id = ? ORDER BY updated_at DESC LIMIT 1').get(userId) as ProgressRow | undefined;
}

export function resetProgress(userId: string, itemIds: string[]): void {
  const db = getDb();
  tx(() => { for (const id of itemIds) db.prepare('DELETE FROM progress WHERE user_id = ? AND item_id = ?').run(userId, id); });
}

// — Favoris
export function toggleBookmark(userId: string, itemId: string, anchor = ''): boolean {
  const db = getDb();
  const ex = db.prepare('SELECT 1 FROM bookmarks WHERE user_id = ? AND item_id = ? AND anchor = ?').get(userId, itemId, anchor);
  if (ex) { db.prepare('DELETE FROM bookmarks WHERE user_id = ? AND item_id = ? AND anchor = ?').run(userId, itemId, anchor); return false; }
  db.prepare('INSERT INTO bookmarks(user_id, item_id, anchor, created_at) VALUES (?,?,?,?)').run(userId, itemId, anchor, now());
  return true;
}
export function listBookmarks(userId: string): { item_id: string; anchor: string; created_at: string }[] {
  return getDb().prepare('SELECT item_id, anchor, created_at FROM bookmarks WHERE user_id = ? ORDER BY created_at DESC').all(userId) as never;
}

// — Notes privées
export function listNotes(userId: string, itemId?: string): { id: string; item_id: string; anchor: string | null; body: string; updated_at: string }[] {
  const db = getDb();
  return (itemId
    ? db.prepare('SELECT id, item_id, anchor, body, updated_at FROM personal_notes WHERE user_id = ? AND item_id = ? ORDER BY created_at').all(userId, itemId)
    : db.prepare('SELECT id, item_id, anchor, body, updated_at FROM personal_notes WHERE user_id = ? ORDER BY updated_at DESC').all(userId)) as never;
}
export function addNote(userId: string, itemId: string, anchor: string | null, body: string): string {
  const id = randomUUID(); const t = now();
  getDb().prepare('INSERT INTO personal_notes(id, user_id, item_id, anchor, body, created_at, updated_at) VALUES (?,?,?,?,?,?,?)').run(id, userId, itemId, anchor, body.slice(0, 5000), t, t);
  return id;
}
export function deleteNote(userId: string, id: string): void {
  getDb().prepare('DELETE FROM personal_notes WHERE id = ? AND user_id = ?').run(id, userId);
}

// — Champs interactifs (réponses, cases, messages)
export function getFields(userId: string, prefix: string): Record<string, string> {
  const rows = getDb().prepare('SELECT field_id, value FROM item_fields WHERE user_id = ? AND field_id LIKE ?').all(userId, `${prefix}:%`) as { field_id: string; value: string }[];
  return Object.fromEntries(rows.map((r) => [r.field_id, r.value]));
}
export function setField(userId: string, fieldId: string, value: string): string {
  const t = now();
  if (value === '') { getDb().prepare('DELETE FROM item_fields WHERE user_id = ? AND field_id = ?').run(userId, fieldId); return t; }
  getDb().prepare(`INSERT INTO item_fields(user_id, field_id, value, updated_at) VALUES (?,?,?,?)
    ON CONFLICT(user_id, field_id) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, version = item_fields.version + 1`).run(userId, fieldId, value.slice(0, 20000), t);
  return t;
}

// — Copies de fiches
export interface WorksheetCopy { id: string; worksheet_id: string; label: string; data: string; version: number; created_at: string; updated_at: string }
export function listCopies(userId: string, worksheetId?: string): WorksheetCopy[] {
  const db = getDb();
  return (worksheetId
    ? db.prepare('SELECT * FROM worksheet_answers WHERE user_id = ? AND worksheet_id = ? ORDER BY created_at').all(userId, worksheetId)
    : db.prepare('SELECT * FROM worksheet_answers WHERE user_id = ? ORDER BY updated_at DESC').all(userId)) as never;
}
export function getCopy(userId: string, id: string): WorksheetCopy | undefined {
  return getDb().prepare('SELECT * FROM worksheet_answers WHERE id = ? AND user_id = ?').get(id, userId) as WorksheetCopy | undefined;
}
export function createCopy(userId: string, worksheetId: string, label: string): string {
  const id = randomUUID(); const t = now();
  getDb().prepare('INSERT INTO worksheet_answers(id, user_id, worksheet_id, label, data, created_at, updated_at) VALUES (?,?,?,?,?,?,?)').run(id, userId, worksheetId, label.slice(0, 80), '{}', t, t);
  return id;
}
/**
 * Enregistre une copie. Si la version envoyée ne correspond pas (modification depuis un autre appareil),
 * rien n’est écrasé : le serveur renvoie la version distante pour laisser l’élève choisir.
 */
export function saveCopy(userId: string, id: string, data: Record<string, string>, baseVersion: number | null): { ok: true; version: number; updated_at: string } | { ok: false; conflict: WorksheetCopy } | null {
  const cur = getCopy(userId, id);
  if (!cur) return null;
  if (baseVersion !== null && baseVersion !== cur.version) return { ok: false, conflict: cur };
  const t = now();
  const clean: Record<string, string> = {};
  for (const [k, v] of Object.entries(data)) if (typeof v === 'string' && k.length < 120) clean[k] = v.slice(0, 5000);
  getDb().prepare('UPDATE worksheet_answers SET data = ?, version = version + 1, updated_at = ? WHERE id = ? AND user_id = ?').run(JSON.stringify(clean), t, id, userId);
  return { ok: true, version: cur.version + 1, updated_at: t };
}
export function renameCopy(userId: string, id: string, label: string): void {
  getDb().prepare('UPDATE worksheet_answers SET label = ?, updated_at = ? WHERE id = ? AND user_id = ?').run(label.slice(0, 80), now(), id, userId);
}
export function deleteCopy(userId: string, id: string): void {
  getDb().prepare('DELETE FROM worksheet_answers WHERE id = ? AND user_id = ?').run(id, userId);
}

// — Plans de 90 jours
export interface PlanRow { id: string; pseudonym: string; kind: string; decision_at: string | null; decision_time_known: number; timezone: string; status: string; created_at: string; updated_at: string }
export function listPlans(userId: string): PlanRow[] {
  return getDb().prepare('SELECT id, pseudonym, kind, decision_at, decision_time_known, timezone, status, created_at, updated_at FROM plans WHERE user_id = ? ORDER BY created_at').all(userId) as never;
}
export function getPlan(userId: string, id: string): PlanRow | undefined {
  return getDb().prepare('SELECT id, pseudonym, kind, decision_at, decision_time_known, timezone, status, created_at, updated_at FROM plans WHERE id = ? AND user_id = ?').get(id, userId) as PlanRow | undefined;
}
const PSEUDOS = ['Cèdre', 'Olivier', 'Figuier', 'Sycomore', 'Amandier', 'Acacia', 'Grenadier', 'Tamaris', 'Palmier', 'Saule', 'Myrte', 'Térébinthe'];
export function randomPseudonym(): string {
  return `${PSEUDOS[Math.floor(Math.random() * PSEUDOS.length)]} ${Math.floor(10 + Math.random() * 89)}`;
}
export function createPlan(userId: string, p: { pseudonym: string; kind: 'personnel' | 'individuel'; decisionAt: string | null; timeKnown: boolean; timezone: string }): string {
  const id = randomUUID(); const t = now();
  getDb().prepare('INSERT INTO plans(id, user_id, pseudonym, kind, decision_at, decision_time_known, timezone, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)')
    .run(id, userId, p.pseudonym.slice(0, 40), p.kind, p.decisionAt, p.timeKnown ? 1 : 0, p.timezone, t, t);
  return id;
}
export function setPlanStatus(userId: string, id: string, status: 'actif' | 'pause' | 'termine' | 'refus'): void {
  getDb().prepare('UPDATE plans SET status = ?, updated_at = ? WHERE id = ? AND user_id = ?').run(status, now(), id, userId);
}
export function deletePlan(userId: string, id: string): void {
  getDb().prepare('DELETE FROM plans WHERE id = ? AND user_id = ?').run(id, userId);
}
export function planTasks(userId: string, planId: string): Map<string, { done_at: string | null; note: string | null }> {
  const rows = getDb().prepare('SELECT t.task_id, t.done_at, t.note FROM tasks t JOIN plans p ON p.id = t.plan_id WHERE p.id = ? AND p.user_id = ?').all(planId, userId) as { task_id: string; done_at: string | null; note: string | null }[];
  return new Map(rows.map((r) => [r.task_id, { done_at: r.done_at, note: r.note }]));
}
export function setTask(userId: string, planId: string, taskId: string, done: boolean): boolean {
  if (!getPlan(userId, planId)) return false;
  getDb().prepare(`INSERT INTO tasks(plan_id, task_id, done_at) VALUES (?,?,?) ON CONFLICT(plan_id, task_id) DO UPDATE SET done_at = excluded.done_at`).run(planId, taskId, done ? now() : null);
  return true;
}

// — Export et suppression
export function exportAll(userId: string): Record<string, unknown> {
  const db = getDb();
  const q = (sql: string) => db.prepare(sql).all(userId);
  return {
    format: 'formation-affermir-la-foi/export-v1', exportedAt: now(),
    compte: db.prepare('SELECT email, display_name, prefs, onboarding, timezone, created_at FROM users WHERE id = ?').get(userId),
    acces: q('SELECT product_id, status, created_at, updated_at FROM purchases WHERE user_id = ?'),
    progression: q('SELECT item_id, status, last_anchor, completed_at, updated_at FROM progress WHERE user_id = ?'),
    favoris: q('SELECT item_id, anchor, created_at FROM bookmarks WHERE user_id = ?'),
    notes: q('SELECT item_id, anchor, body, created_at, updated_at FROM personal_notes WHERE user_id = ?'),
    reponses: q('SELECT field_id, value, updated_at FROM item_fields WHERE user_id = ?'),
    fiches: q('SELECT worksheet_id, label, data, created_at, updated_at FROM worksheet_answers WHERE user_id = ?'),
    plans: q('SELECT id, pseudonym, kind, decision_at, decision_time_known, timezone, status, created_at FROM plans WHERE user_id = ?'),
    taches: db.prepare('SELECT t.plan_id, t.task_id, t.done_at FROM tasks t JOIN plans p ON p.id = t.plan_id WHERE p.user_id = ?').all(userId),
  };
}

/** Supprime le compte et toutes les données personnelles. Les traces d’achat sont détachées (obligations comptables du vendeur). */
export function deleteAccount(userId: string): void {
  tx(() => {
    const db = getDb();
    db.prepare('UPDATE purchases SET user_id = NULL WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM users WHERE id = ?').run(userId);
  });
}
