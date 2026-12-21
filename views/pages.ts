import { esc } from '../lib/text.ts';
import { page, breadcrumb, csrfField, type ViewCtx } from './layout.ts';
import { icon } from './icons.ts';
import { coverHtml, PRODUCT_MOTIF } from './covers.ts';
import { type ContentItem, urlFor } from '../lib/content.ts';
import { PRODUCTS, ADDON_IDS, type ProductDef } from '../lib/catalog.ts';
import { statusPill } from './reader.ts';
import { formatDateTimeFr, formatDateFr } from '../lib/dates.ts';
import type { PlanRow } from '../server/userdata.ts';

type Status = 'a-commencer' | 'en-cours' | 'termine';

export function itemRow(it: ContentItem, status: Status, opts: { pdf?: string | null; bookmarked?: boolean } = {}): string {
  return `<li><span style="flex:1;min-width:220px"><a href="${urlFor(it)}"><strong>${esc(it.title)}</strong></a><br><span class="petit muted">${esc(it.summary)}</span><br><span class="petit">${statusPill(status)} · ${it.minutes} min${opts.bookmarked ? ' · dans vos favoris' : ''}</span></span>
<span class="actions" style="margin:0"><a class="btn btn-secondaire" href="${urlFor(it)}">${it.type === 'fiche' ? 'Remplir' : 'Lire'}</a>${opts.pdf ? `<a class="btn btn-lien" href="${esc(opts.pdf)}">PDF</a>` : ''}</span></li>`;
}

const ETAPES: { id: string; titre: string; texte: string; modules: string[] }[] = [
  { id: 'fondements', titre: 'Fondements', texte: 'Votre rôle, son sens et ses limites.', modules: ['main-m01', 'main-m02'] },
  { id: 'accueillir', titre: 'Accueillir', texte: 'Les premières 48 heures et le suivi écrit.', modules: ['main-m03', 'main-m04'] },
  { id: 'accompagner', titre: 'Accompagner', texte: 'La visite, les six leçons, l’écoute et l’orientation.', modules: ['main-m05', 'main-m06', 'main-m07'] },
  { id: 'integrer', titre: 'Intégrer', texte: 'Le petit groupe, le baptême et le premier service.', modules: ['main-m08', 'main-m09'] },
  { id: 'affermir', titre: 'Affermir', texte: 'Renouer le contact, reconnaître les progrès, passer le relais.', modules: ['main-m10', 'main-m11'] },
  { id: 'equipe', titre: 'L’équipe', texte: 'Constituer et faire vivre l’équipe d’accompagnement.', modules: ['main-m12'] },
];

