// Outils interactifs insérés dans les lectures par « ::: outil nom ».
// Les calculs sont faits côté serveur (lib/metrics.ts) pour rester testables.
import { esc } from '../lib/text.ts';
import { plan90 } from '../lib/plan90.ts';
import { planEvent, retention, formatRatio } from '../lib/metrics.ts';
import { loadRegistry, urlFor, type ContentItem } from '../lib/content.ts';
import type { ProductId } from '../lib/catalog.ts';
import { formatDateTimeFr, localToUtc, isValidTimeZone } from '../lib/dates.ts';

export interface ToolEnv { products: Set<ProductId>; item: ContentItem; data: Record<string, unknown> }

function num(v: unknown, def: number, max = 10000): number {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.min(Math.floor(n), max) : def;
}

export function renderTool(name: string, args: string, inner: string, env: ToolEnv): string {
  switch (name) {
    case 'plan90': return toolPlan90();
    case 'filtres': return toolFiltres(args);
    case 'evenement': return toolEvenement(env);
    case 'situation': return toolSituation(env);
    case 'faire-le-point': return toolFaireLePoint(inner);
    case 'meditation': return toolMeditation(env);
    case 'plan-personnel': return toolPlanPersonnel(env);
    case 'jeunes': return toolJeunes(env);
    case 'sommaire-zone': return toolSommaireZone(env, args);
    default: return '';
  }
}

function toolPlan90(): string {
  const weeks = plan90();
  return `<div class="table-wrap"><table class="tableau-semaines"><caption class="sr-only">Plan des 90 jours</caption><thead><tr><th scope="col">Semaine</th><th scope="col">Actions</th><th scope="col">Observer</th><th scope="col">Noter</th><th scope="col">Orienter si</th></tr></thead><tbody>
${weeks.map((w) => `<tr><th scope="row">${w.week}<br><span class="petit">${w.week === 13 ? 'j. 85–90' : `j. ${(w.week - 1) * 7 + 1}–${w.week * 7}`}</span><br>${esc(w.title)}</th><td><ul>${w.tasks.map((t) => `<li>${esc(t.text)}</li>`).join('')}</ul></td><td>${w.observe.map(esc).join('<br>')}</td><td>${esc(w.record)}</td><td>${esc(w.refer)}</td></tr>`).join('')}
</tbody></table></div><p class="no-print"><a class="btn btn-secondaire" href="/suivi">Cocher ces actions dans mon plan de suivi</a></p>`;
}

function toolFiltres(args: string): string {
  const opts = args.split(',').map((x) => x.trim()).filter(Boolean).map((x) => x.split('=') as [string, string]);
  return `<div class="filtres no-print" role="group" aria-label="Filtrer les sections" data-filtres><button type="button" aria-pressed="true" data-filtre="">Tout</button>${opts.map(([k, l]) => `<button type="button" aria-pressed="false" data-filtre="${esc(k)}">${esc(l ?? k)}</button>`).join('')}</div>
<p class="petit muted no-print" data-filtres-etat role="status" aria-live="polite"></p>`;
}

