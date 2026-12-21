// Donne (ou retire) le rôle admin ou éditeur à un compte existant ou nouveau.
// Usage : npm run admin:grant -- personne@exemple.fr [admin|editeur|eleve]
// Ne crée aucun droit d’accès aux produits : seuls les achats le font.
import { config } from '../server/config.ts';
import { openDb, getDb } from '../server/db.ts';
import { upsertUser, normalizeEmail, isEmail } from '../server/auth.ts';

const [emailArg, roleArg = 'admin'] = process.argv.slice(2);
const email = normalizeEmail(emailArg ?? '');
if (!isEmail(email) || !['admin', 'editeur', 'eleve'].includes(roleArg)) {
  console.error('Usage : npm run admin:grant -- personne@exemple.fr [admin|editeur|eleve]');
  process.exit(1);
}
openDb(config.databasePath);
const u = upsertUser(email);
getDb().prepare('UPDATE users SET role = ? WHERE id = ?').run(roleArg, u.id);
getDb().prepare('INSERT INTO audit_log(at, actor, action, detail) VALUES (?,?,?,?)').run(new Date().toISOString(), 'cli', 'role', JSON.stringify({ userId: u.id, role: roleArg }));
console.log(`Rôle « ${roleArg} » attribué au compte ${email.replace(/^(.).*(@.*)$/, '$1***$2')}.`);