export function parcoursPage(ctx: ViewCtx, d: { items: Map<string, ContentItem>; status: (id: string) => Status; bookmarks: Set<string>; filtre: string; done: number }): string {
  if (!ctx.products.has('MAIN')) return page(ctx, 'Parcours', `<h1>Parcours</h1><div class="panneau"><p>La formation principale ne fait pas partie de vos accès. Vos compléments restent disponibles dans « Mes compléments ».</p><a class="btn btn-secondaire" href="/complements">Mes compléments</a></div>`);
  const f = d.filtre;
  const keep = (id: string) => {
    const s = d.status(id);
    if (f === 'a-commencer') return s === 'a-commencer';
    if (f === 'en-cours') return s === 'en-cours';
    if (f === 'termines') return s === 'termine';
    if (f === 'favoris') return d.bookmarks.has(id);
    return true;
  };
  const filters = [['tous', 'Tous'], ['a-commencer', 'À commencer'], ['en-cours', 'En cours'], ['termines', 'Terminés'], ['favoris', 'Favoris']];
  const block = (title: string, text: string, ids: string[]) => {
    const rows = ids.filter((id) => d.items.has(id) && keep(id)).map((id) => itemRow(d.items.get(id)!, d.status(id), { bookmarked: d.bookmarks.has(id) }));
    if (!rows.length) return '';
    return `<section class="panneau"><h2 style="font-size:1.3rem">${esc(title)}</h2><p class="muted petit">${esc(text)}</p><ul class="liste-simple">${rows.join('')}</ul></section>`;
  };
  const pct = Math.round((d.done / 12) * 100);
  const body = `<header class="entete-page"><p class="surtitre">Parcours</p><h1>De la décision à l’enracinement</h1>
<p>Tous les modules sont ouverts dès aujourd’hui. « 12 semaines » est un rythme suggéré : un module par semaine. Il est indépendant du plan de 90 jours que vous suivez avec une personne.</p>
<p>${d.done}/12 modules terminés · ${pct} %</p><div class="barre" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="Modules terminés"><span style="width:${pct}%"></span></div></header>
<div class="info"><strong>Une décision a été prise aujourd’hui ?</strong> N’attendez pas la deuxième semaine : ouvrez directement <a href="/parcours/m03-les-premieres-48-heures">le module 3, Les premières 48 heures</a>.</div>
<div class="filtres" role="group" aria-label="Filtrer">${filters.map(([k, l]) => `<a href="/parcours?filtre=${k}" aria-current="${(f || 'tous') === k}">${l}</a>`).join('')}</div>
${block('Introduction', 'Pourquoi revenir vers ceux qui commencent ?', ['main-intro', 'main-premier-mois'])}
${ETAPES.map((e) => block(e.titre, e.texte, e.modules)).join('')}
${block('Conclusion', 'Votre engagement et votre plan d’action de 30 jours.', ['main-conclusion'])}
<section class="panneau"><h2 style="font-size:1.3rem">Les 12 fiches</h2><p class="muted petit">Un modèle par module, à remplir ou à imprimer.</p><p><a class="btn btn-secondaire" href="/bibliotheque?format=fiche">Voir toutes les fiches</a></p></section>`;
  return page(ctx, 'Parcours', body);
}

export interface SearchHit { item: ContentItem; snippet: string }

