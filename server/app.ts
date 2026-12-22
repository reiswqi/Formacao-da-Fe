// Application : routage et contrôle d’accès côté serveur. Chaque route protégée vérifie la session
// puis le droit d’accès au produit du contenu demandé. Aucun contenu payant n’est servi sans droit.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { existsSync, readFileSync, statSync, createReadStream } from 'node:fs';
import { join, normalize as pnorm, extname } from 'node:path';
import { randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import { config, isDemo } from './config.ts';
import { getDb, now } from './db.ts';
import { readForm, readBody, parseCookies, send, json, redirect, safeReturn } from './http.ts';
import * as auth from './auth.ts';
import * as ud from './userdata.ts';
import { productsForUser, purchaseHistory, processEvent, validateEvent, manualGrant, registerOffer } from './purchases.ts';
import { verifyOrigin, normalizePlatformPayload, ADAPTER_VERIFIED } from './hotmart.ts';
import { readOutbox } from './mail.ts';
import { loadRegistry, urlFor, findByUrl, itemsOfZone, MODULE_IDS, ficheById, type ContentItem } from '../lib/content.ts';
import { PRODUCTS, ADDON_IDS, productBySlug, isProductId, type ProductId, type ZoneId } from '../lib/catalog.ts';
import { plan90 } from '../lib/plan90.ts';
import { dayNumber, weekOfDay, deadline48h, hoursRemaining, formatDateTimeFr, localToUtc, isValidTimeZone } from '../lib/dates.ts';
import { esc } from '../lib/text.ts';
import { canRead, renderFor, statusOf, pdfForItem, pdfForZone, pdfEntries, search, formatOf } from './site.ts';
import type { ViewCtx } from '../views/layout.ts';
import { page } from '../views/layout.ts';
import { loginPage, linkSentPage, linkErrorPage, confirmLoginPage } from '../views/auth.ts';
import { homePage, onboardingPage, plusPage, type HomeData } from '../views/home.ts';
import { readerPage } from '../views/reader.ts';
import { fichePage, copyPage, blankPrintPage } from '../views/fiche.ts';
import { parcoursPage, bibliothequePage, favorisPage, suiviPage, planPage, ecolePage, complementsPage, lockedProductPage, productPage, errorPage } from '../views/pages.ts';
import { comptePage, aidePage } from '../views/account.ts';
import { demoPage, outboxPage, adminPage, editorialPage } from '../views/admin.ts';

const PUBLIC_DIR = new URL('../public/', import.meta.url).pathname;
const MIME: Record<string, string> = { '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8', '.jpg': 'image/jpeg', '.webp': 'image/webp' };

interface Req {
  req: IncomingMessage; res: ServerResponse; url: URL; path: string; method: string;
  cookies: Record<string, string>;
  user: auth.User | null; session: auth.Session | null; products: Set<ProductId>;
  view: ViewCtx; setCookies: string[];
}

function prefsOf(u: auth.User | null): { theme?: string; taille?: string } {
  try { return u ? JSON.parse(u.prefs) : {}; } catch { return {}; }
}

function makeView(r: Omit<Req, 'view'>, csrf: string): ViewCtx {
  return { path: r.path, user: r.user, csrf, products: r.products, prefs: prefsOf(r.user), demo: isDemo(), supportEmail: config.supportEmail };
}

function html(r: Req, status: number, body: string): void {
  send(r.res, status, body, 'text/html; charset=utf-8', r.setCookies.length ? { 'Set-Cookie': r.setCookies } : {});
}

function notFound(r: Req): void { html(r, 404, errorPage(r.view, 404, 'Page introuvable', 'Cette page n’existe pas ou a été déplacée.')); }

function serveStatic(r: Req): boolean {
  let rel = '';
  if (r.path.startsWith('/static/')) rel = r.path.slice('/static/'.length);
  else if (r.path === '/manifest.webmanifest') rel = 'manifest.webmanifest';
  else if (r.path === '/sw.js') rel = 'sw.js';
  else return false;
  const file = pnorm(join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR) || !existsSync(file) || !statSync(file).isFile()) { send(r.res, 404, 'Introuvable', 'text/plain; charset=utf-8'); return true; }
  const type = MIME[extname(file)] ?? 'application/octet-stream';
  r.res.writeHead(200, { 'Content-Type': type, 'Cache-Control': r.path === '/sw.js' ? 'no-cache' : 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' });
  createReadStream(file).pipe(r.res);
  return true;
}

// — Données de contexte
function progressMap(r: Req) { return r.user ? ud.getProgress(r.user.id) : new Map(); }
function tzOf(r: Req): string { return r.user?.timezone && isValidTimeZone(r.user.timezone) ? r.user.timezone : config.defaultTimezone; }

function crumbsFor(it: ContentItem): { href?: string; label: string }[] {
  if (it.zone === 'MAIN') return [{ href: '/parcours', label: 'Parcours' }, { label: it.title }];
  if (it.zone === 'ECOLE') return [{ href: '/ecole', label: 'École' }, { label: it.title }];
  if (it.zone.startsWith('B')) return [{ href: '/bibliotheque', label: 'Bibliothèque' }, { label: it.title }];
  const p = PRODUCTS.find((x) => x.id === it.productId)!;
  return [{ href: '/complements', label: 'Mes compléments' }, { href: `/complements/${p.slug}`, label: p.shortTitle }, { label: it.title }];
}

function surtitreFor(it: ContentItem): string {
  const map: Record<string, string> = { introduction: 'Introduction', conclusion: 'Conclusion', module: 'Module', rencontre: 'École des accompagnateurs', guide: 'Guide', outil: 'Outil' };
  if (it.zone.startsWith('B') && it.type !== 'fiche') return `Bonus ${it.zone.slice(1)}`;
  if (it.productId !== 'MAIN') return PRODUCTS.find((p) => p.id === it.productId)!.shortTitle;
  return map[it.type] ?? 'Lecture';
}

function sequenceOf(it: ContentItem): ContentItem[] {
  return loadRegistry().items.filter((i) => i.zone === it.zone && i.type !== 'fiche' && i.type !== 'guide' && i.type !== 'outil').sort((a, b) => a.order - b.order);
}

function renderItemPage(r: Req, it: ContentItem, opts: { variant?: 'animateur' | 'participant' } = {}): void {
  const uid = r.user!.id;
  const prog = progressMap(r);
  const variant = it.zone === 'ECOLE' && it.type === 'rencontre' ? (opts.variant ?? 'animateur') : null;
  const toolData: Record<string, unknown> = { query: Object.fromEntries(r.url.searchParams) };
  if (it.zone === 'OB01') toolData.done = new Set([...prog].filter(([, v]) => v.status === 'termine').map(([k]) => k));
  if (it.zone === 'OB08') {
    const all: Record<string, string> = {};
    for (const u of itemsOfZone('OB08')) Object.assign(all, ud.getFields(uid, u.id));
    toolData.fields = all;
  }
  const rr = renderFor(it, r.products, variant === 'participant' ? 'eleve' : variant === 'animateur' ? 'animateur' : 'eleve', toolData);
  const seq = sequenceOf(it);
  const k = seq.findIndex((x) => x.id === it.id);
  const pr = prog.get(it.id);
  if (!pr) ud.touchProgress(uid, it.id, null);
  const bookmarks = new Set(ud.listBookmarks(uid).map((b) => b.item_id));
  html(r, 200, readerPage(r.view, {
    item: it, html: rr.html, sections: rr.sections, crumbs: crumbsFor(it), surtitre: surtitreFor(it),
    status: statusOf(prog, it.id), lastAnchor: pr?.last_anchor ?? null, bookmarked: bookmarks.has(it.id),
    notes: ud.listNotes(uid, it.id), fields: ud.getFields(uid, it.id),
    prev: k > 0 ? seq[k - 1] : null, next: k >= 0 && k < seq.length - 1 ? seq[k + 1] : null,
    pdf: pdfForItem(it), completable: !['guide', 'outil'].includes(it.type),
    variant: variant ? { current: variant, base: urlFor(it) } : null, presentation: it.zone === 'ECOLE',
  }));
}

function homeData(r: Req): HomeData {
  const uid = r.user!.id;
  const reg = loadRegistry();
  const prog = ud.getProgress(uid);
  const courseDone = MODULE_IDS.filter((id) => prog.get(id)?.status === 'termine').length;
  let resume: HomeData['resume'] = null;
  const mainInProgress = [...prog.values()].filter((p) => p.status === 'en-cours' && reg.byId.get(p.item_id)?.zone === 'MAIN' && ['module', 'introduction', 'conclusion'].includes(reg.byId.get(p.item_id)!.type))
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0];
  if (mainInProgress && r.products.has('MAIN')) {
    const it = reg.byId.get(mainInProgress.item_id)!;
    const rr = renderFor(it, r.products);
    const pIdx = Number((mainInProgress.last_anchor ?? 'p0').replace(/\D/g, '')) || 0;
    const ratio = rr.paragraphs ? Math.min(1, pIdx / rr.paragraphs) : 0;
    let sectionTitle: string | null = null;
    if (mainInProgress.last_anchor) {
      const before = rr.html.split(`id="${mainInProgress.last_anchor}"`)[0];
      const m = [...before.matchAll(/<section class="bloc[^"]*" id="[^"]+"[^>]*><h2>(.*?)<\/h2>/g)].pop();
      sectionTitle = m ? m[1].replace(/<[^>]+>/g, '') : null;
    }
    resume = { item: it, sectionTitle, minutesLeft: Math.max(1, Math.ceil(it.minutes * (1 - ratio))), anchor: mainInProgress.last_anchor };
  }
  const lr = ud.lastRead(uid);
  const lrItem = lr ? reg.byId.get(lr.item_id) : undefined;
  const tz = tzOf(r);
  const nextTasks: HomeData['nextTasks'] = [];
  for (const p of ud.listPlans(uid).filter((x) => x.status === 'actif').slice(0, 3)) {
    const done = ud.planTasks(uid, p.id);
    const t = plan90().flatMap((w) => w.tasks.map((x) => ({ ...x, week: w.week }))).find((x) => !done.get(x.id)?.done_at);
    const day = p.decision_at ? dayNumber(p.decision_at, new Date(), p.timezone) : null;
    const dl = p.decision_at && hoursRemaining(p.decision_at, new Date()) > 0 ? `Premier contact avant ${formatDateTimeFr(deadline48h(p.decision_at), p.timezone)}` : undefined;
    if (t) nextTasks.push({ planId: p.id, pseudonym: p.pseudonym, text: t.text, week: day ? weekOfDay(day) : t.week, deadline: dl });
  }
  const addonProgress = ADDON_IDS.filter((id) => r.products.has(id)).map((id) => {
    const items = reg.items.filter((i) => i.productId === id && i.type === 'chapitre');
    return { productId: id, done: items.filter((i) => prog.get(i.id)?.status === 'termine').length, total: items.length };
  });
  let onboarding = null; try { onboarding = r.user!.onboarding ? JSON.parse(r.user!.onboarding) : null; } catch { /* ignoré */ }
  return { greetingName: r.user!.display_name, onboarding, courseDone, resume, lastRead: lrItem && canRead(r.products, lrItem) ? { item: lrItem, when: formatDateTimeFr(new Date(lr!.updated_at), tz) } : null, nextTasks, addonProgress };
}

// — Routage
// Barrière optionnelle (SITE_PASSWORD) pour un déploiement privé de recette : HTTP Basic, tout
// identifiant accepté, mot de passe comparé en temps constant. Le webhook et /sante restent ouverts.
function siteGateOk(req: IncomingMessage, path: string): boolean {
  if (!config.sitePassword || path === '/api/webhooks/plateforme' || path === '/sante') return true;
  const m = /^Basic\s+(.+)$/i.exec(req.headers.authorization ?? '');
  if (!m) return false;
  const decoded = Buffer.from(m[1], 'base64').toString('utf8');
  const pass = decoded.slice(decoded.indexOf(':') + 1);
  const h = (x: string) => createHash('sha256').update(x).digest();
  return timingSafeEqual(h(pass), h(config.sitePassword));
}

export async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const base = { req, res, url, path: url.pathname.replace(/\/+$/, '') || '/', method: req.method ?? 'GET', cookies: parseCookies(req), user: null as auth.User | null, session: null as auth.Session | null, products: new Set<ProductId>(), setCookies: [] as string[] };
  const r = base as unknown as Req;
  if (!siteGateOk(req, base.path)) {
    res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="Formation (acces prive)", charset="UTF-8"', 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end('Accès privé. / Acesso privado.');
    return;
  }
  if (serveStatic(r)) return;
  const s = auth.loadSession(r.cookies.sid);
  if (s) { r.user = s.user; r.session = s.session; r.products = productsForUser(s.user.id); }
  let csrf = s?.session.csrf ?? r.cookies.csrf_anon;
  if (!csrf) { csrf = randomBytes(18).toString('base64url'); r.setCookies.push(`csrf_anon=${csrf}; Path=/; HttpOnly; SameSite=Lax`); }
  r.view = makeView(r, csrf);
  try {
    await route(r);
  } catch (e) {
    console.error(e);
    if (!r.res.headersSent) html(r, 500, errorPage(r.view, 500, 'Un problème est survenu', 'Réessayez dans un instant. Vos données enregistrées ne sont pas perdues.'));
  }
}

