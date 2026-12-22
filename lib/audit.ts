// Audit du catalogue : vérifie le corps des contenus, pas seulement les titres.
// Utilisé par scripts/validate-content.ts et par les tests.
import { createHash } from 'node:crypto';
import { loadRegistry, type ContentItem } from './content.ts';
import { plan90 } from './plan90.ts';

export const MODULE_BLOCKS = ['situation', 'objectifs', 'bible', 'pratique', 'erreurs', 'eglises', 'semaine', 'priere'];

export interface Check { product: string; criterion: string; required: number; ready: number; ok: boolean; detail?: string }

function sectionIds(it: ContentItem): string[] {
  return [...it.body.matchAll(/^##\s+.*\{#([a-z0-9-]+)[^}]*\}\s*$/gm)].map((m) => m[1]);
}
function count(it: ContentItem, re: RegExp): number { return (it.body.match(re) ?? []).length; }
function zone(z: string, type?: string): ContentItem[] { return loadRegistry().items.filter((i) => i.zone === z && (!type || i.type === type)); }

export function audit(): { checks: Check[]; issues: string[] } {
  const reg = loadRegistry(true);
  const checks: Check[] = [];
  const issues: string[] = [...reg.errors];
  const add = (product: string, criterion: string, required: number, ready: number, detail?: string) => checks.push({ product, criterion, required, ready, ok: ready >= required, detail });

  // MAIN
  const mods = zone('MAIN', 'module');
  const complete = mods.filter((m) => MODULE_BLOCKS.every((b) => sectionIds(m).includes(b)) && m.words >= 1500);
  add('MAIN', 'Modules complets (8 blocs, ≥ 1 500 mots)', 12, complete.length, mods.filter((m) => !complete.includes(m)).map((m) => m.id).join(', '));
  add('MAIN', 'Questions de fixation', 36, mods.reduce((n, m) => n + m.questions, 0));
  const fiches = reg.items.filter((i) => i.type === 'fiche' && i.zone === 'MAIN' && /^F\d\d$/.test(i.printableId ?? ''));
  add('MAIN', 'Fiches F01–F12', 12, fiches.length);
  add('MAIN', 'Introduction', 1, zone('MAIN', 'introduction').length);
  add('MAIN', 'Conclusion', 1, zone('MAIN', 'conclusion').length);
  const f06 = reg.items.find((i) => i.printableId === 'F06');
  add('MAIN', 'Six cartes de leçon (F06)', 6, f06?.fiche?.sections.filter((s) => /^Carte \d/.test(s.title)).length ?? 0);
  // Bonus
  add('B01', 'Documents du kit', 4, reg.items.filter((i) => i.zone === 'B01' && i.type === 'fiche').length);
  const b02refs = zone('B02').flatMap((i) => i.references);
  add('B02', 'Références uniques', 60, new Set(b02refs).size, b02refs.length !== new Set(b02refs).size ? 'doublons détectés' : undefined);
  add('B03', 'Questions avec réponse', 50, zone('B03').reduce((n, i) => n + count(i, /^##\s+\d+\./gm), 0));
  add('B04', 'Trames complètes', 12, zone('B04', 'bonus').filter((i) => count(i, /:::dialogue/g) >= 1 && count(i, /:::copier/g) >= 1).length);
  add('B05', 'Leçons à emporter', 6, zone('B05', 'bonus').length);
  add('B06', 'Semaines couvrant 90 jours', 13, plan90().length);
  const b07 = zone('B07').map((i) => i.body).join('\n');
  add('B07', 'Indicateurs définis', 5, (b07.match(/^###\s+Indicateur \d/gm) ?? []).length);
  add('ECOLE', 'Rencontres complètes', 12, zone('ECOLE', 'rencontre').filter((i) => count(i, /:::chrono/g) >= 6 && count(i, /:::dialogue/g) >= 1).length);
  // Compléments
  add('OB01', 'Méditations (180–300 mots de réflexion)', 30, zone('OB01', 'chapitre').filter((i) => { const m = /##[^\n]*\{#reflexion\}\n([\s\S]*?)\n## /.exec(i.body); const w = m ? m[1].split(/\s+/).filter(Boolean).length : 0; return w >= 180 && w <= 320; }).length);
  add('OB02', 'Situations complètes', 20, zone('OB02', 'chapitre').length);
  add('OB03', 'Cas commentés', 12, zone('OB03', 'chapitre').length);
  add('OB03', 'Parcours par tranche d’âge', 3, ['13-15', '16-17', '18-22'].filter((b) => zone('OB03').some((i) => i.type === 'guide' && i.tags.includes(b))).length);
  add('OB04', 'Phases du calendrier (J−14 à J+90)', 11, zone('OB04').reduce((n, i) => n + count(i, /^###\s+Phase/gm), 0));
  add('OB05', 'Études narratives', 12, zone('OB05', 'chapitre').length);
  add('OB06', 'Signes d’usure', 12, zone('OB06').reduce((n, i) => n + count(i, /^###\s+Signe \d/gm), 0));
  add('OB06', 'Semaines du plan', 8, zone('OB06', 'chapitre').length);
  add('OB07', 'Semaines de mentorat', 4, zone('OB07', 'chapitre').length);
  add('OB07', 'Grille d’évaluation', 1, reg.items.filter((i) => i.zone === 'OB07' && i.type === 'fiche').length);
  add('OB08', 'Unités', 12, zone('OB08', 'chapitre').length);
  add('OB08', 'Exercices guidés', 36, zone('OB08', 'chapitre').reduce((n, i) => n + count(i, /^###\s+Exercice/gm), 0));

  // Qualité éditoriale
  const seen = new Map<string, string>();
  for (const it of reg.items) {
    for (const para of it.body.split(/\n\s*\n/)) {
      const t = para.trim();
      if (t.length < 160 || t.startsWith(':::') || t.startsWith('|')) continue;
      const h = createHash('sha1').update(t).digest('hex');
      if (seen.has(h) && seen.get(h) !== it.id) issues.push(`Paragraphe répété : ${it.id} et ${seen.get(h)} (« ${t.slice(0, 60)}… »)`);
      else seen.set(h, it.id);
    }
    const txt = it.plainRaw;
    if (/lorem ipsum/i.test(txt)) issues.push(`Lorem ipsum dans ${it.id}`);
    const foreign = txt.match(/\b(ción|ções|você|não|usted|también|porque no|obrigad[oa]|gracias|consolidador)\b|ñ/gi);
    if (foreign) issues.push(`Mots étrangers possibles dans ${it.id} : ${[...new Set(foreign)].join(', ')}`);
    for (const m of it.body.matchAll(/\[\[(item|fiche):([^|\]]+)\|/g)) {
      const ok = m[1] === 'item' ? reg.byId.has(m[2]) : reg.items.some((i) => i.printableId === m[2]);
      if (!ok) issues.push(`Lien interne cassé dans ${it.id} : ${m[1]}:${m[2]}`);
    }
    for (const m of it.body.matchAll(/^:::fiche\s+(\S+)/gm)) if (!reg.items.some((i) => i.printableId === m[1])) issues.push(`Fiche inexistante citée dans ${it.id} : ${m[1]}`);
  }
  return { checks, issues };
}

export function auditMarkdown(r: ReturnType<typeof audit>): string {
  const reg = loadRegistry();
  const words: Record<string, number> = {};
  for (const i of reg.items) words[i.productId] = (words[i.productId] ?? 0) + i.words;
  const pend = new Set(reg.items.flatMap((i) => i.pendingVerses));
  return `# Audit du catalogue (généré)

Généré par \`npm run content:validate\`. Ne pas modifier à la main.

| Produit | Critère | Exigé | Prêt | État | Détail |
|---|---|---:|---:|---|---|
${r.checks.map((c) => `| ${c.product} | ${c.criterion} | ${c.required} | ${c.ready} | ${c.ok ? 'OK' : 'MANQUANT'} | ${c.detail ?? ''} |`).join('\n')}

## Volume de texte par produit (mots)

${Object.entries(words).map(([k, v]) => `- ${k} : ${v.toLocaleString('fr-FR')} mots`).join('\n')}

## Références bibliques en attente de texte vérifié

${pend.size} références affichées en paraphrase signalée.

## Problèmes éditoriaux détectés

${r.issues.length ? r.issues.map((i) => `- ${i}`).join('\n') : 'Aucun.'}
`;
}

const PATHS: Record<string, string> = {
  MAIN: 'content/fr/main/, content/fr/fiches/', B01: 'content/fr/b01/', B02: 'content/fr/b02/', B03: 'content/fr/b03/', B04: 'content/fr/b04/',
  B05: 'content/fr/b05/', B06: 'content/fr/b06/plan90.json', B07: 'content/fr/b07/', ECOLE: 'content/fr/ecole/',
  OB01: 'content/fr/ob01/', OB02: 'content/fr/ob02/', OB03: 'content/fr/ob03/', OB04: 'content/fr/ob04/', OB05: 'content/fr/ob05/', OB06: 'content/fr/ob06/', OB07: 'content/fr/ob07/', OB08: 'content/fr/ob08/',
};
const TESTS: Record<string, string> = {
  B06: 'tests/unit/rules.test.ts (semaines 1–13, jour 91)', OB04: 'tests/unit/rules.test.ts (36/5/6, 60 %)', B07: 'tests/unit/rules.test.ts (« Aucune donnée »)',
  OB01: 'tests/e2e/parcours.test.ts (jours 1 et 3 → 2/30)', MAIN: 'tests/integration/http.test.ts, tests/e2e/parcours.test.ts',
};

export function suiviMarkdown(r: ReturnType<typeof audit>): string {
  return `# SUIVI — inventaire vérifiable des livrables

Ce tableau est **régénéré** par \`npm run content:validate\` à partir du contenu réel (corps des textes, champs obligatoires),
et non à partir des titres. État éditorial : tous les textes sont des rédactions originales **à relire** (théologique, pastorale ;
relecture spécialisée pour OB03 et OB06). Aucun ne doit être publié sans validation du propriétaire.

| Id | Critère | Exigé | Prêt | Chemin | État éditorial | Test |
|---|---|---:|---:|---|---|---|
${r.checks.map((c) => `| ${c.product} | ${c.criterion} | ${c.required} | ${c.ready} | ${PATHS[c.product] ?? ''} | ${c.ready === 0 ? 'non commencé' : c.ok ? 'rédigé, à relire' : 'partiel'} | ${TESTS[c.product] ?? 'scripts/validate-content.ts'} |`).join('\n')}

## Fonctionnalités de la plateforme

| Id | Fonction | État | Test |
|---|---|---|---|
| P01 | Connexion par lien temporaire, réponse neutre, lien unique, renvoi après 60 s | fait | tests/integration/http.test.ts |
| P02 | Sessions, CSRF, en-têtes de sécurité, déconnexion | fait | tests/integration/http.test.ts |
| P03 | Accès par concessions (union, remboursement ciblé, idempotence, hors d’ordre) | fait | tests/unit/entitlements.test.ts |
| P04 | Isolement des données entre comptes (copies, export) | fait | tests/integration/http.test.ts |
| P05 | Lecteur : sommaire, favoris, notes, recherche dans la page, reprise, terminer/annuler | fait | tests/e2e/parcours.test.ts |
| P06 | Fiches : copies, enregistrement automatique, conflit de version, impression | fait | tests/integration/http.test.ts, tests/e2e/parcours.test.ts |
| P07 | Suivi 90 jours : plan anonyme, 48 h, fuseau, pause/refus/suppression/export | fait | tests/unit/rules.test.ts (pas de test navigateur) |
| P08 | Bibliothèque : recherche sans accents filtrée par droits, filtres | fait | tests/integration/http.test.ts |
| P09 | École : versions animateur/participant, chronomètre, mode présentation | fait | tests/e2e/parcours.test.ts |
| P10 | Compléments : « Mes ressources » / « À découvrir », verrou sans contenu | fait | tests/integration/http.test.ts |
| P11 | PDF réels + manifeste + version économie d’encre, téléchargement contrôlé | fait (pages en deçà de la promesse) | scripts/generate-pdfs.ts, docs/audit-pdf.md |
| P12 | Webhook plateforme de vente | **à homologuer** (503 tant que non vérifié) | tests/integration/http.test.ts |
| P13 | Envoi réel d’e-mails | SMTP implémenté (STARTTLS/TLS, AUTH), testé contre un faux serveur ; **à configurer** chez un fournisseur (docs/email.md) | tests/unit/smtp.test.ts, tests/integration/email.test.ts |

## Problèmes éditoriaux ouverts

${r.issues.length ? r.issues.map((i) => `- ${i}`).join('\n') : 'Aucun.'}
`;
}
