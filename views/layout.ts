import { esc } from '../lib/text.ts';
import { icon, LOGO } from './icons.ts';
import { COVER_CSS } from './covers.ts';
import type { ProductId } from '../lib/catalog.ts';

export interface ViewCtx {
  path: string;
  user: { id: string; email: string; display_name: string | null; role: string } | null;
  csrf: string;
  products: Set<ProductId>;
  prefs: { theme?: string; taille?: string };
  demo: boolean;
  supportEmail: string;
}

const NAV_MAIN = [
  { href: '/accueil', label: 'Accueil', ic: 'accueil' },
  { href: '/parcours', label: 'Parcours', ic: 'parcours' },
  { href: '/suivi', label: 'Suivi', ic: 'suivi' },
  { href: '/bibliotheque', label: 'Bibliothèque', ic: 'bibliotheque' },
];
const NAV_PLUS = [
  { href: '/ecole', label: 'École', ic: 'ecole' },
  { href: '/complements', label: 'Mes compléments', ic: 'complements' },
  { href: '/favoris', label: 'Favoris', ic: 'favoris' },
  { href: '/aide', label: 'Aide', ic: 'aide' },
  { href: '/compte', label: 'Mon compte', ic: 'compte' },
];

function current(path: string, href: string): string {
  return path === href || path.startsWith(href + '/') ? ' aria-current="page"' : '';
}

export function page(ctx: ViewCtx, title: string, body: string, opts: { bare?: boolean; description?: string; bodyClass?: string; noCallShortcut?: boolean } = {}): string {
  const theme = ['clair', 'papier', 'sombre'].includes(ctx.prefs.theme ?? '') ? ctx.prefs.theme : 'sombre';
  const taille = ['16', '18', '20', '22'].includes(ctx.prefs.taille ?? '') ? ctx.prefs.taille : '18';
  const demo = ctx.demo ? `<div class="demo" role="note">Mode démonstration — données fictives. <a href="/demo">Outils de démonstration</a></div>` : '';
  const hasMain = ctx.products.has('MAIN');
  const plusActive = NAV_PLUS.some((n) => ctx.path.startsWith(n.href)) || ctx.path === '/plus';
  const nav = ctx.user && !opts.bare ? `
<nav class="sidebar" aria-label="Navigation principale">
  <a class="marque" href="/accueil">${LOGO}<span>Formation pour<br>affermir la foi</span></a>
  ${NAV_MAIN.map((n) => `<a class="nav-lien" href="${n.href}"${current(ctx.path, n.href)}>${icon(n.ic)}<span>${n.label}</span></a>`).join('')}
  <div class="nav-sep" role="presentation"></div>
  ${NAV_PLUS.map((n) => `<a class="nav-lien" href="${n.href}"${current(ctx.path, n.href)}>${icon(n.ic)}<span>${n.label}</span></a>`).join('')}
  ${hasMain ? `<a class="btn appel" href="/appel">${icon('telephone')}<span>Je dois appeler quelqu’un</span></a>` : ''}
</nav>` : '';
  const bottom = ctx.user && !opts.bare ? `
<nav class="bottom-nav" aria-label="Navigation principale">
  ${NAV_MAIN.map((n) => `<a href="${n.href}"${current(ctx.path, n.href)}>${icon(n.ic)}<span>${n.label}</span></a>`).join('')}
  <a href="/plus"${plusActive ? ' aria-current="page"' : ''}>${icon('plus')}<span>Plus</span></a>
</nav>
` : '';
  const topbar = ctx.user && !opts.bare ? `<header class="barre-mobile"><a class="marque-mobile" href="/accueil" aria-label="Accueil — Formation pour affermir la foi">${LOGO}</a>${hasMain ? `<a class="btn appel appel-mobile" href="/appel">${icon('telephone')}<span>Je dois appeler quelqu’un</span></a>` : ''}</header>` : '';
  return `<!doctype html>
<html lang="fr" data-theme="${theme}" data-taille="${taille}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)} · Formation pour affermir la foi</title>
<meta name="description" content="${esc(opts.description ?? 'Votre espace de formation pour accompagner les nouveaux croyants.')}">
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="#0C0C0E">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="icon" href="/static/img/icone.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/static/img/icone-180.png">
<link rel="preload" href="/static/fonts/dm-sans-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/static/app.css">
<style>${COVER_CSS}</style>
<script>try{var p=JSON.parse(localStorage.getItem('prefs')||'{}');if(p.theme)document.documentElement.dataset.theme=p.theme;if(p.taille)document.documentElement.dataset.taille=p.taille;}catch(e){}</script>
</head>
<body class="${esc(opts.bodyClass ?? '')}" data-csrf="${esc(ctx.csrf)}">
<a class="skip" href="#contenu">Aller au contenu</a>
${demo}
${topbar}
<div class="shell">
${nav}
<main id="contenu" tabindex="-1">
${body}
</main>
</div>
${bottom}
<script src="/static/app.js" defer></script>
</body>
</html>`;
}

export function breadcrumb(items: { href?: string; label: string }[]): string {
  return `<nav class="fil" aria-label="Fil d’Ariane"><ol>${items.map((i, k) => `<li>${i.href && k < items.length - 1 ? `<a href="${esc(i.href)}">${esc(i.label)}</a>` : `<span aria-current="page">${esc(i.label)}</span>`}</li>`).join('')}</ol></nav>`;
}

export function csrfField(ctx: ViewCtx): string {
  return `<input type="hidden" name="csrf" value="${esc(ctx.csrf)}">`;
}
