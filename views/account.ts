import { esc } from '../lib/text.ts';
import { page, csrfField, type ViewCtx } from './layout.ts';
import { icon } from './icons.ts';
import { PRODUCTS } from '../lib/catalog.ts';
import { formatDateTimeFr } from '../lib/dates.ts';

const STATUS_FR: Record<string, string> = { approved: 'Actif', refunded: 'Remboursé', chargeback: 'Contesté', canceled: 'Annulé', pending: 'En attente de confirmation', expired: 'Expiré' };

export function comptePage(ctx: ViewCtx, d: { email: string; name: string | null; tz: string; prefs: { theme?: string; taille?: string }; history: { product_id: string; status: string; created_at: string; source: string }[]; sessions: { created_at: string; last_seen_at: string; user_agent: string | null; current: boolean; id: string }[]; onboarding: Record<string, string> | null; message?: string }): string {
  const radio = (name: string, v: string, label: string, cur: string | undefined, def: string) => `<label><input type="radio" name="${name}" value="${v}" ${(cur ?? def) === v ? 'checked' : ''}> <span>${label}</span></label>`;
  return page(ctx, 'Mon compte', `<header class="entete-page"><p class="surtitre">Mon compte</p><h1>Mon compte</h1><p>${esc(d.email)}</p></header>
${d.message ? `<div class="info" role="status">${esc(d.message)}</div>` : ''}
<section class="panneau" aria-labelledby="t-pref"><h2 id="t-pref" style="font-size:1.3rem">Préférences de lecture</h2>
<form method="post" action="/compte/preferences">${csrfField(ctx)}
<label class="champ"><span>Prénom ou nom affiché (facultatif)</span><input type="text" name="nom" value="${esc(d.name ?? '')}" maxlength="40" autocomplete="given-name"></label>
<fieldset class="choix"><legend>Taille du texte</legend>${radio('taille', '16', '16 px', d.prefs.taille, '18')}${radio('taille', '18', '18 px (par défaut)', d.prefs.taille, '18')}${radio('taille', '20', '20 px', d.prefs.taille, '18')}${radio('taille', '22', '22 px', d.prefs.taille, '18')}</fieldset>
<fieldset class="choix"><legend>Thème</legend>${radio('theme', 'sombre', 'Sombre', d.prefs.theme, 'sombre')}${radio('theme', 'clair', 'Clair', d.prefs.theme, 'sombre')}${radio('theme', 'papier', 'Lecture sur papier', d.prefs.theme, 'sombre')}</fieldset>
<label class="champ"><span>Fuseau horaire</span><input type="text" name="fuseau" value="${esc(d.tz)}"><span class="aide-champ">Exemple : Europe/Paris, Europe/Brussels, America/Montreal.</span></label>
<button class="btn btn-principal" type="submit">Enregistrer mes préférences</button></form>
<p class="petit muted" style="margin-top:12px">Vos préférences, votre progression et vos fiches sont enregistrées sur votre compte et retrouvées sur chaque appareil où vous vous connectez.${d.onboarding ? ' <a href="/bienvenue">Modifier mes réponses de premiers pas</a>.' : ''}</p></section>
<section class="panneau" aria-labelledby="t-acces"><h2 id="t-acces" style="font-size:1.3rem">Mes accès</h2>${d.history.length ? `<ul class="liste-simple">${d.history.map((h) => `<li><span>${esc(PRODUCTS.find((p) => p.id === h.product_id)?.title ?? h.product_id)}<br><span class="petit muted">depuis le ${esc(formatDateTimeFr(new Date(h.created_at), d.tz))}${h.source === 'conciliation' ? ' · rattaché par le support' : ''}</span></span><span class="pastille ${h.status === 'approved' ? 'ok' : ''}">${STATUS_FR[h.status] ?? esc(h.status)}</span></li>`).join('')}</ul>` : '<p class="muted">Aucun achat rattaché à cette adresse pour le moment.</p>'}
<p class="petit muted">L’accès à la formation est sans limite de durée tant que l’achat est valide. Les mises à jour sont comprises.</p></section>
<section class="panneau" aria-labelledby="t-sess"><h2 id="t-sess" style="font-size:1.3rem">Appareils connectés</h2><ul class="liste-simple">${d.sessions.map((s) => `<li><span>${esc((s.user_agent ?? 'Appareil').slice(0, 60))}${s.current ? ' <span class="pastille ok">cet appareil</span>' : ''}<br><span class="petit muted">Dernière activité : ${esc(formatDateTimeFr(new Date(s.last_seen_at), d.tz))}</span></span>${s.current ? '' : `<form method="post" action="/compte/sessions/fermer">${csrfField(ctx)}<input type="hidden" name="id" value="${esc(s.id)}"><button class="btn btn-lien" type="submit">Déconnecter</button></form>`}</li>`).join('')}</ul></section>
<section class="panneau" aria-labelledby="t-donnees"><h2 id="t-donnees" style="font-size:1.3rem">Mes données</h2>
<p>Téléchargez une copie complète de vos données (progression, notes, fiches, plans) au format JSON.</p>
<div class="actions"><a class="btn btn-secondaire" href="/compte/export">${icon('telecharger')} Exporter mes données</a></div>
<details><summary>Supprimer mon compte</summary><form method="post" action="/compte/supprimer">${csrfField(ctx)}
<p>La suppression efface définitivement votre progression, vos notes, vos fiches et vos plans. Les traces d’achat conservées par le vendeur ne sont pas concernées ; vous pourrez vous reconnecter plus tard avec la même adresse pour retrouver vos accès, sans vos données.</p>
<label class="champ"><span>Pour confirmer, tapez SUPPRIMER</span><input type="text" name="confirmation" autocomplete="off" required></label>
<button class="btn btn-danger" type="submit">Supprimer définitivement mon compte</button></form></details></section>
<form method="post" action="/deconnexion">${csrfField(ctx)}<button class="btn btn-secondaire" type="submit">${icon('sortie')} Se déconnecter</button></form>`);
}

