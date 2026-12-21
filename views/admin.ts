import { esc } from '../lib/text.ts';
import { page, csrfField, type ViewCtx } from './layout.ts';
import { PRODUCTS } from '../lib/catalog.ts';
import type { Registry } from '../lib/content.ts';
import type { PdfEntry } from '../server/site.ts';

export function demoPage(ctx: ViewCtx, users: { email: string }[], purchases: { purchase_ref: string; product_id: string; buyer_email: string; status: string; last_event_at: string }[]): string {
  const offres = PRODUCTS.map((p) => `<option value="demo-${p.id.toLowerCase()}">${esc(p.id)} — ${esc(p.shortTitle)}</option>`).join('');
  return page(ctx, 'Démonstration', `<h1>Outils de démonstration</h1>
<div class="alerte">Ces outils n’existent qu’en mode démonstration (APP_MODE=demo). Ils sont absents en production. Aucune transaction réelle n’est créée.</div>
<section class="panneau"><h2>Se connecter rapidement</h2><p class="petit muted">Comptes fictifs créés par <code>npm run seed:demo</code>. Ce raccourci contourne le lien e-mail : démonstration seulement.</p>
<form method="post" action="/demo/connexion-rapide">${csrfField(ctx)}<label class="champ"><span>Compte</span><select name="email">${users.map((u) => `<option>${esc(u.email)}</option>`).join('')}</select></label><button class="btn btn-principal" type="submit">Se connecter avec ce compte</button></form></section>
<section class="panneau"><h2>Simuler un événement d’achat</h2><p class="petit muted">L’événement passe par le même traitement idempotent que la production, avec un compte vendeur de démonstration.</p>
<form method="post" action="/demo/achat">${csrfField(ctx)}
<label class="champ"><span>E-mail de l’acheteur</span><input type="email" name="email" required value="${esc(ctx.user?.email ?? 'nouvelle@exemple.test')}"></label>
<label class="champ"><span>Offre</span><select name="offre">${offres}</select></label>
<label class="champ"><span>Statut</span><select name="statut"><option value="approved">approved — approuvé</option><option value="pending">pending — en attente</option><option value="refunded">refunded — remboursé</option><option value="chargeback">chargeback — contesté</option><option value="canceled">canceled — annulé</option></select></label>
<label class="champ"><span>Référence de transaction (laisser vide pour une nouvelle)</span><input type="text" name="ref"></label>
<button class="btn btn-principal" type="submit">Envoyer l’événement simulé</button></form></section>
<section class="panneau"><h2>Concessions enregistrées</h2><div class="table-wrap"><table><thead><tr><th>Transaction</th><th>Produit</th><th>E-mail</th><th>Statut</th><th>Dernier événement</th></tr></thead><tbody>${purchases.map((p) => `<tr><td>${esc(p.purchase_ref)}</td><td>${esc(p.product_id)}</td><td>${esc(p.buyer_email)}</td><td>${esc(p.status)}</td><td>${esc(p.last_event_at)}</td></tr>`).join('')}</tbody></table></div></section>
<p><a class="btn btn-secondaire" href="/demo/courriels">Boîte de réception de démonstration</a></p>`, { bare: !ctx.user });
}

export function outboxPage(ctx: ViewCtx, mails: { id: string; to: string; subject: string; text: string; at: string }[]): string {
  const link = (t: string) => esc(t).replace(/(https?:\/\/[^\s<]+)/g, (u) => `<a href="${u.replace(/^https?:\/\/[^/]+/, '')}">${u}</a>`);
  return page(ctx, 'Courriels de démonstration', `<h1>Boîte de réception de démonstration</h1><p class="muted">Messages qui auraient été envoyés. Aucun e-mail réel n’est parti.</p>
${mails.length ? mails.map((m) => `<article class="panneau"><p class="petit muted">${esc(m.at)} · à ${esc(m.to)}</p><h2 style="font-size:1.1rem">${esc(m.subject)}</h2><pre style="white-space:pre-wrap;font:inherit">${link(m.text)}</pre></article>`).join('') : '<p>Aucun message.</p>'}`, { bare: !ctx.user });
}

