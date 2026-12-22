// Génère les PDF (texte sélectionnable) avec Chromium/Playwright, puis le manifeste et l’audit des pages.
// Les PDF sont rangés dans storage/pdf (privé, servi uniquement via /telecharger après contrôle d’accès).
import { mkdirSync, writeFileSync, rmSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { loadRegistry, type ContentItem } from '../lib/content.ts';
import { PRODUCTS, type ProductId, productOfZone } from '../lib/catalog.ts';
import { renderFor } from '../server/site.ts';
import { renderFields, PRIVACY } from '../views/fiche.ts';
import { volumeHtml } from '../views/print.ts';
import { esc } from '../lib/text.ts';
import { config } from '../server/config.ts';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const OUT = config.pdfDir;
const TMP = join(OUT, '_html');
const ALL = new Set<ProductId>(PRODUCTS.map((p) => p.id));
const MOTIF: Record<string, string> = {
  graine: '<path d="M60 112V64"/><path d="M60 78c-16 0-26-10-26-26 16 0 26 10 26 26zM60 66c13 0 22-8 22-22-13 0-22 8-22 22z"/><path d="M36 112h48"/>',
  livre: '<path d="M60 40c-12-8-28-10-44-7v70c16-3 32-1 44 7 12-8 28-10 44-7V33c-16-3-32-1-44 7zM60 40v70" />',
  lumiere: '<circle cx="60" cy="66" r="18"/><path d="M60 30v10M60 92v10M24 66h10M86 66h10M35 41l7 7M78 84l7 7M85 41l-7 7M42 84l-7 7"/>',
  rameau: '<path d="M30 110C50 80 70 60 96 34"/><path d="M48 86c-10-4-14-12-12-22 10 4 14 12 12 22zM62 70c-2-11 3-19 13-23 2 11-3 19-13 23z"/>',
};
const reg = loadRegistry(true);
const today = new Date().toISOString().slice(0, 10);
const MENTIONS = `Formation pour affermir la foi · Version du ${today} · Texte original en attente de relecture éditoriale. Les passages bibliques signalés en paraphrase sont à lire dans votre Bible. Document à usage personnel de l’acheteur.`;

function chapterOf(it: ContentItem, variant: 'eleve' | 'animateur' = 'eleve') {
  if (it.fiche) {
    const f = it.fiche;
    return { id: it.id, title: it.title, html: `<p>${esc(f.summary)}</p><p><em>${esc(PRIVACY)}</em></p><ol>${f.instructions.map((i) => `<li>${esc(i)}</li>`).join('')}</ol>${renderFields(f, {}, 'vierge')}` };
  }
  // En PDF, les réponses commentées sont imprimées ouvertes (masquées dans les feuilles participant par la classe sans-reponses).
  const html = renderFor(it, ALL, variant, { query: {} }).html.replace(/<details class="reponse"><summary>[^<]*<\/summary>/g, '<details class="reponse" open><summary>Réponse commentée</summary>');
  return { id: it.id, title: it.title, html };
}

interface Job { file: string; title: string; subtitle: string; zone: string; motif: string; items: ContentItem[]; kind: string; itemId?: string; variant?: 'eleve' | 'animateur'; bodyClass?: string }
const jobs: Job[] = [];
const z = (zone: string, types?: string[]) => reg.items.filter((i) => i.zone === zone && (!types || types.includes(i.type))).sort((a, b) => a.order - b.order);

jobs.push({ file: 'formation-livre-principal.pdf', title: 'Formation pour affermir la foi', subtitle: 'Introduction, douze modules et conclusion', zone: 'MAIN', motif: 'graine', kind: 'volume', items: z('MAIN', ['introduction', 'guide', 'module', 'conclusion']).filter((i) => i.id !== 'main-guide-appel').concat(z('MAIN', ['guide']).filter((i) => i.id === 'main-guide-appel')) });
jobs.push({ file: 'formation-fiches-vierges.pdf', title: 'Les douze fiches', subtitle: 'Modèles vierges à imprimer', zone: 'MAIN', motif: 'livre', kind: 'fiches', items: reg.items.filter((i) => i.type === 'fiche' && i.zone === 'MAIN').sort((a, b) => a.order - b.order) });
for (const f of reg.items.filter((i) => i.type === 'fiche')) jobs.push({ file: `fiche-${f.printableId!.toLowerCase()}-vierge.pdf`, title: f.fiche!.title, subtitle: `Fiche ${f.printableId} · modèle vierge`, zone: f.zone, motif: 'livre', kind: 'fiche', itemId: f.id, items: [f] });
const BONUS: Record<string, string> = { B01: 'Kit de suivi', B02: '60 versets pour l’accompagnateur', B03: '50 questions des nouveaux croyants', B04: '12 trames de conversation', B05: 'Six leçons à emporter', B06: 'Liste de contrôle des 90 jours', B07: 'Guide du responsable' };
for (const [b, t] of Object.entries(BONUS)) { const its = z(b); if (its.length) jobs.push({ file: `bonus-${b.toLowerCase()}.pdf`, title: t, subtitle: `Bonus ${b.slice(1)}`, zone: b, motif: 'livre', kind: 'volume', items: its }); }
for (const l of z('B05', ['bonus'])) jobs.push({ file: `lecture-${l.slug}.pdf`, title: l.title, subtitle: 'Lecture à emporter', zone: 'B05', motif: 'lumiere', kind: 'feuille', itemId: l.id, items: [l] });
const ecole = z('ECOLE');
if (ecole.length) {
  jobs.push({ file: 'ecole-version-animateur.pdf', title: 'L’École des accompagnateurs en 12 rencontres', subtitle: 'Version de l’animateur', zone: 'ECOLE', motif: 'livre', kind: 'volume', items: ecole, variant: 'animateur' });
  jobs.push({ file: 'ecole-feuilles-participant.pdf', title: 'L’École des accompagnateurs', subtitle: 'Feuilles du participant (sans réponses)', zone: 'ECOLE', motif: 'livre', kind: 'participant', items: z('ECOLE', ['rencontre']), variant: 'eleve', bodyClass: 'sans-reponses' });
  for (const r of z('ECOLE', ['rencontre'])) jobs.push({ file: `ecole-${r.slug}-participant.pdf`, title: r.title, subtitle: 'Feuille du participant', zone: 'ECOLE', motif: 'livre', kind: 'feuille', itemId: `${r.id}-participant`, items: [r], variant: 'eleve', bodyClass: 'sans-reponses' });
}
for (const p of PRODUCTS.filter((x) => x.id !== 'MAIN')) {
  const its = reg.items.filter((i) => i.productId === p.id).sort((a, b) => (a.type === 'fiche' ? 1 : 0) - (b.type === 'fiche' ? 1 : 0) || a.order - b.order);
  if (its.length) jobs.push({ file: `complement-${p.id.toLowerCase()}-${p.slug}.pdf`, title: p.title, subtitle: 'Complément', zone: p.id, motif: 'rameau', kind: 'volume', items: its });
}
const ob08 = z('OB08', ['chapitre']);
if (ob08.length) jobs.push({ file: 'ob08-plan-personnel-vierge.pdf', title: 'Mon plan personnel, du premier contact au passage de relais', subtitle: 'Modèle vierge', zone: 'OB08', motif: 'livre', kind: 'fiche', items: [], itemId: 'ob08-plan-vierge' });

rmSync(OUT, { recursive: true, force: true }); mkdirSync(TMP, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage();
const manifest: Record<string, unknown>[] = [];
for (const job of jobs) {
  for (const lowInk of [false, true]) {
    if (lowInk && job.kind === 'fiche') continue; // les fiches vierges sont déjà sobres
    let chapters = job.items.map((i) => chapterOf(i, job.variant));
    if (job.itemId === 'ob08-plan-vierge') chapters = [{ id: 'plan', title: 'Mon plan personnel', html: ['Mon objectif', 'Mes limites', 'Mon approche du premier contact', 'Ma façon de noter', 'Mon déroulé de visite', 'Ma leçon', 'Mon réseau de soutien', 'Mon plan d’intégration', 'Ma préparation au service', 'Ma reprise de contact respectueuse', 'Mon passage de relais', 'Mon travail en équipe'].map((l, k) => `<h3>${k + 1}. ${esc(l)}</h3><div class="ecrire"></div><div class="ecrire"></div><div class="ecrire"></div>`).join('') }];
    const file = lowInk ? job.file.replace(/\.pdf$/, '-economie-encre.pdf') : job.file;
    const htmlPath = join(TMP, file.replace(/\.pdf$/, '.html'));
    writeFileSync(htmlPath, volumeHtml({ title: job.title, subtitle: job.subtitle, lowInk, motif: MOTIF[job.motif], chapters, mentions: MENTIONS, bodyClass: job.bodyClass }));
    await page.goto('file://' + htmlPath, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    await page.pdf({ path: join(OUT, file), format: 'A4', printBackground: true, displayHeaderFooter: true, outline: true, tagged: true,
      headerTemplate: `<div style="font:7pt Arial;color:#777;width:100%;padding:0 18mm;text-align:right">${esc(job.title)}</div>`,
      footerTemplate: '<div style="font:7pt Arial;color:#777;width:100%;padding:0 18mm;text-align:center"><span class="pageNumber"></span> / <span class="totalPages"></span></div>',
      margin: { top: '20mm', bottom: '22mm', left: '18mm', right: '18mm' } });
    const info = execFileSync('pdfinfo', [join(OUT, file)]).toString();
    const pages = Number(/Pages:\s+(\d+)/.exec(info)?.[1] ?? 0);
    const text = execFileSync('pdftotext', ['-l', '3', join(OUT, file), '-']).toString();
    manifest.push({ id: file.replace(/\.pdf$/, ''), file, title: job.title, subtitle: job.subtitle, zone: job.zone, productId: productOfZone(job.zone as never), language: 'fr', version: today, pages, kind: job.kind, itemId: job.itemId, variant: lowInk ? 'economie' : 'standard', sections: chapters.map((c) => c.title), reviewStatus: 'a-relire', textCheck: text.includes(job.title.slice(0, 12)) });
    process.stdout.write(`${file} : ${pages} p.\n`);
  }
}
await browser.close();
rmSync(TMP, { recursive: true, force: true });
writeFileSync(join(OUT, 'manifest.json'), JSON.stringify({ generatedAt: new Date().toISOString(), files: manifest }, null, 2));
// Rapport d’audit des pages (hors compléments pour la comparaison commerciale)
const std = manifest.filter((m) => m.variant === 'standard');
const sum = (f: (m: Record<string, unknown>) => boolean) => std.filter(f).reduce((n, m) => n + (m.pages as number), 0);
const formation = sum((m) => m.file === 'formation-livre-principal.pdf' || m.file === 'formation-fiches-vierges.pdf');
const bonus = sum((m) => (m.kind === 'volume' && /^B0/.test(m.zone as string)) || m.file === 'ecole-version-animateur.pdf');
const lines = [
  '# Audit des pages PDF (généré)', '', `Généré le ${new Date().toISOString()} par \`npm run pdf\`.`, '',
  `- Formation (livre principal + 12 fiches vierges) : **${formation} pages**.`,
  `- Bonus B01–B07 + École (version animateur) : **${bonus} pages**.`,
  '- Le texte d’annonce correspondant est régénéré dans `docs/annonce-volume.md`.',
  '- Les compléments OB01–OB08 ne sont pas comptés dans ces totaux.', '',
  '| Fichier | Produit | Pages | Texte vérifié |', '|---|---|---:|---|',
  ...std.map((m) => `| ${m.file} | ${m.productId} | ${m.pages} | ${m.textCheck ? 'oui' : 'NON'} |`),
];
writeFileSync(new URL('../docs/audit-pdf.md', import.meta.url), lines.join('\n') + '\n');
// Texte d’annonce aligné sur le volume réel : arrondi à la dizaine inférieure, pour rester vrai.
const floor10 = (n: number) => Math.floor((n - 1) / 10) * 10; // « plus de N » reste vrai même si n est un multiple de 10
const annonce = [
  '# Volume à annoncer (généré)', '',
  `Gerado em ${new Date().toISOString()} por \`npm run pdf\`. Use estes números na página de vendas; eles são arredondados para baixo, para continuarem verdadeiros.`, '',
  '| Conjunto | Páginas reais | A anunciar |', '|---|---:|---|',
  `| Formação (livro principal + 12 fichas em branco) | ${formation} | « plus de ${floor10(formation)} pages » |`,
  `| Bônus B01–B07 + École (versão do animador) | ${bonus} | « plus de ${floor10(bonus)} pages » |`,
  `| Total | ${formation + bonus} | « plus de ${floor10(formation + bonus)} pages » |`, '',
  '## Texto sugerido (francês)', '',
  `> La formation complète : 12 modules, 12 fiches pratiques et un plan d’accompagnement de 90 jours — plus de ${floor10(formation)} pages à lire en ligne ou à imprimer. En bonus : sept outils (kit de suivi, 60 versets, 50 questions de nouveaux croyants, 12 trames de messages, 6 leçons à emporter, liste des 90 jours, guide du responsable) et l’École d’accompagnement en 12 rencontres, soit plus de ${floor10(bonus)} pages supplémentaires.`, '',
  'Não anuncie números maiores que estes. Se o conteúdo mudar, rode `npm run pdf` de novo e atualize a página de vendas.',
];
writeFileSync(new URL('../docs/annonce-volume.md', import.meta.url), annonce.join('\n') + '\n');
console.log(`\n${manifest.length} PDF. Formation : ${formation} p. ; bonus + École : ${bonus} p.`);
void readdirSync;
