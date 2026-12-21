import { esc } from '../lib/text.ts';
import { page, csrfField, type ViewCtx } from './layout.ts';
import { icon } from './icons.ts';
import { coverHtml, PRODUCT_MOTIF } from './covers.ts';
import { PRODUCTS, ADDON_IDS } from '../lib/catalog.ts';
import { type ContentItem, urlFor } from '../lib/content.ts';

export interface HomeData {
  greetingName: string | null;
  onboarding: { role?: string; objectif?: string; rythme?: string } | null;
  courseDone: number;
  resume: { item: ContentItem; sectionTitle: string | null; minutesLeft: number; anchor: string | null } | null;
  lastRead: { item: ContentItem; when: string } | null;
  nextTasks: { planId: string; pseudonym: string; text: string; week: number | null; deadline?: string }[];
  addonProgress: { productId: string; done: number; total: number }[];
}

export function onboardingPage(ctx: ViewCtx, step: number, current: HomeData['onboarding']): string {
  const steps = [
    { name: 'role', legend: 'Quelle est votre situation ?', opts: [
      ['premiere-fois', 'J’accompagne une personne pour la première fois'],
      ['structurer', 'Je souhaite structurer mes visites'],
      ['equipe', 'Je forme une équipe'],
      ['decouvrir', 'Je découvre simplement la formation'],
    ] },
    { name: 'objectif', legend: 'Qu’attendez-vous d’abord ?', opts: [
      ['appel', 'Savoir quoi dire lors du premier appel'],
      ['visite', 'Préparer une visite et les premières leçons'],
      ['suivi', 'Suivre une personne sur 90 jours'],
      ['ecole', 'Animer l’École des accompagnateurs'],
    ] },
    { name: 'rythme', legend: 'Comment préférez-vous avancer ?', opts: [
      ['semaine', 'Un parcours d’un module par semaine (rythme suggéré, tout reste ouvert)'],
      ['consultation', 'Une consultation rapide, selon mes besoins du moment'],
    ] },
  ];
  const s = steps[step - 1];
  const val = (current as Record<string, string> | null)?.[s.name];
  const body = `<div style="max-width:640px">
<p class="surtitre">Premiers pas · étape ${step} sur 3</p>
<h1>${esc(s.legend)}</h1>
<p class="muted">Votre réponse sert uniquement à mettre en avant des suggestions. Aucun contenu n’est verrouillé et vous pourrez changer d’avis dans « Mon compte ». Ce choix ne donne aucun droit particulier.</p>
<form method="post" action="/bienvenue">${csrfField(ctx)}<input type="hidden" name="etape" value="${step}">
<fieldset class="choix"><legend class="sr-only">${esc(s.legend)}</legend>
${s.opts.map(([v, l]) => `<label><input type="radio" name="valeur" value="${v}" ${val === v ? 'checked' : ''} required> <span>${esc(l)}</span></label>`).join('')}
</fieldset>
<div class="actions"><button class="btn btn-principal" type="submit">${step < 3 ? 'Continuer' : 'Terminer'}</button>
<button class="btn btn-lien" type="submit" name="passer" value="1" formnovalidate>Passer cette étape</button></div>
</form>
<p class="petit muted">Cet espace fonctionne sans enregistrer d’informations sur les personnes que vous accompagnez.</p></div>`;
  return page(ctx, 'Premiers pas', body);
}

function prioritiesFor(onb: HomeData['onboarding']): { href: string; label: string; text: string; ic: string }[] {
  const all = {
    visite: { href: '/parcours/m05-la-premiere-visite', label: 'Préparer une visite', text: 'La trame en trois temps : avant, pendant, après.', ic: 'maison' },
    plan: { href: '/suivi', label: 'Ouvrir le plan des 90 jours', text: 'Une semaine à la fois, sans données sensibles.', ic: 'calendrier' },
    equipe: { href: '/ecole', label: 'Former mon équipe', text: 'Douze rencontres clés en main.', ic: 'equipe' },
  };
  if (onb?.role === 'equipe' || onb?.objectif === 'ecole') return [all.equipe, all.plan, all.visite];
  if (onb?.objectif === 'suivi') return [all.plan, all.visite, all.equipe];
  return [all.visite, all.plan, all.equipe];
}

