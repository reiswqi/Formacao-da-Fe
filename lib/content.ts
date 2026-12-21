// Registre éditorial : charge content/fr, valide la structure minimale et expose les éléments.
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { parseFrontmatter, render, type RenderContext, type RenderResult } from './markup.ts';
import { type ZoneId, type ProductId, productOfZone, productBySlug, PRODUCTS } from './catalog.ts';
import { normalize, readingMinutes } from './text.ts';
import { plan90 } from './plan90.ts';

export type ItemType = 'introduction' | 'module' | 'conclusion' | 'bonus' | 'rencontre' | 'chapitre' | 'outil' | 'fiche' | 'guide';

export type ReviewStatus = 'brouillon' | 'a-relire' | 'relu' | 'valide';

export interface ContentItem {
  id: string;
  zone: ZoneId;
  productId: ProductId;
  parentId: string | null;
  type: ItemType;
  slug: string;
  title: string;
  summary: string;
  order: number;
  etape: string | null;
  printableId: string | null;
  revision: number;
  reviewStatus: ReviewStatus;
  author: string;
  tags: string[];
  file: string;
  body: string;            // source éditoriale (jamais envoyée telle quelle)
  minutes: number;
  words: number;
  sectionsCount: number;
  questions: number;
  plain: string;           // texte normalisé pour la recherche
  plainRaw: string;
  references: string[];
  pendingVerses: string[];
  fiche?: FicheDef;
}

export interface FieldDef {
  id: string; label: string; type: 'text' | 'textarea' | 'checkbox' | 'date' | 'time' | 'select' | 'table' | 'number';
  help?: string; rows?: number; options?: string[]; default?: string;
  columns?: { id: string; label: string }[];
  tableRows?: { id: string; label: string; preset?: Record<string, string> }[];
}

export interface FicheDef {
  id: string; zone: ZoneId; slug: string; title: string; summary: string; moduleId?: string; order: number;
  instructions: string[]; privacyNote?: boolean; example?: { title: string; values: Record<string, string> };
  sections: { title: string; help?: string; fields: FieldDef[] }[];
  revision?: number; reviewStatus?: ReviewStatus;
}

export interface Verse { text: string; translation: string; source: string; verified: boolean }

const ROOT = new URL('../content/fr/', import.meta.url).pathname;
const BIBLE = new URL('../content/bible/verses.json', import.meta.url).pathname;

function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const n of readdirSync(dir).sort()) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}

let verses: Record<string, Verse> = {};
export function loadVerses(): Record<string, Verse> {
  verses = existsSync(BIBLE) ? JSON.parse(readFileSync(BIBLE, 'utf8')).verses ?? {} : {};
  return verses;
}
export function verseFor(ref: string): Verse | undefined {
  const v = verses[ref.trim()];
  return v && v.verified ? v : undefined;
}

const permissiveCtx = (itemId: string): RenderContext => ({
  verse: (r) => verseFor(r), link: () => '#', variant: 'animateur', itemId,
});

export interface Registry {
  items: ContentItem[];
  byId: Map<string, ContentItem>;
  errors: string[];
}

let registry: Registry | null = null;