export function bibliothequePage(ctx: ViewCtx, d: { q: string; hits: SearchHit[] | null; groups: { title: string; items: ContentItem[] }[]; filters: { etape: string; format: string; finalite: string }; status: (id: string) => Status; pdfFor: (it: ContentItem) => string | null; bookmarks: Set<string> }): string {
  const sel = (name: string, label: string, opts: [string, string][], v: string) => `<label class="champ" style="margin:0"><span>${label}</span><select name="${name}"><option value="">Tous</option>${opts.map(([k, l]) => `<option value="${k}" ${v === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;
  const form = `<form method="get" action="/bibliotheque" class="panneau" role="search">
<label class="champ"><span>Rechercher (sans tenir compte des accents)</span><input type="search" name="q" value="${esc(d.q)}" placeholder="appel, visite, baptême, absence, prière…"></label>
<div class="grille" style="grid-template-columns:repeat(auto-fill,minmax(min(100%,200px),1fr))">
${sel('etape', 'Étape', [['accueillir', 'Accueillir'], ['accompagner', 'Accompagner'], ['integrer', 'Intégrer'], ['affermir', 'Affermir'], ['equipe', 'Équipe']], d.filters.etape)}
${sel('format', 'Format', [['lecture', 'Lecture'], ['fiche', 'Fiche à remplir'], ['outil', 'Outil']], d.filters.format)}
${sel('finalite', 'Finalité', [['appeler', 'Appeler'], ['visiter', 'Visiter'], ['enseigner', 'Enseigner'], ['orienter', 'Orienter'], ['equipe', 'Former l’équipe'], ['prier', 'Prier']], d.filters.finalite)}
</div><div class="actions"><button class="btn btn-principal" type="submit">${icon('recherche')} Rechercher</button><a class="btn btn-lien" href="/bibliotheque">Effacer</a></div></form>`;
  const row = (it: ContentItem) => `<li><span style="flex:1;min-width:220px"><a href="${urlFor(it)}"><strong>${esc(it.title)}</strong></a><br><span class="petit muted">${esc(it.summary)}</span></span>
<span class="actions" style="margin:0"><a class="btn btn-secondaire" href="${urlFor(it)}">Lire</a>${it.type === 'fiche' ? `<a class="btn btn-secondaire" href="${urlFor(it)}">Remplir</a><a class="btn btn-lien" href="/fiches/${esc(it.slug)}/vierge">Imprimer</a>` : `<a class="btn btn-lien" href="${urlFor(it)}?imprimer=1">Imprimer</a>`}${d.pdfFor(it) ? `<a class="btn btn-lien" href="${esc(d.pdfFor(it)!)}">Télécharger le PDF</a>` : ''}
<form method="post" action="/api/favori" data-ajax="favori" style="display:inline">${csrfField(ctx)}<input type="hidden" name="item" value="${esc(it.id)}"><button class="btn btn-lien" type="submit" aria-pressed="${d.bookmarks.has(it.id)}"><span>${d.bookmarks.has(it.id) ? 'Retirer des favoris' : 'Ajouter aux favoris'}</span></button></form></span></li>`;
  const results = d.hits !== null
    ? `<section aria-labelledby="t-res"><h2 id="t-res" style="font-size:1.3rem">${d.hits.length} résultat${d.hits.length > 1 ? 's' : ''}${d.q ? ` pour « ${esc(d.q)} »` : ''}</h2>${d.hits.length ? d.hits.map((h) => `<div class="resultat"><h3><a href="${urlFor(h.item)}">${esc(h.item.title)}</a></h3><p class="petit">${h.snippet}</p></div>`).join('') : '<p class="muted">Aucun résultat dans vos contenus. Essayez un mot plus court, par exemple « appel » ou « visite ».</p>'}</section>`
    : d.groups.filter((g) => g.items.length).map((g) => `<section class="panneau"><h2 style="font-size:1.3rem">${esc(g.title)}</h2><ul class="liste-simple">${g.items.map(row).join('')}</ul></section>`).join('');
  return page(ctx, 'Bibliothèque', `<header class="entete-page"><p class="surtitre">Bibliothèque</p><h1>Tous vos supports</h1><p>Lectures, fiches à remplir et outils. Les fiches vierges et vos copies remplies sont séparées.</p></header>${form}${results}`);
}

export function favorisPage(ctx: ViewCtx, items: { item: ContentItem; anchor: string }[]): string {
  return page(ctx, 'Favoris', `<header class="entete-page"><p class="surtitre">Favoris</p><h1>Vos favoris</h1></header>${items.length ? `<ul class="liste-simple panneau">${items.map(({ item, anchor }) => `<li><span><a href="${urlFor(item)}${anchor ? '#' + esc(anchor) : ''}"><strong>${esc(item.title)}</strong></a><br><span class="petit muted">${esc(item.summary)}</span></span><form method="post" action="/api/favori">${csrfField(ctx)}<input type="hidden" name="item" value="${esc(item.id)}"><input type="hidden" name="retour" value="/favoris"><button class="btn btn-lien" type="submit">Retirer</button></form></li>`).join('')}</ul>` : '<div class="panneau"><p>Vous n’avez encore aucun favori. Dans une lecture, touchez « Ajouter aux favoris ».</p></div>'}`);
}

// — Suivi
export interface PlanWeek { week: number; title: string; focus: string; tasks: { id: string; text: string }[]; observe: string[]; record: string; refer: string }

export function suiviPage(ctx: ViewCtx, plans: (PlanRow & { doneCount: number; totalCount: number; day: number | null; nextTask: string | null })[], tz: string, pseudo: string): string {
  const list = plans.length ? `<ul class="liste-simple panneau">${plans.map((p) => `<li><span><strong>${esc(p.pseudonym)}</strong> <span class="pastille">${p.status === 'actif' ? 'Actif' : p.status === 'pause' ? 'En pause' : p.status === 'refus' ? 'Refus — relances arrêtées' : 'Terminé'}</span><br>
<span class="petit muted">${p.day ? `Jour ${p.day} sur 90` : 'Plan sans date de décision'} · ${p.doneCount}/${p.totalCount} actions faites${p.nextTask && p.status === 'actif' ? ` · Prochaine : ${esc(p.nextTask)}` : ''}</span></span><a class="btn btn-secondaire" href="/suivi/${esc(p.id)}">Ouvrir</a></li>`).join('')}</ul>` : '';
  return page(ctx, 'Suivi', `<header class="entete-page"><p class="surtitre">Suivi</p><h1>Votre plan des 90 jours</h1>
<p>Une liste de contrôle semaine par semaine, synchronisée avec la fiche F01 et le bonus 6. Par défaut, le plan est anonyme et ne contient aucune donnée sur la personne.</p></header>
<div class="info">Pour protéger la personne, utilisez un pseudonyme et évitez les détails confidentiels. Aucun message n’est envoyé en votre nom.</div>
${list}
<section class="panneau" aria-labelledby="t-nouveau"><h2 id="t-nouveau" style="font-size:1.3rem">Commencer un plan</h2>
<form method="post" action="/suivi">${csrfField(ctx)}
<fieldset class="choix"><legend>Type de plan</legend>
<label><input type="radio" name="type" value="personnel" checked> <span><strong>Plan personnel anonyme</strong> — pour organiser votre semaine, sans aucune information sur quelqu’un.</span></label>
<label><input type="radio" name="type" value="individuel"> <span><strong>Suivi d’une personne</strong> — avec un pseudonyme aléatoire et la date de décision uniquement.</span></label>
</fieldset>
<label class="champ"><span>Pseudonyme</span><input type="text" name="pseudonyme" value="${esc(pseudo)}" maxlength="40" required><span class="aide-champ">Proposé au hasard. N’inscrivez ni nom réel, ni téléphone, ni adresse.</span></label>
<div class="grille" style="grid-template-columns:repeat(auto-fill,minmax(min(100%,200px),1fr))">
<label class="champ"><span>Date de la décision (facultatif)</span><input type="date" name="date"></label>
<label class="champ"><span>Heure (si vous la connaissez)</span><input type="time" name="heure"></label>
<label class="champ"><span>Fuseau horaire</span><input type="text" name="fuseau" value="${esc(tz)}" list="fuseaux"><datalist id="fuseaux"><option value="Europe/Paris"><option value="Europe/Brussels"><option value="Europe/Zurich"><option value="America/Montreal"><option value="Africa/Abidjan"><option value="Africa/Kinshasa"><option value="Indian/Reunion"><option value="America/Martinique"></datalist></label>
</div>
<button class="btn btn-principal" type="submit">Créer le plan</button></form></section>
<p class="petit muted">Le plan s’étend sur 90 jours : semaines 1 à 12 de sept jours, puis la semaine 13 du jour 85 au jour 90.</p>`);
}

export function planPage(ctx: ViewCtx, d: { plan: PlanRow; weeks: PlanWeek[]; done: Map<string, { done_at: string | null }>; day: number | null; week: number | null; deadline: { text: string; hoursLeft: number; estimate: boolean } | null; tz: string }): string {
  const p = d.plan;
  const total = d.weeks.reduce((n, w) => n + w.tasks.length, 0);
  const doneN = d.weeks.reduce((n, w) => n + w.tasks.filter((t) => d.done.get(t.id)?.done_at).length, 0);
  const next = d.weeks.flatMap((w) => w.tasks.map((t) => ({ ...t, week: w.week }))).find((t) => !d.done.get(t.id)?.done_at);
  const stopped = p.status === 'refus' || p.status === 'termine';
  const dl = d.deadline ? `<div class="${d.deadline.hoursLeft > 0 ? 'info' : 'alerte'}"><strong>Premier contact dans les 48 heures</strong><br>${d.deadline.hoursLeft > 0 ? `Échéance : ${esc(d.deadline.text)} (reste environ ${Math.floor(d.deadline.hoursLeft)} h)` : `L’échéance des 48 heures est passée (${esc(d.deadline.text)}). Si la personne a donné son accord pour être contactée, appelez quand même : il n’est pas trop tard.`}${d.deadline.estimate ? '<br><span class="petit">Heure de décision inconnue : il s’agit d’une estimation à partir de minuit.</span>' : ''}</div>` : '';
  const weeks = d.weeks.map((w) => {
    const cur = d.week === w.week;
    return `<details class="panneau" ${cur || (!d.week && w.week === 1) ? 'open' : ''}><summary>Semaine ${w.week}${w.week === 13 ? ' (jours 85 à 90)' : ` (jours ${(w.week - 1) * 7 + 1} à ${w.week * 7})`} · ${esc(w.title)}${cur ? ' — semaine en cours' : ''}</summary>
<p class="muted">${esc(w.focus)}</p>
<fieldset class="checklist"><legend>Actions</legend>${w.tasks.map((t) => `<label class="case"><input type="checkbox" data-tache="${esc(t.id)}" data-plan="${esc(p.id)}" ${d.done.get(t.id)?.done_at ? 'checked' : ''} ${stopped ? 'disabled' : ''}> <span>${esc(t.text)}</span></label>`).join('')}</fieldset>
<p><strong>Observer :</strong> ${w.observe.map(esc).join(' · ')}</p><p><strong>Noter :</strong> ${esc(w.record)}</p><p><strong>Orienter si :</strong> ${esc(w.refer)}</p></details>`;
  }).join('');
  return page(ctx, p.pseudonym, `${breadcrumb([{ href: '/suivi', label: 'Suivi' }, { label: p.pseudonym }])}
<header class="entete-page"><p class="surtitre">${p.kind === 'personnel' ? 'Plan personnel anonyme' : 'Suivi d’une personne (pseudonyme)'}</p><h1>${esc(p.pseudonym)}</h1>
<p>${d.day && d.day <= 90 ? `Jour ${d.day} sur 90 · semaine ${d.week}` : d.day && d.day > 90 ? 'Les 90 jours sont écoulés : faites le bilan (fiche F11).' : 'Sans date de décision : avancez à votre rythme.'} · ${doneN}/${total} actions faites</p>
<p class="etat-sauvegarde" role="status" aria-live="polite" data-etat-sauvegarde></p></header>
${p.status === 'refus' ? '<div class="alerte">La personne a exprimé un refus. Toutes les relances sont arrêtées. Laissez la porte ouverte : si elle revient vers vous, vous pourrez répondre.</div>' : ''}
${p.status === 'pause' ? '<div class="info">Plan en pause : aucune action n’est mise en avant.</div>' : ''}
${!stopped && p.status !== 'pause' ? dl : ''}
${next && p.status === 'actif' ? `<div class="panneau"><p class="surtitre">Prochaine action</p><p style="margin:0">${esc(next.text)} <span class="muted petit">(semaine ${next.week})</span></p></div>` : ''}
${weeks}
<section class="panneau no-print"><h2 style="font-size:1.2rem">Gérer ce plan</h2><div class="actions">
${p.status === 'actif' ? `<form method="post" action="/suivi/${esc(p.id)}/statut">${csrfField(ctx)}<button class="btn btn-secondaire" name="statut" value="pause">Mettre en pause</button></form>` : ''}
${p.status === 'pause' ? `<form method="post" action="/suivi/${esc(p.id)}/statut">${csrfField(ctx)}<button class="btn btn-secondaire" name="statut" value="actif">Reprendre</button></form>` : ''}
${!stopped ? `<form method="post" action="/suivi/${esc(p.id)}/statut" data-confirm="Confirmer : la personne ne souhaite plus être contactée ? Toutes les relances seront arrêtées.">${csrfField(ctx)}<button class="btn btn-secondaire" name="statut" value="refus">La personne a refusé</button></form>
<form method="post" action="/suivi/${esc(p.id)}/statut">${csrfField(ctx)}<button class="btn btn-secondaire" name="statut" value="termine">Clôturer le plan</button></form>` : ''}
<a class="btn btn-secondaire" href="/suivi/${esc(p.id)}/export">Exporter (JSON)</a>
<button class="btn btn-secondaire" type="button" data-imprimer>Imprimer</button>
<form method="post" action="/suivi/${esc(p.id)}/supprimer" data-confirm="Supprimer définitivement ce plan et ses cases cochées ?">${csrfField(ctx)}<button class="btn btn-danger" type="submit">Supprimer</button></form>
</div><p class="petit muted">Créé le ${esc(formatDateFr(new Date(p.created_at), d.tz))}. ${p.decision_at ? `Décision : ${esc(formatDateTimeFr(new Date(p.decision_at), p.timezone))} (${esc(p.timezone)}).` : ''}</p></section>`);
}

// — École
export function ecolePage(ctx: ViewCtx, d: { rencontres: ContentItem[]; outils: ContentItem[]; status: (id: string) => Status; pdf: string | null }): string {
  if (!ctx.products.has('MAIN')) return page(ctx, 'École', `<h1>L’École des accompagnateurs</h1><div class="panneau"><p>L’École fait partie de la formation principale, qui n’est pas incluse dans vos accès.</p></div>`);
  const done = d.rencontres.filter((r) => d.status(r.id) === 'termine').length;
  return page(ctx, 'École', `<div class="ligne-produit" style="margin-bottom:24px">${coverHtml('L’École des accompagnateurs', 'Bonus exclusif · 12 rencontres', 'livre')}<div><p class="surtitre">École</p><h1>L’École des accompagnateurs en 12 rencontres</h1>
<p>Une rencontre de 60 minutes par module : ouverture 5 min, étude 15 min, mise en situation en binôme 20 min, échange 10 min, engagement 5 min, prière 5 min. Chaque rencontre peut être animée sans préparation extérieure.</p>
<p class="petit">${done}/12 rencontres animées</p>
<div class="actions">${d.pdf ? `<a class="btn btn-secondaire" href="${esc(d.pdf)}">${icon('telecharger')} Télécharger le PDF de l’École</a>` : ''}</div></div></div>
<section class="panneau"><h2 style="font-size:1.3rem">Les 12 rencontres</h2><ul class="liste-simple">${d.rencontres.map((r) => itemRow(r, d.status(r.id))).join('')}</ul></section>
<section class="panneau"><h2 style="font-size:1.3rem">Outils de l’animateur</h2><ul class="liste-simple">${d.outils.map((r) => itemRow(r, d.status(r.id))).join('')}</ul>
<p class="petit muted">Le planning, l’ordre du jour et le tableau de bord sont ceux du <a href="/bibliotheque/b07-guide-du-responsable">Guide du responsable (bonus 7)</a>.</p></section>`);
}

// — Compléments
export function complementsPage(ctx: ViewCtx, d: { progress: Map<string, { done: number; total: number }>; offers: Map<string, { url: string; price: string } | null> }): string {
  const owned = ADDON_IDS.filter((id) => ctx.products.has(id)).map((id) => PRODUCTS.find((p) => p.id === id)!);
  const others = ADDON_IDS.filter((id) => !ctx.products.has(id)).map((id) => PRODUCTS.find((p) => p.id === id)!);
  const card = (p: ProductDef, ownedP: boolean) => {
    const prog = d.progress.get(p.id);
    return `<a class="carte" href="/complements/${p.slug}"><div style="display:flex;gap:14px;align-items:flex-start"><div style="width:84px;flex:none">${coverHtml(p.shortTitle, 'Complément', PRODUCT_MOTIF[p.id]).replace('class="couv"', 'class="couv mini"')}</div><div><h3>${esc(p.title)}</h3><p>${esc(p.summary)}</p>
${ownedP ? (prog ? `<p class="petit" style="margin-top:6px">${prog.done}/${prog.total} terminés</p>` : '') : `<p class="cadenas" style="margin-top:6px">${icon('cadenas')} Non inclus dans vos accès</p>`}</div></div></a>`;
  };
  return page(ctx, 'Mes compléments', `<header class="entete-page"><p class="surtitre">Mes compléments</p><h1>Vos ressources complémentaires</h1></header>
<section aria-labelledby="t-mes"><h2 id="t-mes" style="font-size:1.3rem">Mes ressources</h2>${owned.length ? `<div class="grille">${owned.map((p) => card(p, true)).join('')}</div>` : '<p class="muted">Aucun complément dans vos accès. La formation principale, ses sept bonus et l’École restent entièrement disponibles.</p>'}</section>
${others.length ? `<section aria-labelledby="t-dec" style="margin-top:40px"><h2 id="t-dec" style="font-size:1.3rem">À découvrir</h2><p class="muted petit">Ces compléments sont vendus séparément. Ils ne sont pas nécessaires pour suivre la formation.</p><div class="grille">${others.map((p) => card(p, false)).join('')}</div></section>` : ''}`);
}

export function lockedProductPage(ctx: ViewCtx, p: ProductDef, presentation: string, offer: { url: string; price: string } | null): string {
  return page(ctx, p.shortTitle, `${breadcrumb([{ href: '/complements', label: 'Mes compléments' }, { label: p.shortTitle }])}
<div class="ligne-produit">${coverHtml(p.shortTitle, 'Complément', PRODUCT_MOTIF[p.id])}<div><h1>${esc(p.title)}</h1><p>${esc(p.summary)}</p><p class="muted">${esc(presentation)}</p>
<p class="cadenas">${icon('cadenas')} Ce complément n’est pas inclus dans vos accès.</p>
${offer ? `<p><a class="btn btn-secondaire" href="${esc(offer.url)}" rel="noopener">Découvrir l’offre · ${esc(offer.price)}</a></p>` : `<p class="petit muted">Pour en savoir plus, écrivez au support${ctx.supportEmail ? ` : <a href="mailto:${esc(ctx.supportEmail)}">${esc(ctx.supportEmail)}</a>` : ''}.</p>`}
</div></div>`);
}

export function productPage(ctx: ViewCtx, d: { p: ProductDef; items: ContentItem[]; status: (id: string) => Status; pdf: string | null; tool: { href: string; label: string } | null }): string {
  const done = d.items.filter((i) => i.type !== 'guide' && d.status(i.id) === 'termine').length;
  const countable = d.items.filter((i) => i.type !== 'guide').length;
  const guides = d.items.filter((i) => i.type === 'guide' || i.type === 'outil');
  const chapters = d.items.filter((i) => i.type !== 'guide' && i.type !== 'outil');
  return page(ctx, d.p.shortTitle, `${breadcrumb([{ href: '/complements', label: 'Mes compléments' }, { label: d.p.shortTitle }])}
<div class="ligne-produit" style="margin-bottom:24px">${coverHtml(d.p.shortTitle, 'Complément', PRODUCT_MOTIF[d.p.id])}<div><p class="surtitre">Complément</p><h1>${esc(d.p.title)}</h1><p>${esc(d.p.summary)}</p>
<p class="petit">${done}/${countable} terminés</p><div class="barre" aria-hidden="true"><span style="width:${countable ? Math.round((done / countable) * 100) : 0}%"></span></div>
<div class="actions">${d.tool ? `<a class="btn btn-principal" href="${esc(d.tool.href)}">${esc(d.tool.label)}</a>` : ''}${d.pdf ? `<a class="btn btn-secondaire" href="${esc(d.pdf)}">${icon('telecharger')} Télécharger le PDF</a>` : ''}</div></div></div>
${guides.length ? `<section class="panneau"><h2 style="font-size:1.3rem">Présentation et mode d’emploi</h2><ul class="liste-simple">${guides.map((i) => itemRow(i, d.status(i.id))).join('')}</ul></section>` : ''}
<section class="panneau"><h2 style="font-size:1.3rem">Sommaire</h2><ul class="liste-simple">${chapters.map((i) => itemRow(i, d.status(i.id))).join('')}</ul></section>`);
}

export function errorPage(ctx: ViewCtx, code: number, title: string, text: string): string {
  return page(ctx, title, `<h1>${esc(title)}</h1><div class="panneau"><p>${esc(text)}</p><a class="btn btn-secondaire" href="${ctx.user ? '/accueil' : '/connexion'}">Retour à l’accueil</a></div>`, { bare: !ctx.user });
}