export function adminPage(ctx: ViewCtx, d: { queue: { id: string; kind: string; payload: string; created_at: string }[]; audit: { at: string; actor: string; action: string; detail: string }[] }): string {
  return page(ctx, 'Administration', `<h1>Conciliation des accès</h1>
<section class="panneau"><h2>Événements à examiner</h2>${d.queue.length ? d.queue.map((q) => `<div class="resultat"><p><strong>${esc(q.kind)}</strong> · ${esc(q.created_at)}</p><pre style="white-space:pre-wrap" class="petit">${esc(q.payload)}</pre>
<form method="post" action="/admin/resoudre">${csrfField(ctx)}<input type="hidden" name="id" value="${esc(q.id)}"><label class="champ"><span>Résolution</span><input type="text" name="resolution" required></label><button class="btn btn-secondaire">Marquer comme résolu</button></form></div>`).join('') : '<p class="muted">Rien à examiner.</p>'}</section>
<section class="panneau"><h2>Concession manuelle</h2><p class="petit muted">À utiliser seulement après vérification de la preuve d’achat. Chaque concession est journalisée.</p>
<form method="post" action="/admin/concession">${csrfField(ctx)}<label class="champ"><span>E-mail vérifié</span><input type="email" name="email" required></label>
<label class="champ"><span>Produit</span><select name="produit">${PRODUCTS.map((p) => `<option value="${p.id}">${p.id} — ${esc(p.shortTitle)}</option>`).join('')}</select></label>
<label class="champ"><span>Justification</span><input type="text" name="note" required></label><button class="btn btn-principal">Accorder</button></form></section>
<section class="panneau"><h2>Journal</h2><div class="table-wrap"><table><thead><tr><th>Date</th><th>Acteur</th><th>Action</th><th>Détail</th></tr></thead><tbody>${d.audit.map((a) => `<tr><td>${esc(a.at)}</td><td>${esc(a.actor.slice(0, 12))}</td><td>${esc(a.action)}</td><td class="petit">${esc(a.detail)}</td></tr>`).join('')}</tbody></table></div></section>`);
}

export function editorialPage(ctx: ViewCtx, reg: Registry, pdfs: PdfEntry[]): string {
  const rows = reg.items.map((i) => `<tr><td>${esc(i.zone)}</td><td>${esc(i.id)}</td><td>${esc(i.title)}</td><td>${i.words}</td><td>${esc(i.reviewStatus)}</td><td>${esc(i.author)}</td><td>${i.pendingVerses.length}</td><td>r${i.revision}</td></tr>`).join('');
  return page(ctx, 'Panneau éditorial', `<h1>Panneau éditorial</h1>
${reg.errors.length ? `<div class="alerte"><p>Erreurs de structure :</p><ul>${reg.errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div>` : '<div class="info">Aucune erreur de structure détectée.</div>'}
<p>Tous les textes sont des rédactions originales en attente de relecture humaine (théologique, pastorale et, pour certains, spécialisée). Les passages bibliques sans texte vérifié sont affichés comme paraphrases.</p>
<section class="panneau"><h2>PDF générés</h2><div class="table-wrap"><table><thead><tr><th>Fichier</th><th>Produit</th><th>Pages</th></tr></thead><tbody>${pdfs.map((p) => `<tr><td>${esc(p.file)}</td><td>${esc(p.productId)}</td><td>${p.pages}</td></tr>`).join('')}</tbody></table></div></section>
<section class="panneau"><h2>Contenus (${reg.items.length})</h2><div class="table-wrap"><table><thead><tr><th>Zone</th><th>Id</th><th>Titre</th><th>Mots</th><th>Révision</th><th>Auteur</th><th>Versets à vérifier</th><th>Version</th></tr></thead><tbody>${rows}</tbody></table></div></section>`);
}