function toolEvenement(env: ToolEnv): string {
  const q = (env.data.query ?? {}) as Record<string, string>;
  const has = q.volontaires !== undefined;
  const v = num(q.volontaires, 5, 500), cap = num(q.capacite, 6, 50), c = num(q.contacts, 36, 5000);
  const tz = q.fuseau && isValidTimeZone(q.fuseau) ? q.fuseau : 'Europe/Paris';
  const r = planEvent({ volunteers: v, capacityPerVolunteer: cap, authorizedContacts: c });
  const present = num(q.presents, 18), eligible = num(q.eligibles, 30), unknown = num(q.inconnus, 4), declined = num(q.refus, 2);
  const ret = retention({ present, eligible, unknown, declined, day: 30 });
  let when = '';
  if (q.date && /^\d{4}-\d{2}-\d{2}$/.test(q.date)) {
    const t = /^\d{2}:\d{2}$/.test(q.heure ?? '') ? q.heure : '10:00';
    const start = localToUtc(q.date, t, tz);
    const marks: [string, number][] = [['J−14', -14 * 24], ['J−7', -7 * 24], ['J−1', -24], ['Jour J', 0], ['+2 h', 2], ['+24 h', 24], ['+48 h', 48], ['J+7', 7 * 24], ['J+30', 30 * 24], ['J+60', 60 * 24], ['J+90', 90 * 24]];
    when = `<h4>Calendrier calculé (${esc(tz)})</h4><ul>${marks.map(([l, h]) => `<li><strong>${l}</strong> : ${esc(formatDateTimeFr(new Date(start.getTime() + h * 3600_000), tz))}</li>`).join('')}</ul>`;
  }
  return `<form method="get" action="#outil-evenement" class="panneau" id="outil-evenement"><p class="encadre-titre">Préparer un événement</p>
<p class="petit muted">Utilisez un nom générique. Aucune information sur les participants n’est demandée ni enregistrée.</p>
<div class="grille" style="grid-template-columns:repeat(auto-fill,minmax(min(100%,180px),1fr))">
<label class="champ"><span>Nom de l’événement</span><input type="text" name="nom" value="${esc(q.nom ?? 'Rencontre de printemps')}" maxlength="60"></label>
<label class="champ"><span>Date</span><input type="date" name="date" value="${esc(q.date ?? '')}"></label>
<label class="champ"><span>Heure de début</span><input type="time" name="heure" value="${esc(q.heure ?? '')}"></label>
<label class="champ"><span>Fuseau horaire</span><input type="text" name="fuseau" value="${esc(tz)}"></label>
<label class="champ"><span>Bénévoles disponibles</span><input type="number" min="0" name="volontaires" value="${v}"></label>
<label class="champ"><span>Capacité par bénévole</span><input type="number" min="0" name="capacite" value="${cap}"></label>
<label class="champ"><span>Contacts autorisés</span><input type="number" min="0" name="contacts" value="${c}"></label>
</div>
<button class="btn btn-principal" type="submit">Calculer</button>
<div aria-live="polite">
<h4 style="margin-top:16px">Répartition ${has ? '' : '(exemple fictif)'}</h4>
<table><tbody><tr><th scope="row">Places d’accompagnement</th><td>${r.places}</td></tr><tr><th scope="row">Contacts attribués</th><td>${r.assigned}</td></tr><tr><th scope="row">En attente d’un accompagnateur</th><td>${r.pending}</td></tr></tbody></table>
${r.pending > 0 ? `<p class="mention">${r.pending} contact${r.pending > 1 ? 's' : ''} sans accompagnateur : aucun bénévole ne reçoit plus que sa capacité. Cherchez des renforts ou confiez ces contacts aux responsables.</p>` : '<p>Chaque contact autorisé a un accompagnateur.</p>'}
${when}
<h4>Suivi au jour 30 (groupe de référence : contacts éligibles)</h4>
<div class="grille" style="grid-template-columns:repeat(auto-fill,minmax(min(100%,160px),1fr))">
<label class="champ"><span>Présents au jour 30</span><input type="number" min="0" name="presents" value="${present}"></label>
<label class="champ"><span>Éligibles</span><input type="number" min="0" name="eligibles" value="${eligible}"></label>
<label class="champ"><span>Sans nouvelles (inconnus)</span><input type="number" min="0" name="inconnus" value="${unknown}"></label>
<label class="champ"><span>Refus exprimés</span><input type="number" min="0" name="refus" value="${declined}"></label></div>
<p><strong>${esc(ret.text)}</strong></p>
<p class="petit muted">La présence est une donnée d’organisation. Elle ne mesure pas la foi de quiconque.</p>
<p class="petit muted">Rapport anonyme du ${esc(formatRatio(ret.ratio))} · aucune donnée nominative.</p>
</div><div class="actions no-print"><button type="button" class="btn btn-secondaire" data-imprimer>Imprimer la liste et le rapport anonyme</button></div></form>`;
}

