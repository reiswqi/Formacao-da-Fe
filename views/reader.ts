import { esc } from '../lib/text.ts';
import { page, breadcrumb, csrfField, type ViewCtx } from './layout.ts';
import { icon } from './icons.ts';
import type { ContentItem } from '../lib/content.ts';
import type { SectionInfo } from '../lib/markup.ts';
import { urlFor } from '../lib/content.ts';

export interface ReaderData {
  item: ContentItem;
  html: string;
  sections: SectionInfo[];
  crumbs: { href?: string; label: string }[];
  surtitre: string;
  status: 'a-commencer' | 'en-cours' | 'termine';
  lastAnchor: string | null;
  bookmarked: boolean;
  notes: { id: string; anchor: string | null; body: string; updated_at: string }[];
  fields: Record<string, string>;
  prev: ContentItem | null;
  next: ContentItem | null;
  pdf: { href: string; label: string } | null;
  completable: boolean;
  variant?: { current: 'animateur' | 'participant'; base: string } | null;
  presentation?: boolean;
  extraTop?: string;
  extraBottom?: string;
}

export function statusPill(s: ReaderData['status']): string {
  if (s === 'termine') return `<span class="pastille ok">${icon('coche')} Terminé</span>`;
  if (s === 'en-cours') return '<span class="pastille cours">En cours</span>';
  return '<span class="pastille">À commencer</span>';
}

