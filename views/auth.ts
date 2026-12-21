import { esc } from '../lib/text.ts';
import { page, csrfField, type ViewCtx } from './layout.ts';
import { LOGO } from './icons.ts';
import { TOKEN_TTL_MIN, RESEND_WAIT_SEC } from '../server/auth.ts';

const shell = (inner: string) => `<div style="max-width:560px;margin:4vh auto 0">
<p style="display:flex;gap:12px;align-items:center;color:var(--or-clair);font-family:var(--titre);font-size:1.2rem"><span style="width:44px;height:44px;display:inline-block">${LOGO}</span>Formation pour affermir la foi</p>${inner}</div>`;

export function loginPage(ctx: ViewCtx, opts: { message?: string; error?: string; email?: string; suite?: string; mode?: string } = {}): string {
  const mode = opts.mode ?? 'lien';
  const form = `<form method="post" action="/connexion" class="panneau" novalidate>
${csrfField(ctx)}<input type="hidden" name="suite" value="${esc(opts.suite ?? '/accueil')}">
<label class="champ"><span>Adresse e-mail utilisée lors de l’achat</span>
<input type="email" name="email" autocomplete="email" inputmode="email" required value="${esc(opts.email ?? '')}" aria-describedby="aide-email">
<span class="aide-champ" id="aide-email">Nous vous envoyons un lien valable ${TOKEN_TTL_MIN} minutes. Aucun mot de passe à retenir.</span></label>
<button class="btn btn-principal" type="submit">Recevoir mon lien de connexion</button>
</form>`;
  const body = shell(`
<h1>Bienvenue dans votre espace de formation</h1>
<p class="muted">Ici, vous retrouvez la formation, les fiches à remplir et les outils pour accompagner un nouveau croyant, pas à pas.</p>
${opts.message ? `<div class="info" role="status">${opts.message}</div>` : ''}
${opts.error ? `<div class="alerte" role="alert">${opts.error}</div>` : ''}
${mode === 'achat' ? purchaseHelp(ctx) : form}
<nav class="actions" aria-label="Autres possibilités">
  ${mode !== 'lien' ? '<a class="btn btn-secondaire" href="/connexion">Recevoir mon lien de connexion</a>' : ''}
  <a class="btn btn-secondaire" href="/connexion?mode=deja">J’ai déjà un accès</a>
  <a class="btn btn-secondaire" href="/connexion?mode=achat">Je ne retrouve pas mon achat</a>
</nav>
${mode === 'deja' ? `<div class="panneau"><h2>J’ai déjà un accès</h2><p>Saisissez ci-dessus l’adresse e-mail avec laquelle vous avez acheté la formation. Vous recevrez un nouveau lien : il remplace l’ancien, rien n’est perdu. Votre progression et vos fiches restent enregistrées sur votre compte.</p></div>` : ''}
<p class="petit muted">Nous ne vous demanderons jamais vos coordonnées bancaires dans cet espace.</p>`);
  return page(ctx, 'Connexion', body, { bare: true });
}

function purchaseHelp(ctx: ViewCtx): string {
  return `<div class="panneau"><h2>Je ne retrouve pas mon achat</h2>
<ol>
<li>Vérifiez l’adresse utilisée lors du paiement : elle figure dans l’e-mail de confirmation de la plateforme de vente.</li>
<li>Regardez dans les courriers indésirables ou l’onglet « Promotions ».</li>
<li>Après un paiement, la confirmation peut prendre quelques minutes. Pour certains moyens de paiement, elle peut prendre plus longtemps : l’accès s’ouvre dès que le paiement est confirmé.</li>
<li>Si vous avez utilisé une autre adresse, connectez-vous avec celle-ci. Vous pourrez ensuite nous demander de rattacher l’achat.</li>
</ol>
${ctx.supportEmail ? `<p>Toujours rien ? Écrivez à <a href="mailto:${esc(ctx.supportEmail)}">${esc(ctx.supportEmail)}</a> en indiquant la date de l’achat et le numéro de commande figurant dans l’e-mail de confirmation. N’envoyez jamais vos coordonnées bancaires.</p>` : '<p>Contactez le support indiqué dans votre e-mail de confirmation, avec la date de l’achat et le numéro de commande. N’envoyez jamais vos coordonnées bancaires.</p>'}
</div>`;
}

export function linkSentPage(ctx: ViewCtx, waiting: boolean): string {
  const body = shell(`<h1>Consultez votre messagerie</h1>
<div class="info" role="status">${waiting ? `Un lien vient déjà d’être envoyé. Patientez ${RESEND_WAIT_SEC} secondes avant d’en demander un autre.` : 'Si cette adresse correspond à un accès, un lien de connexion vient d’être envoyé.'}</div>
<p>Ouvrez l’e-mail « Votre lien de connexion » et touchez le lien. Il est valable ${TOKEN_TTL_MIN} minutes et ne sert qu’une fois.</p>
<p class="muted">Rien reçu ? Vérifiez les courriers indésirables, puis redemandez un lien dans une minute.</p>
${ctx.demo ? '<p><a class="btn btn-secondaire" href="/demo/courriels">Ouvrir la boîte de réception de démonstration</a></p>' : ''}
<div class="actions"><a class="btn btn-secondaire" href="/connexion">Redemander un lien</a><a class="btn btn-lien" href="/connexion?mode=achat">Je ne retrouve pas mon achat</a></div>`);
  return page(ctx, 'Lien envoyé', body, { bare: true });
}

export function linkErrorPage(ctx: ViewCtx, reason: 'expire' | 'utilise' | 'inconnu'): string {
  const msg = reason === 'expire' ? 'Ce lien a expiré. Pour votre sécurité, chaque lien n’est valable que quelques minutes.'
    : reason === 'utilise' ? 'Ce lien a déjà été utilisé. Chaque lien ne fonctionne qu’une fois.'
    : 'Ce lien n’est pas valide. Il a peut-être été copié de façon incomplète.';
  return loginPage(ctx, { error: `${msg} Demandez un nouveau lien ci-dessous.` });
}

export function confirmLoginPage(ctx: ViewCtx, token: string, suite: string): string {
  // Étape de confirmation : évite qu’un logiciel de messagerie qui « prévisualise » le lien ne le consomme.
  const body = shell(`<h1>Se connecter</h1><p>Touchez le bouton pour ouvrir votre espace de formation.</p>
<form method="post" action="/connexion/verifier">${csrfField(ctx)}<input type="hidden" name="jeton" value="${esc(token)}"><input type="hidden" name="suite" value="${esc(suite)}">
<button class="btn btn-principal" type="submit">Ouvrir mon espace</button></form>`);
  return page(ctx, 'Connexion', body, { bare: true });
}