function toolSituation(env: ToolEnv): string {
  const q = (env.data.query ?? {}) as Record<string, string>;
  const cases = loadRegistry().items.filter((i) => i.zone === 'OB02' && i.type === 'chapitre').sort((a, b) => a.order - b.order);
  const ctxs: [string, string][] = [['silence', 'Silence ou pas de réponse'], ['refus', 'Refus ou demande de pause'], ['vie', 'Changement de vie (déménagement, travail, santé, deuil)'], ['coeur', 'Honte, doute ou blessure'], ['pratique', 'Obstacle pratique (numéro, transport, horaires)'], ['retour', 'Retour de la personne']];
  const sel = q.contexte ?? '';
  const list = cases.filter((c) => !sel || c.tags.includes(sel));
  const stop = q.refus === 'oui';
  return `<form method="get" action="#outil-situation" class="panneau" id="outil-situation"><p class="encadre-titre">Quelle est la situation ?</p>
<fieldset class="choix"><legend>1. La personne a-t-elle dit qu’elle ne voulait plus être contactée, ou vous a-t-elle bloqué ?</legend>
<label><input type="radio" name="refus" value="oui" ${stop ? 'checked' : ''}> <span>Oui</span></label><label><input type="radio" name="refus" value="non" ${q.refus === 'non' ? 'checked' : ''}> <span>Non, ou je ne sais pas</span></label></fieldset>
<label class="champ"><span>2. Ce qui décrit le mieux la situation</span><select name="contexte"><option value="">Toutes les situations</option>${ctxs.map(([k, l]) => `<option value="${k}" ${sel === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
<button class="btn btn-principal" type="submit">Afficher les situations</button>
${stop ? `<div class="alerte" style="margin-top:16px"><strong>N’envoyez pas de nouveau message.</strong> Un refus ou un blocage arrête toutes les relances. Ne passez pas par la famille ou par un autre compte. Notez simplement dans votre fiche (sans détail) que le suivi est clos à la demande de la personne, et prévenez votre responsable. Si la personne revient d’elle-même, vous pourrez lui répondre : voir les situations 19 et 20.</div>` : ''}
<ul class="liste-simple" style="margin-top:16px">${list.map((c) => `<li><a href="${urlFor(c)}">${esc(c.title)}</a></li>`).join('')}</ul></form>`;
}

function toolFaireLePoint(inner: string): string {
  const signs = inner.split('\n').map((l) => l.replace(/^\s*-\s*/, '').trim()).filter(Boolean);
  return `<div class="panneau" data-faire-le-point><p class="encadre-titre">Faire le point (confidentiel)</p>
<p class="petit">Vos cases cochées restent uniquement dans cet onglet de votre navigateur et disparaissent quand vous le fermez. Elles ne sont jamais envoyées : aucun responsable ne peut les voir.</p>
<fieldset class="checklist"><legend>Ces dernières semaines, je remarque…</legend>${signs.map((s, k) => `<label class="case"><input type="checkbox" data-local="${k}"> <span>${esc(s)}</span></label>`).join('')}</fieldset>
<p data-point-resultat role="status" aria-live="polite" class="petit"></p>
<p class="petit muted">Ce n’est ni un test ni un diagnostic. Si plusieurs signes durent, parlez-en à une personne de confiance ; si votre santé est en jeu, consultez un professionnel.</p>
<div class="actions"><button type="button" class="btn btn-secondaire" data-point-effacer>Effacer mes réponses</button></div></div>`;
}

function toolMeditation(env: ToolEnv): string {
  const days = loadRegistry().items.filter((i) => i.zone === 'OB01' && i.type === 'chapitre').sort((a, b) => a.order - b.order);
  const done = (env.data.done ?? new Set<string>()) as Set<string>;
  const next = days.find((d) => !done.has(d.id)) ?? days[0];
  const n = days.filter((d) => done.has(d.id)).length;
  return `<div class="panneau"><p class="encadre-titre">Ma méditation du jour</p>
${next ? `<h3 style="margin-top:0">${esc(next.title)}</h3><p class="muted">${esc(next.summary)}</p><a class="btn btn-principal" href="${urlFor(next)}">Ouvrir la méditation</a>` : ''}
<p class="petit" style="margin-top:12px">${n}/${days.length} méditations terminées. Un jour manqué ? Reprenez simplement où vous en êtes : rien n’est perdu.</p>
<ol class="calendrier-30" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(52px,1fr));gap:6px;list-style:none;padding:0">${days.map((d, k) => `<li><a href="${urlFor(d)}" class="btn ${done.has(d.id) ? 'btn-principal' : 'btn-secondaire'}" style="width:100%;padding:8px 0" aria-label="Jour ${k + 1}${done.has(d.id) ? ', terminé' : ''}">${k + 1}</a></li>`).join('')}</ol></div>`;
}