export function homePage(ctx: ViewCtx, d: HomeData): string {
  const hasMain = ctx.products.has('MAIN');
  const hello = `<p class="surtitre">Accueil</p><h1>Bonjour${d.greetingName ? ` ${esc(d.greetingName)}` : ''}</h1>`;
  if (!hasMain) return page(ctx, 'Accueil', hello + addonOnlyHome(ctx, d));
  const pct = Math.round((d.courseDone / 12) * 100);
  const main = d.resume
    ? `<section class="panneau" aria-labelledby="t-reprendre"><p class="surtitre">Votre lecture en cours</p>
<h2 id="t-reprendre">Reprendre ${esc(d.resume.item.title.replace(/^M(\d+) · /, 'le module $1 · '))}</h2>
<p class="muted">${d.resume.sectionTitle ? `Section « ${esc(d.resume.sectionTitle)} » · ` : ''}environ ${d.resume.minutesLeft} min de lecture restantes</p>
<a class="btn btn-principal" href="${urlFor(d.resume.item)}${d.resume.anchor ? `#${esc(d.resume.anchor)}` : ''}">Reprendre la lecture</a></section>`
    : `<section class="panneau" aria-labelledby="t-commencer"><p class="surtitre">Par où commencer ?</p>
<h2 id="t-commencer">Comprendre votre rôle en vingt minutes</h2>
<p class="muted">L’introduction présente les quatre étapes : accueillir, accompagner, intégrer, affermir. Tous les modules sont déjà ouverts ; vous pouvez aussi aller directement à ce dont vous avez besoin.</p>
<a class="btn btn-principal" href="/parcours/introduction">Découvrir mon rôle</a></section>`;
  const editorial = `<section class="panneau" aria-labelledby="t-etape"><p class="surtitre">Votre prochaine étape</p>
<h2 id="t-etape" style="font-size:1.3rem">Vous allez appeler quelqu’un pour la première fois ?</h2>
<p>Préparez trois phrases, puis laissez à l’autre le temps de répondre.</p>
<div class="actions"><a class="btn btn-secondaire" href="/appel">${icon('telephone')} Préparer mon appel</a><a class="btn btn-lien" href="/parcours">Reprendre la formation</a></div></section>`;
  const prios = prioritiesFor(d.onboarding).map((p) => `<a class="carte" href="${p.href}"><span style="color:var(--or-clair)">${icon(p.ic)}</span><h3>${esc(p.label)}</h3><p>${esc(p.text)}</p></a>`).join('');
  const tasks = d.nextTasks.length ? `<section class="panneau" aria-labelledby="t-taches"><h2 id="t-taches" style="font-size:1.3rem">Vos prochaines actions</h2><ul class="liste-simple">${d.nextTasks.map((t) => `<li><span><strong>${esc(t.pseudonym)}</strong>${t.week ? ` · semaine ${t.week}` : ''}<br><span class="muted petit">${esc(t.text)}</span>${t.deadline ? `<br><span class="petit">${esc(t.deadline)}</span>` : ''}</span><a class="btn btn-secondaire" href="/suivi/${esc(t.planId)}">Ouvrir</a></li>`).join('')}</ul></section>` : '';
  const progress = `<section class="panneau" aria-labelledby="t-prog"><h2 id="t-prog" style="font-size:1.3rem">Votre progression</h2>
<p>${d.courseDone} module${d.courseDone > 1 ? 's' : ''} terminé${d.courseDone > 1 ? 's' : ''} sur 12 · ${pct} %</p>
<div class="barre" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="Progression de la formation"><span style="width:${pct}%"></span></div>
${d.lastRead ? `<p class="petit muted" style="margin-top:12px">Dernière lecture : <a href="${urlFor(d.lastRead.item)}">${esc(d.lastRead.item.title)}</a>, ${esc(d.lastRead.when)}</p>` : ''}
${d.addonProgress.length ? `<ul class="liste-simple petit">${d.addonProgress.map((a) => `<li><span>${esc(PRODUCTS.find((p) => p.id === a.productId)!.shortTitle)}</span><span class="muted">${a.done}/${a.total}</span></li>`).join('')}</ul>` : ''}
</section>`;
  const onb = !d.onboarding ? `<p class="petit"><a href="/bienvenue">Personnaliser mes suggestions (facultatif, 3 questions)</a></p>` : '';
  return page(ctx, 'Accueil', `${hello}<div class="priorites">${main}${editorial}</div>
<h2 style="margin-top:32px;font-size:1.3rem">En ce moment</h2><div class="grille">${prios}</div>
<div style="margin-top:24px">${tasks}${progress}</div>${onb}
<p><a class="btn btn-lien" href="/bibliotheque">Toute la bibliothèque</a></p>`);
}

function addonOnlyHome(ctx: ViewCtx, d: HomeData): string {
  const owned = ADDON_IDS.filter((id) => ctx.products.has(id)).map((id) => PRODUCTS.find((p) => p.id === id)!);
  if (!owned.length) {
    return `<div class="panneau"><h2>Aucun accès actif pour le moment</h2><p>Si vous venez d’acheter, la confirmation peut prendre quelques minutes. Si l’achat a été fait avec une autre adresse, connectez-vous avec celle-ci.</p><div class="actions"><a class="btn btn-secondaire" href="/aide#achat">Je ne retrouve pas mon achat</a></div></div>`;
  }
  return `<p class="muted">Voici vos ressources.</p><div class="grille">${owned.map((p) => {
    const prog = d.addonProgress.find((a) => a.productId === p.id);
    return `<a class="carte" href="/complements/${p.slug}">${coverHtml(p.shortTitle, 'Complément', PRODUCT_MOTIF[p.id])}<h3>${esc(p.title)}</h3><p>${esc(p.summary)}</p>${prog ? `<p class="petit">${prog.done}/${prog.total} terminés</p>` : ''}</a>`;
  }).join('')}</div>
<p class="petit muted" style="margin-top:24px">La formation principale n’est pas incluse dans vos accès. Ce n’est pas nécessaire pour utiliser vos compléments.</p>`;
}

export function plusPage(ctx: ViewCtx): string {
  const links = [
    ['/ecole', 'École', 'ecole'], ['/complements', 'Mes compléments', 'complements'], ['/favoris', 'Favoris', 'favoris'],
    ['/aide', 'Aide', 'aide'], ['/compte', 'Mon compte', 'compte'],
  ];
  return page(ctx, 'Plus', `<h1>Plus</h1><ul class="liste-simple">${links.map(([h, l, i]) => `<li><a class="nav-lien" style="width:100%" href="${h}">${icon(i)}<span>${l}</span></a></li>`).join('')}</ul>
<form method="post" action="/deconnexion" style="margin-top:24px">${csrfField(ctx)}<button class="btn btn-secondaire" type="submit">${icon('sortie')} Se déconnecter</button></form>`);
}
