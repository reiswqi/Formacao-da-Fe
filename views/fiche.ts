import { esc } from '../lib/text.ts';
import { page, breadcrumb, csrfField, type ViewCtx } from './layout.ts';
import { icon } from './icons.ts';
import type { ContentItem, FicheDef, FieldDef } from '../lib/content.ts';
import type { WorksheetCopy } from '../server/userdata.ts';
import { formatDateTimeFr } from '../lib/dates.ts';

export const PRIVACY = 'Pour protéger la personne, utilisez un pseudonyme et évitez les détails confidentiels.';

/** Rendu des champs : interactif (values + name) ou vierge pour impression. */
export function renderFields(f: FicheDef, values: Record<string, string>, mode: 'edition' | 'vierge' | 'exemple'): string {
  const ro = mode !== 'edition';
  const defaults: Record<string, string> = {};
  for (const s of f.sections) for (const x of s.fields) if (x.default) defaults[x.id] = x.default;
  const v = (id: string) => values[id] ?? (mode === 'exemple' ? '' : defaults[id] ?? '');
  const field = (x: FieldDef): string => {
    const name = `f.${x.id}`;
    const help = x.help ? `<span class="aide-champ">${esc(x.help)}</span>` : '';
    switch (x.type) {
      case 'textarea':
        return `<label class="champ"><span>${esc(x.label)}</span>${help}<textarea name="${name}" rows="${x.rows ?? 3}" ${ro ? 'readonly' : ''}>${esc(v(x.id))}</textarea></label>`;
      case 'checkbox':
        return `<label class="case"><input type="checkbox" name="${name}" value="oui" ${v(x.id) === 'oui' ? 'checked' : ''} ${ro ? 'disabled' : ''}> <span>${esc(x.label)}${x.help ? `<br><span class="aide-champ">${esc(x.help)}</span>` : ''}</span></label>`;
      case 'select':
        return `<label class="champ"><span>${esc(x.label)}</span>${help}<select name="${name}" ${ro ? 'disabled' : ''}><option value="">—</option>${(x.options ?? []).map((o) => `<option ${v(x.id) === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></label>`;
      case 'table':
        return `<div class="table-wrap"><table class="tableau-fiche"><caption class="sr-only">${esc(x.label)}</caption><thead><tr><th scope="col">${esc(x.label)}</th>${(x.columns ?? []).map((c) => `<th scope="col">${esc(c.label)}</th>`).join('')}</tr></thead><tbody>
${(x.tableRows ?? []).map((r) => `<tr><th scope="row">${esc(r.label)}</th>${(x.columns ?? []).map((c) => {
          const id = `${x.id}.${r.id}.${c.id}`;
          const preset = r.preset?.[c.id];
          if (preset !== undefined) return `<td data-label="${esc(c.label)}">${esc(preset)}</td>`;
          return `<td data-label="${esc(c.label)}"><label class="sr-only" for="${esc(name)}.${esc(r.id)}.${esc(c.id)}">${esc(r.label)} — ${esc(c.label)}</label><textarea id="${esc(name)}.${esc(r.id)}.${esc(c.id)}" name="f.${esc(id)}" rows="2" ${ro ? 'readonly' : ''}>${esc(v(id))}</textarea></td>`;
        }).join('')}</tr>`).join('')}
</tbody></table></div>`;
      default:
        return `<label class="champ"><span>${esc(x.label)}</span>${help}<input type="${mode === 'vierge' ? 'text' : x.type === 'number' ? 'number' : x.type === 'date' ? 'date' : x.type === 'time' ? 'time' : 'text'}" name="${name}" value="${esc(v(x.id))}" ${ro ? 'readonly' : ''}></label>`;
    }
  };
  return f.sections.map((s) => `<fieldset><legend>${esc(s.title)}</legend>${s.help ? `<p class="aide-champ">${esc(s.help)}</p>` : ''}${s.fields.map(field).join('')}</fieldset>`).join('');
}

export function fichePage(ctx: ViewCtx, item: ContentItem, copies: WorksheetCopy[], pdf: { href: string; label: string } | null, crumbs: { href?: string; label: string }[], moduleLink: { href: string; label: string } | null, tz: string): string {
  const f = item.fiche!;
  const body = `${breadcrumb(crumbs)}
<header class="entete-page"><p class="surtitre">Fiche ${esc(f.id)}</p><h1>${esc(f.title)}</h1><p>${esc(f.summary)}</p>
${moduleLink ? `<p class="petit">Liée à <a href="${esc(moduleLink.href)}">${esc(moduleLink.label)}</a></p>` : ''}</header>
${f.privacyNote !== false ? `<div class="info">${PRIVACY}</div>` : ''}
<div class="actions">
<form method="post" action="/fiches/${esc(item.slug)}/copies">${csrfField(ctx)}<button class="btn btn-principal" type="submit">${icon('note')} Remplir</button></form>
<a class="btn btn-secondaire" href="/fiches/${esc(item.slug)}/vierge">${icon('imprimer')} Imprimer la fiche vierge</a>
${pdf ? `<a class="btn btn-secondaire" href="${esc(pdf.href)}">${icon('telecharger')} ${esc(pdf.label)}</a>` : ''}
<form method="post" action="/api/favori" data-ajax="favori" style="display:inline">${csrfField(ctx)}<input type="hidden" name="item" value="${esc(item.id)}"><button class="btn btn-secondaire" type="submit">${icon('favoris')} <span>Ajouter aux favoris</span></button></form>
</div>
<section class="panneau"><h2 style="font-size:1.25rem">Mode d’emploi</h2><ol>${f.instructions.map((i) => `<li>${esc(i)}</li>`).join('')}</ol></section>
<section class="panneau" aria-labelledby="t-copies"><h2 id="t-copies" style="font-size:1.25rem">Mes copies remplies</h2>
${copies.length ? `<ul class="liste-simple">${copies.map((c) => `<li><span><strong>${esc(c.label)}</strong><br><span class="petit muted">Dernier enregistrement : ${esc(formatDateTimeFr(new Date(c.updated_at), tz))}</span></span><a class="btn btn-secondaire" href="/fiches/${esc(item.slug)}/copie/${esc(c.id)}">Ouvrir</a></li>`).join('')}</ul>` : '<p class="muted">Aucune copie pour l’instant. Le modèle vierge reste toujours disponible.</p>'}
</section>
${f.example ? `<details class="panneau"><summary>${esc(f.example.title)} (exemple fictif)</summary><div class="exemple-fiche">${renderFields(f, f.example.values, 'exemple')}</div></details>` : ''}`;
  return page(ctx, f.title, body);
}

export function copyPage(ctx: ViewCtx, item: ContentItem, copy: WorksheetCopy, crumbs: { href?: string; label: string }[], tz: string): string {
  const f = item.fiche!;
  const values = JSON.parse(copy.data) as Record<string, string>;
  const body = `${breadcrumb(crumbs)}
<header class="entete-page"><p class="surtitre">Fiche ${esc(f.id)} · copie privée</p><h1>${esc(f.title)}</h1></header>
<div class="info no-print">${PRIVACY}</div>
<form method="post" action="/fiches/${esc(item.slug)}/copie/${esc(copy.id)}" data-copie="${esc(copy.id)}" data-version="${copy.version}" class="fiche-form">
${csrfField(ctx)}
<label class="champ no-print"><span>Nom de cette copie (pseudonyme ou titre)</span><input type="text" name="label" value="${esc(copy.label)}" maxlength="80"></label>
<p class="no-print etat-sauvegarde" role="status" aria-live="polite" data-etat-sauvegarde>Dernier enregistrement : ${esc(formatDateTimeFr(new Date(copy.updated_at), tz))}</p>
<div class="imprime-seulement" hidden><p><strong>${esc(copy.label)}</strong></p></div>
${renderFields(f, values, 'edition')}
<div class="actions no-print">
<button class="btn btn-principal" type="submit">Enregistrer</button>
<button class="btn btn-secondaire" type="button" data-imprimer>${icon('imprimer')} Imprimer / Enregistrer en PDF</button>
<button class="btn btn-lien" type="button" data-reessayer hidden>Réessayer l’enregistrement</button>
</div>
</form>
<div class="actions no-print">
<form method="post" action="/fiches/${esc(item.slug)}/copie/${esc(copy.id)}/vider" data-confirm="Effacer toutes les réponses de cette copie ? Cette action est définitive.">${csrfField(ctx)}<button class="btn btn-secondaire" type="submit">Effacer les réponses</button></form>
<form method="post" action="/fiches/${esc(item.slug)}/copie/${esc(copy.id)}/supprimer" data-confirm="Supprimer définitivement cette copie ?">${csrfField(ctx)}<button class="btn btn-danger" type="submit">Supprimer la copie</button></form>
</div>
<p class="petit muted no-print">Cette copie ne contient pas vos notes privées. Imprimez-la uniquement si vous en avez besoin, et rangez le papier en lieu sûr.</p>`;
  return page(ctx, f.title, body);
}

export function blankPrintPage(ctx: ViewCtx, item: ContentItem): string {
  const f = item.fiche!;
  return page(ctx, `${f.title} — fiche vierge`, `<header class="entete-page"><p class="surtitre">Fiche ${esc(f.id)} · modèle vierge</p><h1>${esc(f.title)}</h1><p>${esc(f.summary)}</p></header>
<div class="actions no-print"><button class="btn btn-principal" type="button" data-imprimer>${icon('imprimer')} Imprimer / Enregistrer en PDF</button><a class="btn btn-lien" href="/fiches/${esc(item.slug)}">Retour à la fiche</a></div>
<p class="petit">${PRIVACY}</p>
<ol class="petit">${f.instructions.map((i) => `<li>${esc(i)}</li>`).join('')}</ol>
${renderFields(f, {}, 'vierge')}`);
}
