import { createServer } from 'node:http';
import { config, configProblems, isDemo } from './config.ts';
import { openDb } from './db.ts';
import { loadRegistry } from '../lib/content.ts';
import { handle } from './app.ts';

const problems = configProblems();
if (problems.length) {
  for (const p of problems) console.error(`Configuration : ${p}`);
  if (!isDemo()) { console.error('Démarrage interrompu. Corrigez les variables d’environnement (voir docs/email.md).'); process.exit(1); }
}

openDb(config.databasePath);
const reg = loadRegistry();
if (reg.errors.length) console.warn(`Contenu : ${reg.errors.length} erreur(s) de structure. Lancez npm run content:validate.`);

const server = createServer((req, res) => { void handle(req, res); });
server.listen(config.port, () => {
  console.log(`Formation pour affermir la foi — ${config.mode} — ${config.publicUrl} (port ${config.port}) — ${reg.items.length} contenus`);
});