export function aidePage(ctx: ViewCtx): string {
  const qa: [string, string, string][] = [
    ['connexion', 'Comment me connecter ?', 'Sur la page de connexion, saisissez l’adresse e-mail utilisée lors de l’achat. Vous recevez un lien valable 20 minutes, utilisable une seule fois. Il n’y a pas de mot de passe.'],
    ['lien', 'Mon lien ne fonctionne plus', 'Les liens expirent après 20 minutes ou après une utilisation. Demandez-en simplement un nouveau : votre progression est conservée.'],
    ['email', 'J’ai oublié quelle adresse j’ai utilisée', 'Cherchez dans vos messageries l’e-mail de confirmation de paiement. L’adresse qui l’a reçu est celle de votre accès. Si vous avez plusieurs adresses, essayez-les l’une après l’autre.'],
    ['achat', 'Je ne retrouve pas mon achat', 'La confirmation peut prendre quelques minutes, parfois davantage selon le moyen de paiement. Vérifiez l’adresse utilisée et les courriers indésirables. Si rien n’apparaît, écrivez au support avec la date et le numéro de commande. Ne transmettez jamais vos coordonnées bancaires.'],
    ['pdf', 'Comment télécharger ou imprimer ?', 'Chaque lecture propose « Imprimer ». Les volumes et les fiches vierges existent en PDF : touchez « Télécharger le PDF ». Pour une fiche que vous avez remplie, utilisez « Imprimer / Enregistrer en PDF » : votre navigateur crée le fichier sur votre appareil. Vos notes privées ne sont jamais incluses.'],
    ['hors-ligne', 'Puis-je utiliser l’espace sans internet ?', 'L’espace a besoin d’une connexion pour afficher les contenus et enregistrer vos réponses. Les PDF déjà téléchargés restent lisibles sans connexion sur votre appareil. Si la connexion se coupe pendant une saisie, la mention « Hors connexion » apparaît : gardez la page ouverte et touchez « Réessayer » quand la connexion revient.'],
    ['confidentialite', 'Que faites-vous de mes données ?', 'Nous conservons uniquement ce qui sert à votre formation : adresse e-mail, accès achetés, progression, notes et fiches. Vos notes ne sont ni analysées, ni utilisées pour de la publicité, ni envoyées à un service d’intelligence artificielle. Vous pouvez tout exporter ou tout supprimer depuis « Mon compte ». N’inscrivez pas de nom réel, de téléphone, d’adresse ou de détail confidentiel sur les personnes que vous accompagnez.'],
    ['remboursement', 'Comment demander un remboursement ?', 'La garantie annoncée lors de l’achat s’applique. La demande se fait auprès de la plateforme de vente utilisée pour le paiement ou du support. Après un remboursement, l’accès en ligne au produit concerné est fermé ; les autres achats restent actifs.'],
    ['complements', 'Les compléments sont-ils nécessaires ?', 'Non. La formation, ses sept bonus et l’École des accompagnateurs sont complets sans eux. Les compléments approfondissent un sujet précis.'],
    ['urgence', 'Une personne que j’accompagne est en danger', 'Cet espace n’est pas un service d’urgence. En cas de danger immédiat, contactez les services d’urgence de votre pays (en France et dans l’Union européenne : 112). Prévenez ensuite les responsables de votre Église. Le module 7 détaille la conduite à tenir.'],
  ];
  return page(ctx, 'Aide', `<header class="entete-page"><p class="surtitre">Aide</p><h1>Questions fréquentes</h1></header>
${qa.map(([id, q, a]) => `<details class="panneau" id="${id}"><summary>${esc(q)}</summary><p style="margin-top:12px">${esc(a)}</p></details>`).join('')}
<section class="panneau"><h2 style="font-size:1.3rem">Nous écrire</h2>${ctx.supportEmail ? `<p><a href="mailto:${esc(ctx.supportEmail)}">${esc(ctx.supportEmail)}</a></p>` : '<p class="muted">L’adresse du support sera indiquée ici.</p>'}<p class="petit muted">Pour toute demande, indiquez l’adresse de votre compte. N’envoyez jamais de coordonnées bancaires ni d’informations sur les personnes que vous accompagnez.</p></section>`);
}