function toolPlanPersonnel(env: ToolEnv): string {
  const fields = (env.data.fields ?? {}) as Record<string, string>;
  const units = loadRegistry().items.filter((i) => i.zone === 'OB08' && i.type === 'chapitre').sort((a, b) => a.order - b.order);
  const labels = ['Mon objectif', 'Mes limites', 'Mon approche du premier contact', 'Ma façon de noter', 'Mon déroulé de visite', 'Ma leçon', 'Mon réseau de soutien', 'Mon plan d’intégration', 'Ma préparation au service', 'Ma reprise de contact respectueuse', 'Mon passage de relais', 'Mon travail en équipe'];
  const rows = units.map((u, k) => {
    const key = Object.keys(fields).filter((f) => f.startsWith(`${u.id}:r`)).sort().pop();
    const val = key ? fields[key] : '';
    return { u, k, val, key };
  });
  return `<form class="panneau" data-plan-personnel><p class="encadre-titre">Mon plan personnel, du premier contact au passage de relais</p>
<p class="petit">Chaque unité se termine par « Ce que je retiens pour mon plan ». Cochez ce que vous voulez inclure, modifiez le texte si besoin, puis imprimez ou enregistrez en PDF.</p>
${rows.map((r) => `<fieldset><legend>${r.k + 1}. ${esc(labels[r.k] ?? r.u.title)}</legend>
<label class="case"><input type="checkbox" data-inclure ${r.val ? 'checked' : ''}> <span>Inclure dans mon plan</span></label>
<textarea rows="3" ${r.key ? `data-field="${esc(r.key)}"` : ''} aria-label="${esc(labels[r.k] ?? '')}">${esc(r.val)}</textarea>
${r.val ? '' : `<p class="petit muted">Pas encore de réponse. <a href="${urlFor(r.u)}#plan">Compléter l’unité ${r.k + 1}</a></p>`}</fieldset>`).join('')}
<p class="etat-sauvegarde" data-etat-sauvegarde role="status" aria-live="polite"></p>
<div class="actions no-print"><button type="button" class="btn btn-principal" data-imprimer-plan>Imprimer / Enregistrer en PDF (rempli)</button><a class="btn btn-secondaire" href="/telecharger/ob08-plan-personnel-vierge.pdf">Télécharger le modèle vierge</a></div></form>`;
}

function toolJeunes(env: ToolEnv): string {
  const q = (env.data.query ?? {}) as Record<string, string>;
  const band = ['13-15', '16-17', '18-22'].includes(q.tranche ?? '') ? q.tranche : '';
  const items = loadRegistry().items.filter((i) => i.zone === 'OB03' && i.type === 'chapitre' && (!band || i.tags.includes(band))).sort((a, b) => a.order - b.order);
  return `<form method="get" action="#outil-jeunes" class="panneau" id="outil-jeunes"><p class="encadre-titre">Préparer un accompagnement</p>
<p class="petit">Outil pédagogique : aucune information sur un jeune n’est demandée ni enregistrée.</p>
<fieldset class="choix"><legend>Tranche d’âge</legend>${[['13-15', '13 à 15 ans'], ['16-17', '16 et 17 ans'], ['18-22', '18 à 22 ans']].map(([k, l]) => `<label><input type="radio" name="tranche" value="${k}" ${band === k ? 'checked' : ''}> <span>${l}</span></label>`).join('')}</fieldset>
<button class="btn btn-principal" type="submit">Voir le parcours et les cas</button>
${band ? `<ul class="liste-simple" style="margin-top:12px">${items.map((i) => `<li><a href="${urlFor(i)}">${esc(i.title)}</a></li>`).join('')}</ul>` : ''}</form>`;
}

function toolSommaireZone(env: ToolEnv, zone: string): string {
  const items = loadRegistry().items.filter((i) => i.zone === zone && i.type === 'chapitre').sort((a, b) => a.order - b.order);
  return `<ol>${items.map((i) => `<li><a href="${urlFor(i)}">${esc(i.title)}</a> — <span class="muted">${esc(i.summary)}</span></li>`).join('')}</ol>`;
}