export function readerPage(ctx: ViewCtx, d: ReaderData): string {
  const it = d.item;
  const toc = d.sections.filter((s) => s.level === 2);
  const tocHtml = toc.length ? `<ol>${toc.map((s) => `<li><a href="#${esc(s.id)}">${esc(s.title)}</a></li>`).join('')}</ol>` : '';
  const resume = d.lastAnchor && d.status !== 'termine'
    ? `<div class="info no-print" id="reprise"><p style="margin:0 0 8px">Vous vous étiez arrêté ici la dernière fois.</p><a class="btn btn-secondaire" href="#${esc(d.lastAnchor)}" data-reprendre="${esc(d.lastAnchor)}">Reprendre là où je m’étais arrêté</a></div>` : '';
  const variant = d.variant ? `<div class="filtres no-print" role="group" aria-label="Version"><a href="${esc(d.variant.base)}?version=animateur" aria-current="${d.variant.current === 'animateur'}">Version de l’animateur</a><a href="${esc(d.variant.base)}?version=participant" aria-current="${d.variant.current === 'participant'}">Feuille du participant (sans réponses)</a></div>` : '';
  const tools = `<div class="outils-lecture no-print" role="toolbar" aria-label="Outils de lecture">
<button type="button" class="btn btn-secondaire" data-taille="-" aria-label="Réduire le texte">A−</button>
<button type="button" class="btn btn-secondaire" data-taille="+" aria-label="Agrandir le texte">A+</button>
<button type="button" class="btn btn-secondaire" data-theme-suivant>Thème</button>
<form method="post" action="/api/favori" data-ajax="favori" style="display:inline">${csrfField(ctx)}<input type="hidden" name="item" value="${esc(it.id)}"><button class="btn btn-secondaire" type="submit" aria-pressed="${d.bookmarked}">${icon('favoris')} <span>${d.bookmarked ? 'Retirer des favoris' : 'Ajouter aux favoris'}</span></button></form>
<button type="button" class="btn btn-secondaire" data-chercher>${icon('recherche')} Chercher dans la page</button>
<button type="button" class="btn btn-secondaire" data-imprimer>${icon('imprimer')} Imprimer</button>
${d.pdf ? `<a class="btn btn-secondaire" href="${esc(d.pdf.href)}">${icon('telecharger')} ${esc(d.pdf.label)}</a>` : ''}
${d.presentation ? '<button type="button" class="btn btn-secondaire" data-presentation>Mode présentation</button>' : ''}
</div>
<div class="no-print" id="recherche-page" hidden><label class="champ"><span>Chercher dans ce texte</span><input type="search" data-recherche-page autocomplete="off"></label><p class="petit muted" data-recherche-etat role="status" aria-live="polite"></p></div>`;
  const notes = `<section class="panneau no-print" aria-labelledby="t-notes" id="notes"><h2 id="t-notes" style="font-size:1.2rem">${icon('note')} Mes notes privées</h2>
<p class="petit muted">Visibles par vous seul. Elles ne figurent jamais dans les documents imprimés ou partagés. Pour protéger la personne, utilisez un pseudonyme et évitez les détails confidentiels.</p>
${d.notes.length ? `<ul class="liste-simple">${d.notes.map((n) => `<li><span style="white-space:pre-wrap">${esc(n.body)}</span><form method="post" action="/api/note/supprimer" data-confirm="Supprimer cette note ?">${csrfField(ctx)}<input type="hidden" name="id" value="${esc(n.id)}"><input type="hidden" name="retour" value="${esc(ctx.path)}#notes"><button class="btn btn-lien" type="submit">Supprimer</button></form></li>`).join('')}</ul>` : ''}
<form method="post" action="/api/note">${csrfField(ctx)}<input type="hidden" name="item" value="${esc(it.id)}"><input type="hidden" name="ancre" value="" data-ancre-courante><input type="hidden" name="retour" value="${esc(ctx.path)}#notes">
<label class="champ"><span>Nouvelle note</span><textarea name="texte" rows="3" maxlength="5000" required></textarea></label><button class="btn btn-secondaire" type="submit">Enregistrer la note</button></form></section>`;
  const complete = d.completable ? (d.status === 'termine'
    ? `<form method="post" action="/api/terminer">${csrfField(ctx)}<input type="hidden" name="item" value="${esc(it.id)}"><input type="hidden" name="annuler" value="1"><input type="hidden" name="retour" value="${esc(ctx.path)}"><p>${statusPill('termine')} Vous avez marqué ce contenu comme terminé.</p><button class="btn btn-lien" type="submit">Annuler « terminé »</button></form>`
    : `<form method="post" action="/api/terminer">${csrfField(ctx)}<input type="hidden" name="item" value="${esc(it.id)}"><input type="hidden" name="retour" value="${esc(ctx.path)}"><button class="btn btn-principal" type="submit">${icon('coche')} Marquer comme terminé</button><p class="petit muted" style="margin-top:8px">Vous pourrez annuler à tout moment.</p></form>`) : '';
  const nav = `<nav class="nav-precsuiv" aria-label="Contenu précédent et suivant">${d.prev ? `<a class="btn btn-secondaire" href="${urlFor(d.prev)}" rel="prev">← ${esc(d.prev.title)}</a>` : '<span></span>'}${d.next ? `<a class="btn btn-secondaire" href="${urlFor(d.next)}" rel="next">${esc(d.next.title)} →</a>` : ''}</nav>`;
  const reviewFlag = it.reviewStatus !== 'valide' ? `<p class="petit muted">Texte original · révision ${it.revision} · relecture éditoriale en attente</p>` : '';
  const body = `${breadcrumb(d.crumbs)}
<article class="lecteur" data-item="${esc(it.id)}">
<div>
<header class="entete-page"><p class="surtitre">${esc(d.surtitre)}</p><h1>${esc(it.title)}</h1><p>${esc(it.summary)}</p>
<p class="petit muted">${statusPill(d.status)} · environ ${it.minutes} min de lecture</p>${reviewFlag}</header>
${variant}${tools}${resume}
${tocHtml ? `<details class="sommaire-mobile panneau no-print"><summary>Sommaire</summary>${tocHtml}</details>` : ''}
${d.extraTop ?? ''}
<div class="texte${d.variant?.current === 'participant' ? ' sans-reponses' : ''}" data-champs='${esc(JSON.stringify(d.fields))}'>${d.html}</div>
${d.extraBottom ?? ''}
<footer class="pied-lecture">${complete}${nav}</footer>
${notes}
</div>
${tocHtml ? `<aside class="sommaire no-print" aria-label="Sommaire"><p class="surtitre">Sommaire</p>${tocHtml}</aside>` : '<div></div>'}
</article>`;
  return page(ctx, it.title, body);
}
