// Fonctions communes aux routes : rendu d’un contenu pour un élève, recherche, PDF, statut.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadRegistry, urlFor, ficheById, verseFor, type ContentItem } from '../lib/content.ts';
import { render, type RenderContext } from '../lib/markup.ts';
import { normalize, esc } from '../lib/text.ts';
import type { ProductId } from '../lib/catalog.ts';
import { config } from './config.ts';
import { renderTool } from '../views/tools.ts';

export type Status = 'a-commencer' | 'en-cours' | 'termine';

export function canRead(products: Set<ProductId>, it: ContentItem): boolean {
  return products.has(it.productId);
}

export function renderFor(it: ContentItem, products: Set<ProductId>, variant: 'eleve' | 'animateur' = 'eleve', toolData: Record<string, unknown> = {}) {
  const reg = loadRegistry();
  const ctx: RenderContext = {
    itemId: it.id,
    variant,
    verse: (r) => { const v = verseFor(r); return v ? { text: v.text, translation: v.translation } : undefined; },
    link: (kind, target) => {
      if (kind === 'fiche') { const f = ficheById(target); return f && canRead(products, f) ? urlFor(f) : null; }
      if (kind === 'item') { const t = reg.byId.get(target); return t && canRead(products, t) ? urlFor(t) : null; }
      return null;
    },
    tool: (name, args, inner) => renderTool(name, args, inner, { products, item: it, data: toolData }),
  };
  return render(it.body, ctx);
}

export function statusOf(progress: Map<string, { status: string }>, id: string): Status {
  const p = progress.get(id);
  return p ? (p.status === 'termine' ? 'termine' : 'en-cours') : 'a-commencer';
}

// — PDF
export interface PdfEntry { id: string; file: string; title: string; zone: string; productId: ProductId; pages: number; kind: string; itemId?: string; variant?: string }
let pdfManifest: PdfEntry[] | null = null;
let pdfManifestMtime = 0;
export function pdfEntries(): PdfEntry[] {
  const f = join(config.pdfDir, 'manifest.json');
  if (!existsSync(f)) return [];
  const m = Number(readFileSync(f).length);
  if (!pdfManifest || m !== pdfManifestMtime) { pdfManifest = JSON.parse(readFileSync(f, 'utf8')).files as PdfEntry[]; pdfManifestMtime = m; }
  return pdfManifest;
}
export function pdfForItem(it: ContentItem): { href: string; label: string } | null {
  const e = pdfEntries();
  const own = e.find((x) => x.itemId === it.id && (x.variant ?? 'standard') === 'standard');
  if (own) return { href: `/telecharger/${own.file}`, label: 'Télécharger le PDF' };
  const vol = e.find((x) => x.kind === 'volume' && x.zone === it.zone && (x.variant ?? 'standard') === 'standard');
  return vol ? { href: `/telecharger/${vol.file}`, label: 'Télécharger le volume PDF' } : null;
}
export function pdfForZone(zone: string): string | null {
  const vol = pdfEntries().find((x) => x.kind === 'volume' && x.zone === zone && (x.variant ?? 'standard') === 'standard');
  return vol ? `/telecharger/${vol.file}` : null;
}

// — Recherche
function normalizedWithMap(raw: string): { n: string; map: number[] } {
  let n = ''; const map: number[] = [];
  for (let i = 0; i < raw.length; i++) { const c = normalize(raw[i]); n += c; for (let k = 0; k < c.length; k++) map.push(i); }
  return { n, map };
}

export function search(q: string, products: Set<ProductId>): { item: ContentItem; snippet: string; score: number }[] {
  const terms = normalize(q).split(/[^a-z0-9']+/).filter((t) => t.length >= 2);
  if (!terms.length) return [];
  const hits: { item: ContentItem; snippet: string; score: number }[] = [];
  for (const it of loadRegistry().items) {
    if (!canRead(products, it)) continue; // jamais d’extrait d’un contenu non acheté
    const title = normalize(it.title);
    let score = 0;
    for (const t of terms) {
      const inTitle = title.includes(t);
      const count = it.plain.split(t).length - 1;
      if (!inTitle && count === 0) { score = 0; break; }
      score += (inTitle ? 20 : 0) + Math.min(count, 15);
    }
    if (!score) continue;
    const { n, map } = normalizedWithMap(it.plainRaw);
    const pos = n.indexOf(terms[0]);
    let snippet = esc(it.summary);
    if (pos >= 0) {
      const rs = map[Math.max(0, pos - 70)] ?? 0; const re = map[Math.min(n.length - 1, pos + 110)] ?? it.plainRaw.length;
      const ms = map[pos]; const me = map[Math.min(n.length - 1, pos + terms[0].length - 1)] + 1;
      snippet = `${rs > 0 ? '… ' : ''}${esc(it.plainRaw.slice(rs, ms))}<mark>${esc(it.plainRaw.slice(ms, me))}</mark>${esc(it.plainRaw.slice(me, re))} …`.replace(/\n/g, ' ');
    }
    hits.push({ item: it, snippet, score });
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, 40);
}

export function formatOf(it: ContentItem): string {
  return it.type === 'fiche' ? 'fiche' : it.type === 'outil' ? 'outil' : 'lecture';
}