async function postForm(r: Req): Promise<Record<string, string> | null> {
  const f = await readForm(r.req);
  const token = f.csrf ?? (r.req.headers['x-csrf'] as string | undefined);
  const ok = r.session ? auth.checkCsrf(r.session, token) : !!token && token === r.cookies.csrf_anon;
  if (!ok) { html(r, 403, errorPage(r.view, 403, 'Session expirée', 'Rechargez la page et recommencez.')); return null; }
  return f;
}

function requireUser(r: Req): boolean {
  if (r.user) return true;
  if (r.path.startsWith('/api/')) json(r.res, 401, { erreur: 'non-connecte' });
  else redirect(r.res, `/connexion?suite=${encodeURIComponent(r.path + r.url.search)}`);
  return false;
}

function forbiddenItem(r: Req, it: ContentItem): void {
  const p = PRODUCTS.find((x) => x.id === it.productId)!;
  if (p.id !== 'MAIN') return redirect(r.res, `/complements/${p.slug}`);
  html(r, 403, errorPage(r.view, 403, 'Contenu non inclus', 'Ce contenu fait partie de la formation principale, qui n’est pas incluse dans vos accès.'));
}

async function route(r: Req): Promise<void> {
  const { path, method } = r;
  const seg = path.split('/').filter(Boolean).map(decodeURIComponent);

  if (path === '/sante') return send(r.res, 200, 'ok', 'text/plain; charset=utf-8');
  if (path === '/') return redirect(r.res, r.user ? '/accueil' : '/connexion');

  // — Connexion
  if (path === '/connexion' && method === 'GET') {
    if (r.user && r.url.searchParams.get('mode') !== 'achat') return redirect(r.res, '/accueil');
    return html(r, 200, loginPage(r.view, { mode: r.url.searchParams.get('mode') ?? 'lien', suite: r.url.searchParams.get('suite') ?? '/accueil' }));
  }
  if (path === '/connexion' && method === 'POST') {
    const f = await postForm(r); if (!f) return;
    const out = await auth.requestLoginLink(f.email ?? '', safeReturn(f.suite, '/accueil'));
    if (out === 'invalide') return html(r, 400, loginPage(r.view, { error: 'Cette adresse ne semble pas complète. Vérifiez-la, par exemple : prenom@exemple.fr', email: f.email }));
    if (out === 'echec') return html(r, 503, loginPage(r.view, { error: `Le lien n’a pas pu être envoyé pour le moment. Réessayez dans quelques minutes${config.supportEmail ? ` ou écrivez à ${esc(config.supportEmail)}` : ''}.`, email: f.email }));
    return html(r, 200, linkSentPage(r.view, out === 'attendre'));
  }
  if (path === '/connexion/verifier' && method === 'GET') {
    return html(r, 200, confirmLoginPage(r.view, r.url.searchParams.get('jeton') ?? '', safeReturn(r.url.searchParams.get('suite') ?? undefined, '/accueil')));
  }
  if (path === '/connexion/verifier' && method === 'POST') {
    const f = await postForm(r); if (!f) return;
    const v = auth.verifyLoginToken(f.jeton ?? '');
    if (!v.ok) return html(r, 400, linkErrorPage(r.view, v.reason));
    const { cookie } = auth.createSession(v.user.id, r.req.headers['user-agent']);
    const dest = v.user.onboarding === null ? '/bienvenue' : safeReturn(f.suite, '/accueil');
    return redirect(r.res, dest, { 'Set-Cookie': auth.sessionCookieHeader(cookie) });
  }
  if (path === '/deconnexion' && method === 'POST') {
    const f = await postForm(r); if (!f) return;
    auth.destroySession(r.cookies.sid);
    return redirect(r.res, '/connexion', { 'Set-Cookie': auth.sessionCookieHeader('', 0) });
  }

  // — Webhook de la plateforme de vente (adaptateur à homologuer)
  if (path === '/api/webhooks/plateforme' && method === 'POST') {
    if (!ADAPTER_VERIFIED || !config.hottok) return json(r.res, 503, { erreur: 'adaptateur-non-homologue' });
    if (!verifyOrigin(r.req.headers['x-hotmart-hottok'] as string | undefined, config.hottok)) return json(r.res, 401, { erreur: 'origine-invalide' });
    let body: unknown; try { body = JSON.parse(await readBody(r.req)); } catch { return json(r.res, 400, { erreur: 'json-invalide' }); }
    const ev = normalizePlatformPayload(body);
    if (!ev) return json(r.res, 422, { erreur: 'evenement-non-reconnu' });
    return json(r.res, 200, processEvent(ev));
  }

  // — Démonstration (absente en production)
  if (seg[0] === 'demo') {
    if (!isDemo()) return notFound(r);
    return demoRoutes(r, seg);
  }

  if (!requireUser(r)) return;
  const uid = r.user!.id;

  if (path === '/bienvenue' && method === 'GET') {
    let cur = null; try { cur = r.user!.onboarding ? JSON.parse(r.user!.onboarding) : null; } catch { /* */ }
    return html(r, 200, onboardingPage(r.view, Math.min(3, Math.max(1, Number(r.url.searchParams.get('etape') ?? 1))), cur));
  }
  if (path === '/bienvenue' && method === 'POST') {
    const f = await postForm(r); if (!f) return;
    const step = Math.min(3, Math.max(1, Number(f.etape ?? 1)));
    let cur: Record<string, string> = {}; try { cur = r.user!.onboarding ? JSON.parse(r.user!.onboarding) : {}; } catch { /* */ }
    const key = ['role', 'objectif', 'rythme'][step - 1];
    if (!f.passer && f.valeur && /^[a-z-]{2,30}$/.test(f.valeur)) cur[key] = f.valeur;
    getDb().prepare('UPDATE users SET onboarding = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(cur), now(), uid);
    return redirect(r.res, step < 3 ? `/bienvenue?etape=${step + 1}` : '/accueil');
  }

  if (path === '/accueil') return html(r, 200, homePage(r.view, homeData(r)));
  if (path === '/plus') return html(r, 200, plusPage(r.view));
  if (path === '/appel') {
    const it = loadRegistry().byId.get('main-guide-appel');
    if (!it || !canRead(r.products, it)) return notFound(r);
    return renderItemPage(r, it);
  }

  // — Parcours
  if (path === '/parcours') {
    const reg = loadRegistry(); const prog = progressMap(r);
    return html(r, 200, parcoursPage(r.view, { items: reg.byId, status: (id) => statusOf(prog, id), bookmarks: new Set(ud.listBookmarks(uid).map((b) => b.item_id)), filtre: r.url.searchParams.get('filtre') ?? 'tous', done: MODULE_IDS.filter((id) => prog.get(id)?.status === 'termine').length }));
  }
  if ((seg[0] === 'parcours' || seg[0] === 'bibliotheque' || seg[0] === 'ecole') && seg.length === 2 && method === 'GET') {
    const it = findByUrl(seg[0], seg[1]);
    if (!it) return notFound(r);
    if (!canRead(r.products, it)) return forbiddenItem(r, it);
    const v = r.url.searchParams.get('version');
    return renderItemPage(r, it, { variant: v === 'participant' ? 'participant' : 'animateur' });
  }

  // — Fiches
  if (seg[0] === 'fiches' && seg.length >= 2) return ficheRoutes(r, seg);

  // — Bibliothèque
  if (path === '/bibliotheque') {
    const q = (r.url.searchParams.get('q') ?? '').slice(0, 80);
    const filters = { etape: r.url.searchParams.get('etape') ?? '', format: r.url.searchParams.get('format') ?? '', finalite: r.url.searchParams.get('finalite') ?? '' };
    const reg = loadRegistry(); const prog = progressMap(r);
    const visible = reg.items.filter((i) => canRead(r.products, i) && (i.type !== 'guide' || i.zone.startsWith('B')));
    const pass = (i: ContentItem) => (!filters.etape || i.etape === filters.etape || i.tags.includes(filters.etape)) && (!filters.format || formatOf(i) === filters.format) && (!filters.finalite || i.tags.includes(filters.finalite));
    let hits = null;
    if (q || filters.etape || filters.format || filters.finalite) {
      hits = q ? search(q, r.products).filter((h) => pass(h.item)) : visible.filter(pass).map((item) => ({ item, snippet: esc(item.summary), score: 0 }));
    }
    const groups: { title: string; items: ContentItem[] }[] = [];
    if (r.products.has('MAIN')) {
      groups.push({ title: 'Les 12 fiches de la formation', items: reg.items.filter((i) => i.type === 'fiche' && i.zone === 'MAIN') });
      for (const z of ['B01', 'B02', 'B03', 'B04', 'B05', 'B06', 'B07'] as ZoneId[]) {
        const its = reg.items.filter((i) => i.zone === z).sort((a, b) => a.order - b.order);
        if (its.length) groups.push({ title: its[0].type === 'bonus' || its[0].type === 'guide' ? `Bonus ${z.slice(1)} — ${bonusTitle(z)}` : bonusTitle(z), items: its });
      }
    }
    for (const id of ADDON_IDS.filter((x) => r.products.has(x))) {
      const p = PRODUCTS.find((x) => x.id === id)!;
      groups.push({ title: p.shortTitle, items: reg.items.filter((i) => i.productId === id).sort((a, b) => a.order - b.order).slice(0, 60) });
    }
    return html(r, 200, bibliothequePage(r.view, { q, hits, groups, filters, status: (id) => statusOf(prog, id), pdfFor: (it) => pdfForItem(it)?.href ?? null, bookmarks: new Set(ud.listBookmarks(uid).map((b) => b.item_id)) }));
  }

  if (path === '/favoris') {
    const reg = loadRegistry();
    const items = ud.listBookmarks(uid).map((b) => ({ item: reg.byId.get(b.item_id)!, anchor: b.anchor })).filter((x) => x.item && canRead(r.products, x.item));
    return html(r, 200, favorisPage(r.view, items));
  }

  // — École
  if (path === '/ecole') {
    const prog = progressMap(r);
    return html(r, 200, ecolePage(r.view, { rencontres: itemsOfZone('ECOLE', ['rencontre']), outils: itemsOfZone('ECOLE', ['outil', 'guide']).concat(loadRegistry().items.filter((i) => i.type === 'fiche' && i.zone === 'ECOLE')), status: (id) => statusOf(prog, id), pdf: pdfForZone('ECOLE') }));
  }

  // — Compléments
  if (seg[0] === 'complements') return complementRoutes(r, seg);

  // — Suivi
  if (seg[0] === 'suivi') return suiviRoutes(r, seg);

  // — Téléchargements PDF (autorisation côté serveur)
  if (seg[0] === 'telecharger' && seg.length === 2) {
    const e = pdfEntries().find((x) => x.file === seg[1]);
    if (!e || !r.products.has(e.productId)) return notFound(r);
    const file = join(config.pdfDir, e.file);
    if (!existsSync(file)) return notFound(r);
    r.res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${e.file}"`, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
    createReadStream(file).pipe(r.res);
    return;
  }

  // — Compte
  if (seg[0] === 'compte') return compteRoutes(r, seg);
  if (path === '/aide') return html(r, 200, aidePage(r.view));

  // — API
  if (seg[0] === 'api') return apiRoutes(r, seg);

  // — Administration (rôle serveur uniquement)
  if (seg[0] === 'admin') return adminRoutes(r, seg);
  if (path === '/editorial') {
    if (!['admin', 'editeur'].includes(r.user!.role)) return notFound(r);
    return html(r, 200, editorialPage(r.view, loadRegistry(), pdfEntries()));
  }
  return notFound(r);
}

function bonusTitle(z: string): string {
  return ({ B01: 'Kit de suivi', B02: '60 versets pour l’accompagnateur', B03: '50 questions des nouveaux croyants', B04: '12 trames de conversation', B05: 'Six leçons à emporter', B06: 'Liste de contrôle des 90 jours', B07: 'Guide du responsable' } as Record<string, string>)[z] ?? z;
}

async function ficheRoutes(r: Req, seg: string[]): Promise<void> {
  const uid = r.user!.id;
  const it = findByUrl('fiches', seg[1]);
  if (!it || !it.fiche) return notFound(r);
  if (!canRead(r.products, it)) return forbiddenItem(r, it);
  const tz = tzOf(r);
  const crumbs = [{ href: '/bibliotheque?format=fiche', label: 'Fiches' }, { href: `/fiches/${it.slug}`, label: it.fiche.title }];
  const mod = it.parentId ? loadRegistry().byId.get(it.parentId) : undefined;
  if (seg.length === 2 && r.method === 'GET') {
    return html(r, 200, fichePage(r.view, it, ud.listCopies(uid, it.id), pdfForItem(it), [crumbs[0], { label: it.fiche.title }], mod && canRead(r.products, mod) ? { href: urlFor(mod), label: mod.title } : null, tz));
  }
  if (seg[2] === 'vierge' && r.method === 'GET') return html(r, 200, blankPrintPage(r.view, it));
  if (seg[2] === 'copies' && r.method === 'POST') {
    const f = await postForm(r); if (!f) return;
    const n = ud.listCopies(uid, it.id).length + 1;
    const id = ud.createCopy(uid, it.id, `Copie ${n} — ${ud.randomPseudonym()}`);
    return redirect(r.res, `/fiches/${it.slug}/copie/${id}`);
  }
  if (seg[2] === 'copie' && seg[3]) {
    const copy = ud.getCopy(uid, seg[3]);
    if (!copy || copy.worksheet_id !== it.id) return notFound(r);
    if (seg.length === 4 && r.method === 'GET') return html(r, 200, copyPage(r.view, it, copy, [...crumbs, { label: copy.label }], tz));
    if (seg.length === 4 && r.method === 'POST') {
      const f = await postForm(r); if (!f) return;
      const data: Record<string, string> = {};
      for (const [k, v] of Object.entries(f)) if (k.startsWith('f.')) data[k.slice(2)] = v;
      if (f.label !== undefined) ud.renameCopy(uid, copy.id, f.label || copy.label);
      const base = f.version !== undefined && f.version !== '' ? Number(f.version) : null;
      const out = ud.saveCopy(uid, copy.id, data, base);
      if (r.req.headers.accept?.includes('application/json')) {
        if (!out) return json(r.res, 404, { erreur: 'introuvable' });
        if (!out.ok) return json(r.res, 409, { erreur: 'conflit', distant: JSON.parse(out.conflict.data), version: out.conflict.version, updated_at: out.conflict.updated_at });
        return json(r.res, 200, { version: out.version, updated_at: out.updated_at, texte: `Enregistré · ${formatDateTimeFr(new Date(out.updated_at), tz)}` });
      }
      return redirect(r.res, `/fiches/${it.slug}/copie/${copy.id}`);
    }
    if (seg[4] === 'vider' && r.method === 'POST') {
      const f = await postForm(r); if (!f) return;
      ud.saveCopy(uid, copy.id, {}, null);
      return redirect(r.res, `/fiches/${it.slug}/copie/${copy.id}`);
    }
    if (seg[4] === 'supprimer' && r.method === 'POST') {
      const f = await postForm(r); if (!f) return;
      ud.deleteCopy(uid, copy.id);
      return redirect(r.res, `/fiches/${it.slug}`);
    }
  }
  return notFound(r);
}

async function complementRoutes(r: Req, seg: string[]): Promise<void> {
  const prog = progressMap(r);
  if (seg.length === 1) {
    const progress = new Map<string, { done: number; total: number }>();
    for (const id of ADDON_IDS) {
      const items = loadRegistry().items.filter((i) => i.productId === id && i.type === 'chapitre');
      progress.set(id, { done: items.filter((i) => prog.get(i.id)?.status === 'termine').length, total: items.length });
    }
    return html(r, 200, complementsPage(r.view, { progress, offers: new Map() }));
  }
  const p = productBySlug(seg[1]);
  if (!p || p.id === 'MAIN') return notFound(r);
  if (!r.products.has(p.id)) {
    // Aucune partie du contenu payant n’est servie : présentation courte uniquement.
    return html(r, seg.length === 2 ? 200 : 403, lockedProductPage(r.view, p, presentationOf(p.id), offerFor(p.id)));
  }
  if (seg.length === 2) {
    const items = loadRegistry().items.filter((i) => i.productId === p.id && i.type !== 'fiche').sort((a, b) => a.order - b.order);
    const te = TOOL_ENTRY[p.id];
    const tool = te ? { href: `/complements/${p.slug}/${te.slug}`, label: te.label } : null;
    return html(r, 200, productPage(r.view, { p, items, status: (id) => statusOf(prog, id), pdf: pdfForZone(p.id), tool }));
  }
  const it = findByUrl('', seg[2], seg[1]);
  if (!it) {
    const f = loadRegistry().items.find((i) => i.productId === p.id && i.type === 'fiche' && i.slug === seg[2]);
    if (f) return redirect(r.res, urlFor(f));
    return notFound(r);
  }
  return renderItemPage(r, it);
}

const TOOL_ENTRY: Partial<Record<ProductId, { slug: string; label: string }>> = {
  OB01: { slug: 'ma-meditation-du-jour', label: 'Ma méditation du jour' },
  OB02: { slug: 'quelle-est-la-situation', label: 'Quelle est la situation ?' },
  OB03: { slug: 'preparer-un-accompagnement', label: 'Préparer un accompagnement' },
  OB04: { slug: 'preparer-un-evenement', label: 'Préparer un événement' },
  OB05: { slug: 'etudier-en-groupe', label: 'Étudier en groupe' },
  OB06: { slug: 'faire-le-point', label: 'Faire le point' },
  OB07: { slug: 'mode-d-emploi', label: 'Commencer le mentorat' },
  OB08: { slug: 'mon-plan-personnel', label: 'Mon plan personnel' },
};

function presentationOf(id: ProductId): string {
  const it = loadRegistry().items.find((i) => i.productId === id && i.type === 'guide' && i.order === 0);
  return it ? it.summary : '';
}

function offerFor(id: ProductId): { url: string; price: string } | null {
  try {
    const cfg = JSON.parse(readFileSync(new URL('../config/offers.json', import.meta.url), 'utf8'));
    const o = cfg.offers.find((x: { productId: string }) => x.productId === id);
    if (!o || !o.validated || !o.checkoutUrl || !o.currency || typeof o.price !== 'number') return null;
    if (!cfg.displayPricesToStudents) return { url: o.checkoutUrl, price: 'voir l’offre' };
    return { url: o.checkoutUrl, price: new Intl.NumberFormat('fr-FR', { style: 'currency', currency: o.currency }).format(o.price) };
  } catch { return null; }
}

async function suiviRoutes(r: Req, seg: string[]): Promise<void> {
  const uid = r.user!.id; const tz = tzOf(r);
  if (seg.length === 1 && r.method === 'GET') {
    const total = plan90().reduce((n, w) => n + w.tasks.length, 0);
    const plans = ud.listPlans(uid).map((p) => {
      const done = ud.planTasks(uid, p.id);
      const next = plan90().flatMap((w) => w.tasks).find((t) => !done.get(t.id)?.done_at);
      return { ...p, doneCount: [...done.values()].filter((x) => x.done_at).length, totalCount: total, day: p.decision_at ? dayNumber(p.decision_at, new Date(), p.timezone) : null, nextTask: next?.text ?? null };
    });
    return html(r, 200, suiviPage(r.view, plans, tz, ud.randomPseudonym()));
  }
  if (seg.length === 1 && r.method === 'POST') {
    const f = await postForm(r); if (!f) return;
    const zone = f.fuseau && isValidTimeZone(f.fuseau) ? f.fuseau : tz;
    let decisionAt: string | null = null; let known = false;
    if (f.date && /^\d{4}-\d{2}-\d{2}$/.test(f.date)) {
      known = /^\d{2}:\d{2}$/.test(f.heure ?? '');
      decisionAt = localToUtc(f.date, known ? f.heure : '00:00', zone).toISOString();
    }
    const id = ud.createPlan(uid, { pseudonym: (f.pseudonyme || ud.randomPseudonym()).trim(), kind: f.type === 'individuel' ? 'individuel' : 'personnel', decisionAt, timeKnown: known, timezone: zone });
    return redirect(r.res, `/suivi/${id}`);
  }
  const plan = ud.getPlan(uid, seg[1] ?? '');
  if (!plan) return notFound(r);
  if (seg.length === 2) {
    const day = plan.decision_at ? dayNumber(plan.decision_at, new Date(), plan.timezone) : null;
    const deadline = plan.decision_at ? { text: formatDateTimeFr(deadline48h(plan.decision_at), plan.timezone), hoursLeft: hoursRemaining(plan.decision_at, new Date()), estimate: !plan.decision_time_known } : null;
    return html(r, 200, planPage(r.view, { plan, weeks: plan90(), done: ud.planTasks(uid, plan.id), day, week: day ? weekOfDay(day) : null, deadline, tz }));
  }
  if (seg[2] === 'statut' && r.method === 'POST') {
    const f = await postForm(r); if (!f) return;
    if (['actif', 'pause', 'termine', 'refus'].includes(f.statut)) ud.setPlanStatus(uid, plan.id, f.statut as 'actif');
    return redirect(r.res, `/suivi/${plan.id}`);
  }
  if (seg[2] === 'supprimer' && r.method === 'POST') {
    const f = await postForm(r); if (!f) return;
    ud.deletePlan(uid, plan.id);
    return redirect(r.res, '/suivi');
  }
  if (seg[2] === 'export') {
    const data = { format: 'plan-90-jours-v1', plan: { pseudonyme: plan.pseudonym, type: plan.kind, statut: plan.status, decision: plan.decision_at, fuseau: plan.timezone }, actions: plan90().flatMap((w) => w.tasks.map((t) => ({ semaine: w.week, action: t.text, faite: ud.planTasks(uid, plan.id).get(t.id)?.done_at ?? null }))) };
    return send(r.res, 200, JSON.stringify(data, null, 2), 'application/json; charset=utf-8', { 'Content-Disposition': `attachment; filename="plan-${plan.id.slice(0, 8)}.json"` });
  }
  return notFound(r);
}

async function compteRoutes(r: Req, seg: string[]): Promise<void> {
  const uid = r.user!.id; const tz = tzOf(r);
  if (seg.length === 1) {
    const sessions = (getDb().prepare('SELECT id_hash, created_at, last_seen_at, user_agent FROM sessions WHERE user_id = ? ORDER BY last_seen_at DESC').all(uid) as { id_hash: string; created_at: string; last_seen_at: string; user_agent: string | null }[])
      .map((s) => ({ ...s, id: s.id_hash.slice(0, 16), current: s.id_hash === r.session!.id_hash }));
    let onb = null; try { onb = r.user!.onboarding ? JSON.parse(r.user!.onboarding) : null; } catch { /* */ }
    return html(r, 200, comptePage(r.view, { email: r.user!.email, name: r.user!.display_name, tz, prefs: prefsOf(r.user), history: purchaseHistory(uid), sessions, onboarding: onb, message: r.url.searchParams.get('ok') ? 'Préférences enregistrées.' : undefined }));
  }
  if (seg[1] === 'preferences' && r.method === 'POST') {
    const f = await postForm(r); if (!f) return;
    const prefs = { theme: ['sombre', 'clair', 'papier'].includes(f.theme) ? f.theme : 'sombre', taille: ['16', '18', '20', '22'].includes(f.taille) ? f.taille : '18' };
    const zone = f.fuseau && isValidTimeZone(f.fuseau) ? f.fuseau : tz;
    getDb().prepare('UPDATE users SET prefs = ?, display_name = ?, timezone = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(prefs), (f.nom ?? '').trim().slice(0, 40) || null, zone, now(), uid);
    return redirect(r.res, '/compte?ok=1');
  }
  if (seg[1] === 'export') {
    return send(r.res, 200, JSON.stringify(ud.exportAll(uid), null, 2), 'application/json; charset=utf-8', { 'Content-Disposition': 'attachment; filename="mes-donnees-formation.json"' });
  }
  if (seg[1] === 'sessions' && seg[2] === 'fermer' && r.method === 'POST') {
    const f = await postForm(r); if (!f) return;
    getDb().prepare('DELETE FROM sessions WHERE user_id = ? AND substr(id_hash, 1, 16) = ? AND id_hash != ?').run(uid, f.id ?? '', r.session!.id_hash);
    return redirect(r.res, '/compte');
  }
  if (seg[1] === 'supprimer' && r.method === 'POST') {
    const f = await postForm(r); if (!f) return;
    if ((f.confirmation ?? '').trim().toUpperCase() !== 'SUPPRIMER') return redirect(r.res, '/compte');
    ud.deleteAccount(uid);
    return redirect(r.res, '/connexion', { 'Set-Cookie': auth.sessionCookieHeader('', 0) });
  }
  return notFound(r);
}

async function apiRoutes(r: Req, seg: string[]): Promise<void> {
  const uid = r.user!.id;
  if (r.method !== 'POST') return json(r.res, 405, { erreur: 'methode' });
  const f = await postForm(r); if (!f) return;
  const wantsJson = r.req.headers.accept?.includes('application/json');
  const reg = loadRegistry();
  const itemOk = (id: string) => { const it = reg.byId.get(id); return it && canRead(r.products, it) ? it : null; };
  const back = (fallback: string) => wantsJson ? json(r.res, 200, { ok: true }) : redirect(r.res, safeReturn(f.retour, fallback));
  switch (seg[1]) {
    case 'position': {
      const it = itemOk(f.item ?? ''); if (!it) return json(r.res, 404, { erreur: 'contenu' });
      if (!/^p\d{1,5}$/.test(f.ancre ?? '')) return json(r.res, 400, { erreur: 'ancre' });
      ud.touchProgress(uid, it.id, f.ancre);
      return json(r.res, 200, { ok: true });
    }
    case 'champ': {
      const fid = f.champ ?? '';
      const itemId = fid.split(':')[0];
      if (!itemOk(itemId) || !/^[a-z0-9-]+:[a-z]\d{1,4}$/.test(fid)) return json(r.res, 400, { erreur: 'champ' });
      const t = ud.setField(uid, fid, f.valeur ?? '');
      return json(r.res, 200, { ok: true, updated_at: t });
    }
    case 'favori': {
      const it = itemOk(f.item ?? ''); if (!it) return json(r.res, 404, { erreur: 'contenu' });
      const on = ud.toggleBookmark(uid, it.id, '');
      return wantsJson ? json(r.res, 200, { ok: true, favori: on }) : redirect(r.res, safeReturn(f.retour, urlFor(it)));
    }
    case 'note': {
      if (seg[2] === 'supprimer') { ud.deleteNote(uid, f.id ?? ''); return back('/accueil'); }
      const it = itemOk(f.item ?? ''); if (!it) return json(r.res, 404, { erreur: 'contenu' });
      if ((f.texte ?? '').trim()) ud.addNote(uid, it.id, /^p\d+$/.test(f.ancre ?? '') ? f.ancre : null, f.texte.trim());
      return back(urlFor(it));
    }
    case 'terminer': {
      const it = itemOk(f.item ?? ''); if (!it) return json(r.res, 404, { erreur: 'contenu' });
      if (f.annuler) ud.uncompleteItem(uid, it.id); else ud.completeItem(uid, it.id);
      return back(urlFor(it));
    }
    case 'tache': {
      const ok = ud.setTask(uid, f.plan ?? '', f.tache ?? '', f.fait === 'oui');
      if (!ok || !plan90().some((w) => w.tasks.some((t) => t.id === f.tache))) return json(r.res, 404, { erreur: 'plan' });
      return json(r.res, 200, { ok: true });
    }
    case 'prefs': {
      const cur = prefsOf(r.user);
      if (['sombre', 'clair', 'papier'].includes(f.theme)) cur.theme = f.theme;
      if (['16', '18', '20', '22'].includes(f.taille)) cur.taille = f.taille;
      getDb().prepare('UPDATE users SET prefs = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(cur), now(), uid);
      return json(r.res, 200, { ok: true });
    }
  }
  return json(r.res, 404, { erreur: 'inconnu' });
}

async function adminRoutes(r: Req, seg: string[]): Promise<void> {
  if (r.user!.role !== 'admin') return notFound(r);
  const db = getDb();
  if (seg.length === 1) {
    return html(r, 200, adminPage(r.view, {
      queue: db.prepare('SELECT * FROM review_queue WHERE resolved_at IS NULL ORDER BY created_at DESC LIMIT 100').all() as never,
      audit: db.prepare('SELECT * FROM audit_log ORDER BY id DESC LIMIT 100').all() as never,
    }));
  }
  if (seg[1] === 'concession' && r.method === 'POST') {
    const f = await postForm(r); if (!f) return;
    const email = auth.normalizeEmail(f.email ?? '');
    if (!auth.isEmail(email) || !isProductId(f.produit ?? '') || !(f.note ?? '').trim()) return redirect(r.res, '/admin?erreur=1');
    manualGrant(r.user!.id, email, f.produit as ProductId, f.note);
    return redirect(r.res, '/admin');
  }
  if (seg[1] === 'resoudre' && r.method === 'POST') {
    const f = await postForm(r); if (!f) return;
    db.prepare('UPDATE review_queue SET resolved_at = ?, resolved_by = ?, resolution = ? WHERE id = ?').run(now(), r.user!.id, (f.resolution ?? '').slice(0, 300), f.id ?? '');
    db.prepare('INSERT INTO audit_log(at, actor, action, detail) VALUES (?,?,?,?)').run(now(), r.user!.id, 'resolution', JSON.stringify({ id: f.id, resolution: (f.resolution ?? '').slice(0, 300) }));
    return redirect(r.res, '/admin');
  }
  return notFound(r);
}

async function demoRoutes(r: Req, seg: string[]): Promise<void> {
  if (seg.length === 1) {
    return html(r, 200, demoPage(r.view, getDb().prepare('SELECT email FROM users ORDER BY created_at').all() as never, getDb().prepare('SELECT purchase_ref, product_id, buyer_email, status, last_event_at FROM purchases ORDER BY created_at DESC LIMIT 50').all() as never));
  }
  if (seg[1] === 'courriels') return html(r, 200, outboxPage(r.view, readOutbox().slice(0, 30)));
  if (seg[1] === 'achat' && r.method === 'POST') {
    const f = await postForm(r); if (!f) return;
    const cfg = JSON.parse(readFileSync(new URL('../config/offers.json', import.meta.url), 'utf8')).demo;
    for (const [k, pid] of Object.entries(cfg.offers as Record<string, string>)) registerOffer(cfg.sellerAccount, k, pid as ProductId);
    const ev = validateEvent({
      eventId: `demo-${randomBytes(8).toString('hex')}`, purchaseRef: f.ref || `DEMO-${randomBytes(4).toString('hex').toUpperCase()}`,
      offerKey: f.offre, sellerAccount: cfg.sellerAccount, status: f.statut || 'approved', buyerEmail: auth.normalizeEmail(f.email ?? ''), occurredAt: new Date().toISOString(),
    });
    if (!ev) return redirect(r.res, '/demo?erreur=1');
    processEvent(ev, 'simulateur-demo');
    return redirect(r.res, '/demo');
  }
  if (seg[1] === 'connexion-rapide' && r.method === 'POST') {
    const f = await postForm(r); if (!f) return;
    const email = auth.normalizeEmail(f.email ?? '');
    if (!auth.isEmail(email)) return redirect(r.res, '/demo');
    const u = auth.upsertUser(email);
    const { attachPurchasesToUser } = await import('./purchases.ts');
    attachPurchasesToUser(u.id, u.email);
    if (u.onboarding === null) getDb().prepare('UPDATE users SET onboarding = ? WHERE id = ?').run('{}', u.id);
    const { cookie } = auth.createSession(u.id, r.req.headers['user-agent']);
    return redirect(r.res, '/accueil', { 'Set-Cookie': auth.sessionCookieHeader(cookie) });
  }
  return notFound(r);
}

export { page };