export function loadRegistry(force = false): Registry {
  if (registry && !force) return registry;
  loadVerses();
  const items: ContentItem[] = [];
  const errors: string[] = [];
  for (const file of walk(ROOT)) {
    const rel = relative(ROOT, file);
    if (file.endsWith('.md')) {
      const { meta, body } = parseFrontmatter(readFileSync(file, 'utf8'));
      const need = ['id', 'zone', 'type', 'slug', 'title', 'summary', 'order'];
      const miss = need.filter((k) => meta[k] === undefined || meta[k] === '');
      if (miss.length) { errors.push(`${rel} : champs manquants ${miss.join(', ')}`); continue; }
      const zone = meta.zone as ZoneId;
      let productId: ProductId;
      try { productId = productOfZone(zone); } catch { errors.push(`${rel} : zone inconnue ${String(zone)}`); continue; }
      const r: RenderResult = render(body, permissiveCtx(String(meta.id)));
      items.push({
        id: String(meta.id), zone, productId, parentId: (meta.parentId as string) ?? null, type: meta.type as ItemType,
        slug: String(meta.slug), title: String(meta.title), summary: String(meta.summary), order: Number(meta.order),
        etape: (meta.etape as string) ?? null, printableId: (meta.printableId as string) ?? null,
        revision: Number(meta.revision ?? 1), reviewStatus: (meta.reviewStatus as ReviewStatus) ?? 'a-relire',
        author: String(meta.author ?? 'Rédaction originale — à relire'), tags: (meta.tags as string[]) ?? [],
        file: rel, body, minutes: readingMinutes(r.words), words: r.words, sectionsCount: r.sections.filter((s) => s.level === 2).length,
        questions: r.questions, plain: normalize(r.plain), plainRaw: r.plain, references: r.references, pendingVerses: r.pendingVerses,
      });
    } else if (file.endsWith('.fiche.json')) {
      let f: FicheDef;
      try { f = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { errors.push(`${rel} : JSON invalide ${(e as Error).message}`); continue; }
      // Lignes synchronisées avec le plan des 90 jours (source unique : b06/plan90.json)
      for (const sec of f.sections) for (const fd of sec.fields) {
        if ((fd as FieldDef & { tableRowsFrom?: string }).tableRowsFrom === 'plan90') {
          fd.tableRows = plan90().map((w) => ({ id: `s${String(w.week).padStart(2, '0')}`, label: `Semaine ${w.week}${w.week === 13 ? ' (j. 85–90)' : ''} · ${w.title}`, preset: { action: w.tasks.map((t) => t.text).join(' ') } }));
        }
      }
      const plainRaw = [f.title, f.summary, ...f.instructions, ...f.sections.flatMap((s) => [s.title, s.help ?? '', ...s.fields.flatMap((x) => [x.label, x.help ?? '', ...(x.tableRows ?? []).flatMap((r) => [r.label, ...Object.values(r.preset ?? {})])])])].join('\n');
      const words = plainRaw.split(/\s+/).filter(Boolean).length;
      items.push({
        id: `fiche-${f.id.toLowerCase()}`, zone: f.zone, productId: productOfZone(f.zone), parentId: f.moduleId ?? null, type: 'fiche',
        slug: f.slug, title: `${f.id} · ${f.title}`, summary: f.summary, order: f.order, etape: null, printableId: f.id,
        revision: f.revision ?? 1, reviewStatus: f.reviewStatus ?? 'a-relire', author: 'Rédaction originale — à relire', tags: ['fiche'],
        file: rel, body: '', minutes: readingMinutes(words), words, sectionsCount: f.sections.length, questions: 0,
        plain: normalize(plainRaw), plainRaw, references: [], pendingVerses: [], fiche: f,
      });
    }
  }
  items.sort((a, b) => (a.zone === b.zone ? a.order - b.order : a.zone.localeCompare(b.zone)));
  const byId = new Map<string, ContentItem>();
  for (const it of items) {
    if (byId.has(it.id)) errors.push(`Identifiant en double : ${it.id}`);
    byId.set(it.id, it);
  }
  const slugs = new Set<string>();
  for (const it of items) {
    const k = `${it.zone}/${it.slug}`;
    if (slugs.has(k)) errors.push(`Slug en double : ${k}`);
    slugs.add(k);
  }
  registry = { items, byId, errors };
  return registry;
}

export function itemsOfZone(zone: ZoneId, types?: ItemType[]): ContentItem[] {
  return loadRegistry().items.filter((i) => i.zone === zone && (!types || types.includes(i.type))).sort((a, b) => a.order - b.order);
}

export function ficheById(code: string): ContentItem | undefined {
  return loadRegistry().items.find((i) => i.type === 'fiche' && i.printableId?.toLowerCase() === code.toLowerCase());
}

const ZONE_BASE: Record<string, string> = {
  MAIN: '/parcours', B01: '/bibliotheque', B02: '/bibliotheque', B03: '/bibliotheque', B04: '/bibliotheque',
  B05: '/bibliotheque', B06: '/bibliotheque', B07: '/bibliotheque', ECOLE: '/ecole',
};

export function urlFor(it: ContentItem): string {
  if (it.type === 'fiche') return `/fiches/${it.slug}`;
  const base = ZONE_BASE[it.zone];
  if (base) return `${base}/${it.slug}`;
  const p = PRODUCTS.find((x) => x.id === it.productId)!;
  return `/complements/${p.slug}/${it.slug}`;
}

export function findByUrl(base: string, slug: string, productSlug?: string): ContentItem | undefined {
  const reg = loadRegistry();
  if (productSlug) {
    const p = productBySlug(productSlug);
    if (!p) return undefined;
    return reg.items.find((i) => i.productId === p.id && i.slug === slug && i.type !== 'fiche');
  }
  if (base === 'fiches') return reg.items.find((i) => i.type === 'fiche' && i.slug === slug);
  return reg.items.find((i) => ZONE_BASE[i.zone] === `/${base}` && i.slug === slug && i.type !== 'fiche');
}

export const MODULE_IDS = Array.from({ length: 12 }, (_, k) => `main-m${String(k + 1).padStart(2, '0')}`);
